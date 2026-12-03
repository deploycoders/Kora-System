# Kora POS — Informe de Remediación ISO-01 (`void_delivery_note` con alcance explícito multi-tenant)

**Fecha:** 2026-12-01  
**Fase:** 3.15 — Remediación local de ISO-01 (y cierre colateral de ISO-02)  
**Repositorio local:** `J:\Mis proyectos\kora`  
**Proyecto Supabase de referencia (NO modificado):** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`)  
**Producción (`fbcbdbsmvufgucptdmna`):** NO consultada ni modificada  
**Diseño aprobado de referencia:** `docs/audits/iso-01-remediation-design.md`  
**Auditoría de origen:** `docs/audits/tenant-isolation-validation-report.md`

---

## 1. Causa raíz

En la auditoría multi-tenant (Fase 3.13) y el análisis de diseño (Fase 3.14) se identificaron dos defectos acoplados en la función `public.void_delivery_note` definida originalmente en `supabase/migrations/00001_initial_schema.sql` y endurecida en `supabase/migrations/00006_harden_void_delivery_note_locks.sql`:

1. **ISO-01 (Confusión de contexto multi-tenant — severidad Alta):**  
   `public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)` era la única RPC tenant-scoped (entre las 25 funciones ejecutables por `authenticated`) que no recibía `p_tenant_id`. Aunque `voidDeliveryNoteAction` en `apps/web/src/app/actions/sales.ts` validaba la membresía `owner`/`admin` en el tenant activo de la cookie (`resolved.tenantId`), no enviaba dicho `tenantId` a PostgreSQL. La función SQL leía `v_note.tenant_id` directamente de la nota indicada y autorizaba contra `v_note.tenant_id`. En consecuencia, un usuario con rol `owner` o `admin` en los negocios **A** y **B**, operando en el contexto de **A**, podía invocar `voidDeliveryNoteAction` (o el RPC directamente vía PostgREST) con el `delivery_note_id` de una venta del negocio **B** y anularla sin cambiar de negocio.
2. **ISO-02 (Bloqueo pre-autorización / oráculo de existencia de UUID — severidad Baja):**  
   En `00006`, `SELECT * INTO v_note FROM public.delivery_notes WHERE id = p_delivery_note_id FOR UPDATE` se ejecutaba **antes** de verificar `has_tenant_role(...)`. Esto permitía que cualquier usuario autenticado sin permisos sobre la nota adquiriera temporalmente un bloqueo `FOR UPDATE` sobre una fila ajena y distinguiera entre `Nota de entrega no encontrada` (UUID inexistente) y `Solo owner o admin pueden anular notas de entrega` (UUID existente).

---

## 2. Archivos creados y modificados (Fase 3.15)

| Acción | Archivo | Resumen del cambio |
| --- | --- | --- |
| **Creado** | `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql` | Elimina la sobrecarga heredada `void_delivery_note(uuid, text)`, crea `void_delivery_note(p_tenant_id uuid, p_delivery_note_id uuid, p_void_reason text)` con validación temprana por `p_tenant_id` y lock order preservado, y restringe `EXECUTE` exclusivamente a `authenticated`. |
| **Modificado** | `supabase/database.types.generated.ts` | Actualiza `Database['public']['Functions']['void_delivery_note']['Args']` para incluir `p_tenant_id: string` junto a `p_delivery_note_id: string` y `p_void_reason: string`. |
| **Modificado** | `packages/db/src/queries/sales.ts` | Actualiza `voidDeliveryNote(client, tenantId, deliveryNoteId, voidReason)` para enviar `p_tenant_id: tenantId` al RPC `void_delivery_note`. |
| **Modificado** | `apps/web/src/app/actions/sales.ts` | Actualiza `voidDeliveryNoteAction` para pasar `resolved.tenantId` (proveniente de `requireTenantRole` / cookie validada, nunca del `FormData`) a `voidDeliveryNote(...)`. |
| **Modificado** | `packages/db/test/services.test.mjs` | Actualiza la llamada de prueba a `voidDeliveryNote(client, 'tenant-1', 'note-1', 'duplicate')` y añade aserción explícita verificando el payload exacto `{ p_tenant_id, p_delivery_note_id, p_void_reason }`. |
| **Modificado** | `apps/web/test/tenant-isolation-rbac.test.mjs` | Añade prueba unitaria ISO-01 para `voidDeliveryNoteAction` (contexto multi-tenant A/B, `tenant_id` manipulado en `FormData`, suscripción vencida permitida, tenant inactivo bloqueado) y prueba estática sobre la migración `00010`. |
| **Creado** | `docs/audits/iso-01-remediation-report.md` | Este informe de remediación local. |

> **Nota sobre `apps/web/src/components/sales/VoidNoteForm.tsx`:** no requirió cambios porque el formulario solo envía `delivery_note_id` y `void_reason`; `tenant_id` se resuelve exclusivamente en servidor mediante `requireTenantRole` a partir de la cookie `kora_tenant_id` validada.

---

## 3. Migración `00010` completa

Archivo: `supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql` (solo local; **no aplicada** en staging ni en producción):

```sql
-- =============================================================================
-- Migration 00010: Add explicit tenant scope (p_tenant_id) to void_delivery_note
-- =============================================================================
-- Remediates ISO-01 (cross-tenant context confusion for multi-tenant admins)
-- and ISO-02 (pre-authorization row lock / UUID existence oracle).
--
-- Scope:
--   1. Drop the legacy 2-argument overload public.void_delivery_note(uuid, text)
--      so PostgREST does not retain an unscoped overload.
--   2. Create public.void_delivery_note(p_tenant_id uuid, p_delivery_note_id uuid,
--      p_void_reason text) validating auth.uid(), owner/admin role on p_tenant_id,
--      and early MVCC tenant active state BEFORE locking delivery_notes by both
--      (id, tenant_id).
--   3. Preserve the exact 00006 lock ordering:
--      delivery_notes (FOR UPDATE) -> products (FOR UPDATE, ORDER BY product_id)
--      -> tenants (FOR SHARE), without assert_tenant_feature_access so corrective
--      voids remain allowed while a subscription is expired/suspended and the
--      tenant is still active.
--   4. Revoke EXECUTE from PUBLIC, anon, authenticated, service_role and grant
--      EXECUTE exclusively to authenticated.
-- =============================================================================

