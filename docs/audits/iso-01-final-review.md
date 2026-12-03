# Kora POS — Revisión Adversarial Final de la Migración `00010` (ISO-01)

**Fecha:** 2026-12-01  
**Alcance:** Revisión exclusivamente de lectura de la implementación local de remediación ISO-01 / ISO-02  
**Artefactos auditados:**
- `supabase/migrations/00006_harden_void_refund_and_cash_close_rpcs.sql`
- `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql`
- `docs/audits/iso-01-remediation-report.md`
- `supabase/database.types.generated.ts`
- `packages/db/src/queries/sales.ts`
- `apps/web/src/app/actions/sales.ts`
- `apps/web/src/app/(dashboard)/ventas/_components/VoidNoteForm.tsx`
- `packages/db/test/services.test.mjs`
- `apps/web/test/tenant-isolation-rbac.test.mjs`
- Referencias de esquema y lock graph: `supabase/migrations/00001_baseline_production_schema.sql`, `00002_harden_default_privileges.sql`, `00007_harden_tenant_active_state.sql`, `00008_selective_fk_indexes.sql`

---

## Veredicto

> **APPROVED WITH CONDITIONS**

La migración SQL `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql` y los cambios de código en `@kora/db` y `apps/web` **no presentan defectos bloqueantes** de lógica de negocio, aislamiento multi-tenant, privilegios ni concurrencia, y están técnicamente listos para aplicarse en `kora-pos-staging` (`cnezjenbqwmljvnndjhx`).

El veredicto se emite como **APPROVED WITH CONDITIONS** (y no `APPROVED FOR STAGING` incondicional) por cuatro condiciones concretas documentadas en la Sección 9:
1. Coordinación obligatoria de breaking change de firma RPC (`DROP FUNCTION (uuid, text)` + despliegue/reinicio de `apps/web` con el nuevo build + verificación de recarga de schema cache en PostgREST).
2. Verificación obligatoria post-aplicación en PostgreSQL staging (`pg_proc` sin sobrecarga heredada y `has_function_privilege` exclusivo para `authenticated`).
3. Validación real pendiente en staging con JWT de usuario multi-tenant (`owner`/`admin` en dos negocios) para dar por cerrado ISO-01 más allá de mocks locales.
4. Cuatro imprecisiones documentales menores detectadas en `docs/audits/iso-01-remediation-report.md` (rutas/nombres de archivo y una firma descriptiva) que conviene corregir por trazabilidad auditora, aunque no afectan la seguridad ni la ejecución de `00010`.

---

## 1. Comparación instrucción por instrucción: `00006` vs. `00010`

Base de comparación:
- **Original (`00006`):** `supabase/migrations/00006_harden_void_refund_and_cash_close_rpcs.sql` (líneas 50–226).
- **Nueva (`00010`):** `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql` (líneas 23–216).

| # | Bloque / Instrucción | `00006` (líneas) | `00010` (líneas) | Diferencia y evaluación adversarial |
| --- | --- | --- | --- | --- |
| 1 | Eliminación de sobrecarga legada | *No existía* | `23`: `DROP FUNCTION IF EXISTS public.void_delivery_note(uuid, text);` | **Necesaria y correcta.** Evita conservar en `pg_proc`/PostgREST una sobrecarga de 2 argumentos sin `p_tenant_id`. Es transaccional dentro de la migración y `void_delivery_note` tiene 0 dependientes SQL. |
| 2 | Firma y atributos de función | `50–55`: `(p_delivery_note_id uuid, p_void_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'` | `25–34`: `(p_tenant_id uuid, p_delivery_note_id uuid, p_void_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'` | **Equivalente con nuevo parámetro `p_tenant_id uuid` en posición 1.** Conserva `RETURNS void`, `LANGUAGE plpgsql`, `SECURITY DEFINER` y `SET search_path TO 'pg_catalog', 'public'`. |
| 3 | Sección `DECLARE` | `56–60`: `v_actor_id`, `v_note`, `v_item`, `v_product` | `35–39`: idéntico | **Sin cambios.** |
| 4 | Validación de autenticación | `63–65`: `IF v_actor_id IS NULL THEN RAISE EXCEPTION 'Debes iniciar sesión para anular una venta';` | `42–44`: idéntico | **Sin cambios.** |
| 5 | Validación de UUIDs obligatorios | *Implícito en `WHERE id = p_delivery_note_id`* (`77–82`) | `47–49`: `IF p_tenant_id IS NULL OR p_delivery_note_id IS NULL THEN RAISE EXCEPTION 'Debes indicar el negocio y la nota de entrega';` | **Mejora defensiva (fail-fast).** Rechaza `NULL` antes de cualquier lectura o llamada a `has_tenant_role`. Cambio menor de texto de error si `p_delivery_note_id IS NULL`; verificado sin impacto en UI (`sales.ts:200-203`). |
| 6 | Validación de motivo | `68–70`: `IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';` | `52–54`: idéntico | **Sin cambios.** |
| 7 | Validación de rol (`has_tenant_role`) | `85–90`: **después** de bloquear `delivery_notes`; usaba `v_note.tenant_id` | `59–64`: **antes** de tocar `delivery_notes`; usa `p_tenant_id` y `ARRAY['owner', 'admin']` | **Cambio central (remedia ISO-01 e ISO-02).** Autoriza contra el negocio explícito del contexto antes de adquirir bloqueos sobre `delivery_notes` o revelar existencia del UUID. |
| 8 | Comprobación temprana de tenant activo (MVCC sin lock) | `95–102`: **después** de bloquear `delivery_notes`; `t.id = v_note.tenant_id AND t.is_active = true` | `69–76`: **antes** de bloquear `delivery_notes`; `t.id = p_tenant_id AND t.is_active = true` | **Mejora limpia.** Misma excepción `'El negocio no existe o está inactivo'`, sin bloqueo de fila sobre `tenants`. |
| 9 | Selección y bloqueo de nota (`FOR UPDATE`) | `74–82`: `WHERE id = p_delivery_note_id FOR UPDATE` → `'Nota de entrega no encontrada'` | `81–90`: `WHERE id = p_delivery_note_id AND tenant_id = p_tenant_id FOR UPDATE` → `'Nota de entrega no encontrada en este negocio'` | **Aislamiento reforzado.** Exige coincidencia exacta `(id, tenant_id)` respaldada por `delivery_notes_tenant_id_id_key UNIQUE (tenant_id, id)` (`00001:350`). Si la nota pertenece a otro tenant, falla con el mismo mensaje que una nota inexistente (sin oráculo cross-tenant). |
| 10 | Validación de estado `voided` | `104–106`: `IF v_note.status = 'voided' THEN RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';` | `92–94`: idéntico | **Sin cambios.** |
| 11 | Bucle de ítems en orden determinista | `109–115`: `FROM public.delivery_note_items WHERE delivery_note_id = v_note.id AND tenant_id = v_note.tenant_id ORDER BY product_id` | `97–103`: idéntico cambiando `v_note.tenant_id` → `p_tenant_id` | **Equivalente** (por paso 9, `v_note.tenant_id = p_tenant_id`). |
| 12 | Bloqueo y verificación de producto | `116–127`: `SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id AND tenant_id = v_note.tenant_id FOR UPDATE` + `IF NOT FOUND` | `104–115`: idéntico con `tenant_id = p_tenant_id` | **Equivalente.** |
| 13 | Devolución de stock en `products` | `129–134`: `UPDATE public.products SET stock_qty = stock_qty + v_item.qty, updated_at = now() WHERE id = v_product.id AND tenant_id = v_note.tenant_id` | `117–122`: idéntico con `tenant_id = p_tenant_id` | **Equivalente.** |
| 14 | Registro en `inventory_movements` | `136–161`: 11 columnas exactas, `'sale_void_in'`, `'delivery_note_void'`, `'Anulación nota #' \|\| v_note.correlative_number` | `124–149`: idéntico con `p_tenant_id` | **Equivalente.** |
| 15 | Serialización final contra desactivación de tenant | `167–175`: `PERFORM 1 FROM public.tenants WHERE id = v_note.tenant_id AND is_active = true FOR SHARE` + `IF NOT FOUND` | `155–163`: idéntico con `id = p_tenant_id` | **Equivalente.** Preserva exactamente la posición final del lock `FOR SHARE`. |
| 16 | Anulación de pagos | `178–182`: `UPDATE public.payments SET is_voided = true WHERE delivery_note_id = v_note.id AND tenant_id = v_note.tenant_id AND is_voided = false` | `166–170`: idéntico con `tenant_id = p_tenant_id` | **Equivalente.** Mantiene intactos los saldos de cliente. |
| 17 | Actualización de estado de `delivery_notes` | `188–195`: `status = 'voided'`, `void_reason = trim(p_void_reason)`, `voided_by = v_actor_id`, `voided_at = now()` | `176–183`: idéntico con `tenant_id = p_tenant_id` | **Equivalente.** |
| 18 | Inserción en `audit_logs` | `198–221`: `action = 'sale.voided'`, `entity_type = 'delivery_note'`, `entity_id = v_note.id`, 7 campos JSONB | `186–209`: idéntico con `p_tenant_id` | **Equivalente.** |
| 19 | Privilegios `REVOKE` / `GRANT` | `225–226`: `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role; GRANT EXECUTE ... TO authenticated;` sobre `(uuid, text)` | `213–216`: idéntico sobre `(uuid, uuid, text)` | **Equivalente sobre la nueva firma.** |