DROP FUNCTION IF EXISTS public.void_delivery_note(uuid, text);

CREATE OR REPLACE FUNCTION public.void_delivery_note(
  p_tenant_id uuid,
  p_delivery_note_id uuid,
  p_void_reason text
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_item record;
  v_product record;
BEGIN
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para anular una venta';
  END IF;

  -- Validar parámetros obligatorios
  IF p_tenant_id IS NULL OR p_delivery_note_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el negocio y la nota de entrega';
  END IF;

  -- Validar motivo
  IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';
  END IF;

  -- Validar permisos sobre p_tenant_id antes de tocar delivery_notes
  -- (cierra ISO-01 e ISO-02: ningún usuario no autorizado adquiere locks ni
  -- recibe oráculo de existencia de UUIDs ajenos).
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Solo owner o admin pueden anular notas de entrega';
  END IF;

  -- Comprobación temprana sin bloqueo de fila (lectura MVCC) para fallo rápido.
  -- No se adquiere lock temprano sobre public.tenants para evitar ciclos con
  -- create_delivery_note (products -> tenants).
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = p_tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Bloquear nota exigiendo coincidencia exacta de (id, tenant_id) para evitar
  -- anulaciones concurrentes y preservar el orden de bloqueos
  -- delivery_notes -> products -> tenants.
  SELECT *
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de entrega no encontrada en este negocio';
  END IF;

  IF v_note.status = 'voided' THEN
    RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';
  END IF;

  -- Devolver stock de cada artículo en orden determinista por product_id.
  FOR v_item IN
    SELECT *
    FROM public.delivery_note_items
    WHERE delivery_note_id = v_note.id
      AND tenant_id = p_tenant_id
    ORDER BY product_id
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No se encontró el producto % para devolver el inventario',
        v_item.product_id;
    END IF;

    UPDATE public.products
    SET
      stock_qty = stock_qty + v_item.qty,
      updated_at = now()
    WHERE id = v_product.id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      qty_delta,
      stock_before,
      stock_after,
      unit_cost_usd,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_product.id,
      'sale_void_in',
      v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty + v_item.qty,
      v_product.cost_usd,
      'delivery_note_void',
      v_note.id,
      'Anulación nota #' || v_note.correlative_number,
      v_actor_id
    );
  END LOOP;

  -- Serialización final contra desactivación concurrente del negocio.
  -- Adquirida después de delivery_notes y products (orden delivery_notes ->
  -- products -> tenants) para no introducir ciclos nuevos.
  PERFORM 1
  FROM public.tenants
  WHERE id = p_tenant_id
    AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Anular únicamente los pagos de esta nota y tenant
  UPDATE public.payments
  SET is_voided = true
  WHERE delivery_note_id = v_note.id
    AND tenant_id = p_tenant_id
    AND is_voided = false;

  -- No modificar saldos del cliente.
  -- Los créditos y saldos a favor están fuera del alcance actual.

  -- Actualizar estado de la nota
  UPDATE public.delivery_notes
  SET
    status = 'voided',
    void_reason = trim(p_void_reason),
    voided_by = v_actor_id,
    voided_at = now()
  WHERE id = v_note.id
    AND tenant_id = p_tenant_id;

  -- Registrar auditoría
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'sale.voided',
    'delivery_note',
    v_note.id,
    jsonb_build_object(
      'correlative_number', v_note.correlative_number,
      'total_usd', v_note.total_usd,
      'paid_usd', v_note.paid_usd,
      'change_usd', v_note.change_usd,
      'change_amount_original', v_note.change_amount_original,
      'change_currency', v_note.change_currency,
      'void_reason', trim(p_void_reason)
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  TO authenticated;
```

---

## 4. Comparación de firma antigua vs. firma nueva

| Capa | Firma antigua (`00001` / `00006`) | Firma nueva (`00010`) |
| --- | --- | --- |
| **PostgreSQL RPC** | `public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) RETURNS void` | `public.void_delivery_note(p_tenant_id uuid, p_delivery_note_id uuid, p_void_reason text) RETURNS void` (eliminando antes la sobrecarga `(uuid, text)`) |
| **Tipos TS (`supabase/database.types.generated.ts`)** | `{ p_delivery_note_id: string; p_void_reason: string }` | `{ p_delivery_note_id: string; p_tenant_id: string; p_void_reason: string }` |
| **Wrapper `@kora/db` (`packages/db/src/queries/sales.ts`)** | `voidDeliveryNote(client, deliveryNoteId, voidReason)` | `voidDeliveryNote(client, tenantId, deliveryNoteId, voidReason)` |
| **Server Action (`apps/web/src/app/actions/sales.ts`)** | `voidDeliveryNote(resolved.supabase, deliveryNoteId, voidReason)` | `voidDeliveryNote(resolved.supabase, resolved.tenantId, deliveryNoteId, voidReason)` |

---

## 5. Verificación del aislamiento por `p_tenant_id`

1. **Eliminación de sobrecarga heredada:** `DROP FUNCTION IF EXISTS public.void_delivery_note(uuid, text);` evita que PostgREST conserve una versión de 2 argumentos sin `p_tenant_id`.
2. **Validación previa al bloqueo de filas (cierra ISO-01 e ISO-02):**
   - `auth.uid() IS NULL` → rechaza sin tocar tablas.
   - `p_tenant_id IS NULL OR p_delivery_note_id IS NULL` → rechaza sin tocar tablas.
   - `p_void_reason IS NULL OR length(trim(p_void_reason)) < 3` → rechaza sin tocar tablas.
   - `public.has_tenant_role(p_tenant_id, ARRAY['owner', 'admin'])` → valida membresía activa y rol explícitamente sobre `p_tenant_id` **antes** de consultar o bloquear `public.delivery_notes`.
   - Comprobación MVCC temprana de `public.tenants (id = p_tenant_id AND is_active = true)` sin adquirir lock sobre `tenants`.
3. **Filtro estricto de pertenencia en todas las tablas tocadas:**
   - `public.delivery_notes`: `WHERE id = p_delivery_note_id AND tenant_id = p_tenant_id FOR UPDATE` (si la nota pertenece a otro negocio, falla con `'Nota de entrega no encontrada en este negocio'`).
   - `public.delivery_note_items`: `WHERE delivery_note_id = v_note.id AND tenant_id = p_tenant_id ORDER BY product_id`.
   - `public.products`: `WHERE id = v_item.product_id AND tenant_id = p_tenant_id FOR UPDATE` y `UPDATE ... WHERE id = v_product.id AND tenant_id = p_tenant_id`.
   - `public.inventory_movements`: inserta con `tenant_id = p_tenant_id`.
   - `public.tenants`: `WHERE id = p_tenant_id AND is_active = true FOR SHARE`.
   - `public.payments`: `WHERE delivery_note_id = v_note.id AND tenant_id = p_tenant_id AND is_voided = false`.
   - `public.delivery_notes` (`UPDATE`): `WHERE id = v_note.id AND tenant_id = p_tenant_id`.
   - `public.audit_logs`: inserta con `tenant_id = p_tenant_id`.
4. **Orden de bloqueos y reglas de negocio preservadas (`00006` / `DEF-01`):**
   - Mantiene exactamente el orden `delivery_notes (FOR UPDATE)` → `products (FOR UPDATE, ORDER BY product_id)` → `tenants (FOR SHARE)` para no introducir deadlocks con `create_delivery_note`.
   - No llama a `assert_tenant_feature_access`, manteniendo permitida la anulación correctiva mientras `tenants.is_active = true` aunque la suscripción esté vencida o suspendida.
5. **Contexto en TypeScript (`apps/web`):**
   - `voidDeliveryNoteAction` utiliza exclusivamente `resolved.tenantId` devuelto por `requireTenantRole({ allowedRoles: ['owner', 'admin'], requireActiveSubscription: false })`, ignorando cualquier campo `tenant_id` manipulado en `FormData`.

---

## 6. Privilegios finales de `EXECUTE`

La migración `00010` aplica exactamente el modelo de privilegios mínimo vigente en `00007`:

```sql
REVOKE ALL ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  TO authenticated;
```

| Rol | `EXECUTE` en `public.void_delivery_note(uuid, uuid, text)` |
| --- | --- |
| `PUBLIC` | Revocado |
| `anon` | Revocado |
| `authenticated` | **Concedido** |
| `service_role` | Revocado |

---

## 7. Pruebas ejecutadas y resultados exactos

Todas las validaciones se ejecutaron **localmente** sin conexión mutadora ni remota a Supabase:

| # | Comando | Tipo de verificación | Resultado | Detalle exacto |
| --- | --- | --- | --- | --- |
| 1 | `pnpm --filter @kora/db test` | Unitaria con cliente RPC mockeado | **PASS** | `19 / 19` pasadas (`0` fallos). Confirma `voidDeliveryNote(client, 'tenant-1', 'note-1', 'duplicate')` enviando `{ p_tenant_id: 'tenant-1', p_delivery_note_id: 'note-1', p_void_reason: 'duplicate' }`. |
| 2 | `pnpm --filter @kora/domain test` | Unitaria de reglas de dominio | **PASS** | `7 / 7` pasadas (`0` fallos). Sin regresiones en dominio. |
| 3 | `pnpm --filter web test` | Unitaria con mocks de Supabase/cookies + verificación estática SQL de `00010` | **PASS** | `30 / 30` pasadas (`0` fallos). Incluye pruebas `DEF-01`, `DEF-02`, `Fase C` e `ISO-01` (unitaria + estática). |
| 4 | `pnpm -r run check-types` | Compilación TypeScript (`tsc --noEmit`) | **PASS** | `3 / 3` paquetes (`@kora/domain`, `@kora/db`, `web`), código de salida `0`. Confirma que no quedan llamadas con la firma antigua de 3 argumentos en el monorepo. |
| 5 | `pnpm --filter web build` | Build de producción Next.js 15 (`next build`) | **PASS** | Código de salida `0`. Compilación, linting, validación de tipos y 26/26 rutas generadas sin errores. |

> **Aclaración metodológica (honestidad de alcance):** las pruebas anteriores son **unitarias (con mocks), estáticas sobre el SQL de `00010` y de compilación/build local**. **No** sustituyen la prueba real contra PostgreSQL en `kora-pos-staging` con JWTs reales de un usuario multi-tenant (`owner`/`admin` en Tenant A y Tenant B) una vez autorizada y aplicada `00010`.

---

## 8. Riesgos y limitaciones pendientes

1. **Migración `00010` aún no aplicada en `kora-pos-staging` (`cnezjenbqwmljvnndjhx`):** mientras `00010` no se aplique en staging, la base de datos remota sigue exponiendo la firma antigua `public.void_delivery_note(uuid, text)` y el código local actualizado (`apps/web` / `@kora/db`) espera la nueva firma de 3 parámetros (`p_tenant_id`, `p_delivery_note_id`, `p_void_reason`).
2. **Despliegue coordinado (breaking change de firma):** dado que `00010` elimina `void_delivery_note(uuid, text)` y crea `void_delivery_note(uuid, uuid, text)`, la aplicación de `00010` y el despliegue del código web correspondiente deben coordinarse en la misma ventana de mantenimiento (en staging no hay tráfico externo de producción, pero debe verificarse al reiniciar/probar la app web local contra staging).
3. **Validación real pendiente en staging:** tras aplicar `00010` en staging y regenerar/verificar tipos si aplica, queda pendiente ejecutar la verificación en vivo con dos tenants reales:
   - Confirmar en `pg_proc` que existe únicamente `public.void_delivery_note(uuid, uuid, text)` con `EXECUTE` solo para `authenticated`.
   - Confirmar que un usuario `owner`/`admin` de Tenant A y Tenant B, autenticado con JWT real y pasando `p_tenant_id = Tenant A` con una `delivery_note_id` perteneciente a Tenant B, recibe `'Nota de entrega no encontrada en este negocio'` y que la nota, el stock y los pagos de Tenant B permanecen intactos.
   - Confirmar que un usuario sin rol `owner`/`admin` en Tenant A recibe `'Solo owner o admin pueden anular notas de entrega'` sin adquirir lock sobre `delivery_notes` y sin revelar si el `delivery_note_id` existe.
   - Confirmar que una anulación legítima en Tenant A (incluyendo con suscripción vencida y `tenants.is_active = true`) devuelve stock, anula pagos, marca la nota como `voided` y registra `audit_logs`.
4. **Producción (`fbcbdbsmvufgucptdmna`):** totalmente fuera de alcance en esta fase.

---

## 9. Confirmación de restricciones cumplidas

Se confirma expresamente que durante toda la Fase 3.15:

- **NO** se ejecutó ninguna consulta ni sentencia SQL remota en Supabase (ni en `kora-pos-staging` ni en `producción`).
- **NO** se aplicó ninguna migración (`db push`, `db reset`, `migration up` ni MCP `apply_migration`).
- **NO** se modificó ningún archivo `.env`, `.env.local` ni credencial, ni se imprimieron secretos.
- **NO** se ejecutó ninguna operación Git de escritura (`add`, `commit`, `push`, `checkout`, `reset`, etc.).
- El trabajo se detiene en el estado local listo para revisión y autorización explícita del usuario antes de aplicar `00010` en staging.