---

## 2 y 3. Conservación de reglas de negocio, validaciones y efectos secundarios

Se confirma línea a línea que **no se omitió ninguna condición ni efecto secundario** de `00006`:

- **Autorización:** sigue exigiendo `auth.uid() IS NOT NULL` y `public.has_tenant_role(p_tenant_id, ARRAY['owner', 'admin'])` (`00010:42-44, 59-64`). `cajero`, `almacen`, miembros inactivos y no-miembros siguen bloqueados.
- **Operación correctiva sin bloqueo por suscripción vencida (`DEF-01`):** el cuerpo `$function$` (`00010:34-211`) **no invoca** `assert_tenant_feature_access`, manteniendo permitida la anulación cuando la suscripción esté vencida o suspendida siempre que `tenants.is_active = true`.
- **Bloqueo de tenant inactivo (`ADV-01` / `00006`):** conservado tanto en la lectura temprana MVCC (`00010:69-76`) como en la serialización final `FOR SHARE` (`00010:155-163`).
- **Idempotencia ante doble anulación:** conservada mediante `FOR UPDATE` sobre `delivery_notes` + verificación `IF v_note.status = 'voided'` (`00010:81-94`).
- **Inventario:** devuelve `v_item.qty` en `public.products` y registra cada movimiento `'sale_void_in'` con `stock_before`, `stock_after`, `unit_cost_usd`, `reference_type = 'delivery_note_void'`, `reference_id = v_note.id`, `notes` y `created_by` (`00010:97-150`).
- **Pagos:** marca `is_voided = true` solo en filas no anuladas de esa nota y tenant (`00010:166-170`), sin alterar saldos de cliente (`00010:172-173`).
- **Nota y auditoría:** actualiza `status`, `void_reason = trim(p_void_reason)`, `voided_by`, `voided_at` (`00010:176-183`) e inserta en `public.audit_logs` con las mismas 7 claves en `metadata` (`00010:186-209`).
- **Triggers disparados por la función:**
  - `INSERT INTO public.inventory_movements` dispara `trg_inventory_movement_quantity_precision` (`00001:5638`), idéntico a `00006`.
  - `UPDATE public.products` **no** actualiza `quantity_decimals`, por lo que `trg_product_precision_history` (`BEFORE UPDATE OF quantity_decimals`, `00001:5635`) no se dispara, idéntico a `00006`.
  - `UPDATE public.payments` y `UPDATE public.delivery_notes` no disparan los triggers `BEFORE INSERT` de sesión de caja (`00001:5641, 5650`), idéntico a `00006`.

---

## 4 y 5. Firma PostgreSQL, tipos generados y búsqueda exhaustiva de consumidores

### Coherencia de firma y tipos

| Capa | Archivo y líneas | Firma / Contrato | Coherencia |
| --- | --- | --- | --- |
| **PostgreSQL** | `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql:25-30` | `public.void_delivery_note(p_tenant_id uuid, p_delivery_note_id uuid, p_void_reason text) RETURNS void` | Fuente de verdad |
| **Tipos TS** | `supabase/database.types.generated.ts:1766-1773` | `Args: { p_delivery_note_id: string; p_tenant_id: string; p_void_reason: string }; Returns: undefined` | **Coincide.** PostgREST vincula parámetros RPC por nombre desde el objeto JSON; el orden alfabético de propiedades en `Args` coincide con el formato de `supabase gen types typescript`. |
| **Wrapper `@kora/db`** | `packages/db/src/queries/sales.ts:214-227` | `voidDeliveryNote(client, tenantId, deliveryNoteId, voidReason)` → `client.rpc('void_delivery_note', { p_tenant_id, p_delivery_note_id, p_void_reason })` | **Coincide** y está tipado directamente contra `Database['public']['Functions']['void_delivery_note']['Args']`. |
| **Server Action** | `apps/web/src/app/actions/sales.ts:176-208` | `voidDeliveryNote(resolved.supabase, resolved.tenantId, deliveryNoteId, voidReason)` | **Coincide.** `resolved.tenantId` proviene de `resolveSalesContext` (`sales.ts:41-62`), que lee `kora_tenant_id` de cookies y valida con `requireTenantRole` devolviendo `context.tenant.id` (nunca lee `tenant_id` de `FormData`). |
| **Componente UI** | `apps/web/src/app/(dashboard)/ventas/_components/VoidNoteForm.tsx:4-15` | Invoca `voidDeliveryNoteAction(_prevState, formData)` enviando solo `delivery_note_id` y `void_reason` | **Coincide.** No requiere enviar `tenant_id` desde cliente. |

### Búsqueda de llamadas a la firma antigua

Se ejecutó una búsqueda recursiva de `void_delivery_note` y `voidDeliveryNote` en todo el repositorio (excluyendo `node_modules`, `.next`, `.git` y `docs`). Resultados:

- **Consumidores de producción:** solo `packages/db/src/queries/sales.ts:214-227` (wrapper) y `apps/web/src/app/actions/sales.ts:194-199` (Server Action), ambos actualizados a la firma nueva.
- **Pruebas:**
  - `packages/db/test/services.test.mjs:156, 171-175`: actualizada a `voidDeliveryNote(client, 'tenant-1', 'note-1', 'duplicate')` con aserción de los 3 argumentos RPC.
  - `apps/web/test/tenant-isolation-rbac.test.mjs:140, 194, 348, 374, 391`: invoca `salesActions.voidDeliveryNoteAction(...)`.
- **Migraciones históricas (`00001`, `00003`, `00006`):** contienen definiciones/grants históricos esperados; `00010:23` elimina explícitamente la sobrecarga `(uuid, text)`.
- **Conclusión:** **0 llamadas restantes** a la firma antigua de 2 argumentos RPC o 3 argumentos TS en todo el código fuente y pruebas.

---

## 6. Análisis de concurrencia y deadlocks

### Secuencia exacta de lecturas y bloqueos en `00010`

1. `public.has_tenant_role(p_tenant_id, ARRAY['owner', 'admin'])` (`00010:59-62`, definición en `00001:706-720`): lectura SQL `STABLE` sobre `public.tenant_memberships` sin `FOR UPDATE`/`FOR SHARE` → **0 bloqueos de fila**.
2. `IF NOT EXISTS (SELECT 1 FROM public.tenants ...)` (`00010:69-74`): lectura MVCC → **0 bloqueos de fila**.
3. `SELECT * FROM public.delivery_notes WHERE id = p_delivery_note_id AND tenant_id = p_tenant_id FOR UPDATE` (`00010:81-86`): **Lock 1 (`delivery_notes`, `FOR UPDATE`)**.
   - **Mejora sobre `00006`:** un actor sin rol `owner`/`admin` en `p_tenant_id` ya no puede adquirir bloqueos sobre `delivery_notes` (elimina el vector de contención/oráculo ISO-02).
4. Bucle sobre `public.delivery_note_items ORDER BY product_id` (`00010:97-150`):
   - **Lock 2 (`products`, `FOR UPDATE`, en orden ascendente determinista por `product_id`)**.
   - `INSERT INTO public.inventory_movements` adquiere implícitamente `FOR KEY SHARE` por FK (`fk_inventory_movements_tenant_product` sobre `products`, ya bloqueado por la misma transacción; `inventory_movements_tenant_id_fkey` sobre `tenants`, `00001:533, 539`). Este comportamiento es **100 % idéntico al de `00006`**.
5. `PERFORM 1 FROM public.tenants WHERE id = p_tenant_id AND is_active = true FOR SHARE` (`00010:155-159`): **Lock 3 (`tenants`, `FOR SHARE`)**. Serializa contra `UPDATE public.tenants SET is_active = false` (que toma `FOR NO KEY UPDATE`, incompatible con `FOR SHARE` aunque compatible con `FOR KEY SHARE`).
6. `UPDATE public.payments ...` (`00010:166-170`): `FOR NO KEY UPDATE` sobre filas de `payments` de esa nota.
7. `UPDATE public.delivery_notes ...` (`00010:176-183`): fila ya bloqueada `FOR UPDATE` en paso 3.
8. `INSERT INTO public.audit_logs ...` (`00010:186-209`): fila nueva; FK a `tenants` cubierta por `FOR SHARE` del paso 5.

### Evaluación de interacciones concurrentes

- **`void` ↔ `void` (misma nota):** serializadas en Lock 1 (`delivery_notes FOR UPDATE`); la segunda observa `v_note.status = 'voided'` y aborta sin duplicar stock.
- **`void` ↔ `void` (distintas notas, mismos productos):** ambas ordenan productos con `ORDER BY product_id` y luego toman `tenants FOR SHARE` (compatible entre sí) → **libre de deadlock**.
- **`void` ↔ `create_delivery_note`:** `create_delivery_note` (`00001:1959-2164`) bloquea `products (FOR UPDATE)` y luego `INSERT INTO delivery_notes` dispara `assign_delivery_note_session` (`00001:986-991`) bloqueando `tenants (FOR UPDATE)`. Ambas siguen `products -> tenants` sobre recursos compartidos (la nota creada por `create_delivery_note` es nueva y no puede ser bloqueada simultáneamente por `void`). **`00010` no introduce ningún ciclo nuevo.** *(Se mantiene sin cambios el backlog preexistente documentado en `00006:39-44`: `create_delivery_note` itera `p_items` sin `ORDER BY product_id`, lo cual está fuera del alcance de ISO-01).*
- **`void` ↔ `register_delivery_note_refund`:** `register_delivery_note_refund` (`00006:302-360`) adquiere `delivery_notes (FOR UPDATE)` → `tenants (FOR UPDATE vía assign_open_cash_session, 00001:1049-1053)`. Mismo orden parcial `delivery_notes -> tenants` → **libre de deadlock**.
- **`void` ↔ gestión de miembros (`add_tenant_member` / `set_tenant_member_active` / `update_tenant_member_role`):** esas RPCs (`00007:84-101`) bloquean `tenants (FOR UPDATE) -> tenant_memberships (FOR UPDATE)`. Como `void_delivery_note` lee `tenant_memberships` mediante `has_tenant_role` **sin lock**, no existe riesgo de ciclo `tenant_memberships -> delivery_notes -> products -> tenants`. Existe la ventana TOCTOU estándar de MVCC si una membresía se revoca en el mismo milisegundo en que la transacción ya pasó `has_tenant_role`, comportamiento idéntico al de `00006` y al resto de RPCs del sistema.

---

## 7. Privilegios finales de `EXECUTE`

En `00010:213-216`:

```sql
REVOKE ALL ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  TO authenticated;
```

- **Protección en profundidad:**
  1. `00002_harden_default_privileges.sql:31-32, 50-51` ya revoca los privilegios por defecto globales y de `public` sobre nuevas funciones creadas por `postgres` para `PUBLIC, anon, authenticated, service_role`.
  2. `00010:213-216` ejecuta además `REVOKE ALL` explícito sobre la firma `(uuid, uuid, text)` para `PUBLIC, anon, authenticated, service_role` y concede `GRANT EXECUTE` **exclusivamente** a `authenticated`.
  3. `00010:23` elimina la sobrecarga `(uuid, text)` para que no queden privilegios ni firmas huérfanas.
- **Resultado esperado tras aplicar `00010`:** únicamente el propietario (`postgres`) y `authenticated` pueden ejecutar `public.void_delivery_note(uuid, uuid, text)`; `PUBLIC`, `anon` y `service_role` quedan sin `EXECUTE`.

---

## 8. Explicación del primer fallo de `pnpm --filter web test`

Según la evidencia registrada en el log de ejecución (`steps/2221/output.txt`, `2026-12-01T13:29:07-04:00`):

- **Qué falló:** `1` de `30` pruebas (`pass 29`, `fail 1`, exit code `1`):
  - Prueba: `ISO-01 (estática): migración 00010 elimina sobrecarga 2-args, exige p_tenant_id y preserva bloqueos y privilegios` en `apps/web/test/tenant-isolation-rbac.test.mjs:399:1`.
  - Aserción fallida (línea 413 en la primera versión): `assert.doesNotMatch(sql, /assert_tenant_feature_access/);`.
- **Por qué ocurrió:** Fue un **falso positivo causado por el alcance demasiado amplio de la regex en la prueba estática**, no un defecto en `00010` ni en el código de producción. La prueba evaluaba `doesNotMatch(/assert_tenant_feature_access/)` contra el texto íntegro del archivo `.sql`, incluyendo el bloque de comentarios de cabecera (`00010:14-18`), donde la línea 16 documentaba explícitamente:
  ```sql
  --      -> tenants (FOR SHARE), without assert_tenant_feature_access so corrective
  ```
- **Por qué pasó en la segunda ejecución:** Se corrigió `apps/web/test/tenant-isolation-rbac.test.mjs` (`413-416, 427-428`) para acotar la comprobación al cuerpo ejecutable de la función (`const fnBody = sql.slice(sql.indexOf('AS $function$'))`), verificando tanto `assert.doesNotMatch(fnBody, /assert_tenant_feature_access/)` como el orden relativo entre `public.has_tenant_role(` y `FROM public.delivery_notes` dentro de `fnBody`. En la re-ejecución, las `30 / 30` pruebas pasaron sin cambios al SQL ni al código de aplicación.

---

## 9. Riesgos, condiciones y discrepancias identificadas

### A. Condiciones operativas para aplicar `00010` en staging (NO bloqueantes si se respetan)

1. **Breaking change de firma RPC (despliegue coordinado):**
   - `00010` elimina `public.void_delivery_note(uuid, text)` y crea `public.void_delivery_note(uuid, uuid, text)`.
   - Cualquier instancia web con el código anterior fallará al anular ventas tras aplicar `00010`, y el código local actual fallará contra staging mientras `00010` no esté aplicada. Si existe un servidor local ejecutando un build previo (`pnpm --filter web start`), deberá reiniciarse con el nuevo build tras aplicar la migración.
   - Tras aplicar `00010`, confirmar que PostgREST recargue el caché de esquema (`NOTIFY pgrst, 'reload schema'` si no se refresca automáticamente).
2. **Verificación obligatoria en catálogo de PostgreSQL staging post-apply:**
   - Confirmar en `pg_proc` que existe exactamente una función `public.void_delivery_note` con firma `(uuid, uuid, text)` y 0 sobrecargas heredadas `(uuid, text)`.
   - Confirmar con `has_function_privilege` que `EXECUTE` es `true` solo para `authenticated` y `false` para `PUBLIC`, `anon` y `service_role`.
   - Opcionalmente validar `supabase gen types typescript` contra staging para asegurar coincidencia exacta con `supabase/database.types.generated.ts`.
3. **Validación real con JWT pendiente:**
   - Las pruebas pasadas en Fase 3.15 (`@kora/db`, `@kora/domain`, `web`) son unitarias con mocks y estáticas sobre SQL. Para dar por cerrado **ISO-01** en staging se requerirá prueba real con un usuario `owner`/`admin` en dos tenants (Tenant A y Tenant B) intentando anular una nota de B con `p_tenant_id = A`, además de verificar una anulación legítima en A (incluyendo suscripción vencida con `is_active = true`) y un rechazo ISO-02 para usuario sin rol.

### B. Discrepancias documentales menores en `docs/audits/iso-01-remediation-report.md`

No impiden aplicar `00010`, pero deben conocerse para mantener la trazabilidad exacta del repositorio:

1. **Nombres de migraciones inexactos (`iso-01-remediation-report.md:15`):**
   - El informe cita `supabase/migrations/00001_initial_schema.sql` y `supabase/migrations/00006_harden_void_delivery_note_locks.sql`.
   - Los archivos reales en el repositorio son `supabase/migrations/00001_baseline_production_schema.sql` y `supabase/migrations/00006_harden_void_refund_and_cash_close_rpcs.sql`.
2. **Ruta inexacta del componente (`iso-01-remediation-report.md:36`):**
   - El informe cita `apps/web/src/components/sales/VoidNoteForm.tsx`.
   - La ruta real es `apps/web/src/app/(dashboard)/ventas/_components/VoidNoteForm.tsx`.
3. **Atribución imprecisa de privilegios (`iso-01-remediation-report.md:304`):**
   - El informe afirma que `00010` aplica el modelo de privilegios mínimo vigente en `00007`. En realidad `00007_harden_tenant_active_state.sql` no modificó `void_delivery_note`; ese esquema de privilegios sobre `void_delivery_note` procede de `00001:6168-6169`, `00002` (defaults) y `00006:225-226`.
4. **Firma ilustrativa inexacta en prose (`iso-01-remediation-report.md:298`):**
   - El informe describe `requireTenantRole({ allowedRoles: ['owner', 'admin'], requireActiveSubscription: false })`.
   - La implementación real en `apps/web/src/app/actions/sales.ts:53, 189-191` invoca `resolveSalesContext(CORRECTIVE_SALE_ROLES, { allowInactiveSubscription: true })`, que llama a `requireTenantRole(supabase, roles, tenantId, options)`.

---

## 10. Confirmación de restricciones de esta revisión

- No se modificó ningún archivo existente (solo se creó este informe `docs/audits/iso-01-final-review.md`).
- No se ejecutó SQL ni consultas contra PostgreSQL/Supabase.
- No se accedió a `kora-pos-staging` ni a `producción`.
- No se ejecutó ninguna operación Git.
