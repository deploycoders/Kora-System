# Kora POS — Plan consolidado y definitivo de remediación de seguridad (`00001`–`00008`)

**Fecha de consolidación:** 2026-11-30 *(Fase 3.5 — Especificación definitiva previa a la generación de `00002`–`00008`)*  
**Proyecto de referencia (producción, solo lectura):** `fbcbdbsmvufgucptdmna` (`PostgreSQL 17.12`)  
**Proyecto destino (staging):** `cnezjenbqwmljvnndjhx` (`PostgreSQL 17.12`)  
**Fuentes consolidadas:** [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md), [security-findings-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-findings-review.md), [staging-reconstruction-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/staging-reconstruction-plan.md), [baseline-adversarial-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/baseline-adversarial-review.md), [final-migration-readiness-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/final-migration-readiness-review.md), auditoría de uso de `SUPABASE_SERVICE_ROLE_KEY` y [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql).

> **Estado del baseline histórico:** [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql) **permanece intacto sin cambios** como fotografía 1:1 del esquema auditado de producción. Todas las correcciones de seguridad, privilegios, políticas, funciones e índices se aplican exclusivamente en las migraciones incrementales `00002`–`00008`.

---

## 1. Resumen ejecutivo y numeración definitiva (`00001`–`00008` + tarea TS)

| Orden | Archivo / Entregable | Objetivo único | Objetos afectados | Dependencias |
|---:|---|---|---|---|
| **1** | `00001_baseline_production_schema.sql` *(generado, sin cambios)* | Reproducir fielmente el esquema base de producción (paridad 1:1 verificable por catálogos PostgreSQL) | 5 ext, 21 tablas, 155 constraints, 73 índices (29+44), 49 funciones, 8 triggers, 6 vistas, 21 RLS + 22 políticas, grants auditados | Staging vacío en `public` + verificación `list_extensions` |
| **2** | `00002_harden_default_privileges.sql` | Normalizar los privilegios por defecto de `postgres` (globales y de esquema `public`) bajo principio *secure-by-default* | `ALTER DEFAULT PRIVILEGES FOR ROLE postgres` (globales + `IN SCHEMA public`) sobre `FUNCTIONS`, `TABLES` y `SEQUENCES` | `00001` |
| **3** | `00003_cleanup_residual_grants_and_rates_view.sql` | Adoptar **Opción B** para `service_role` (`REVOKE ALL` en `public`), eliminar privilegios residuales `xtm`/`Dxtm` en tablas y vistas, y restringir `v_latest_exchange_rates` a `SELECT` para `authenticated` | 21 tablas, 6 vistas y 49 funciones del esquema `public` (sin tocar `auth`, `storage` ni otros esquemas) | `00001`, `00002` |
| **4** | `00004_normalize_rls_policies_to_authenticated.sql` | Normalizar las 15 políticas RLS activas de `{public}` a `TO authenticated` y retirar la política huérfana `profiles_update_own` | 16 políticas `{public}` → resultado final: **21 políticas RLS**, 100 % `TO authenticated` | `00001`, `00003` |
| **5** | `00005_revoke_unused_register_customer_payment.sql` | Conservar la definición SQL de `register_customer_payment` y revocar `EXECUTE` a `PUBLIC`, `anon`, `authenticated` y `service_role` | `public.register_customer_payment(...)` | `00001` |
| **6** | `00006_harden_void_refund_and_cash_close_rpcs.sql` | **ADV-02 (Opción 1 de lock graph):** añadir validación de `tenants.is_active = true` respetando el DAG real de bloqueos (`delivery_notes → products → tenants`) en `void_delivery_note` y `register_delivery_note_refund`, sin exigir suscripción vigente a operaciones correctivas ni a `close_cash_register` | `public.void_delivery_note`, `public.register_delivery_note_refund` (`close_cash_register` sin cambios funcionales) | `00001`, `00005` |
| **7** | `00007_harden_tenant_active_state.sql` | **ADV-01 (migración dedicada):** exigir `tenants.is_active = true` en las 3 RPCs de gestión de miembros y en `tenant_has_feature` | `public.add_tenant_member`, `public.set_tenant_member_active`, `public.update_tenant_member_role`, `public.tenant_has_feature` | `00001` |
| **8** | `00008_selective_fk_indexes.sql` | Crear únicamente los 2 índices FK aprobados cuya utilidad está justificada | `public.tenant_subscriptions(billing_option_id)`, `public.audit_logs(actor_id)` | `00001` |
| **TS** | *(Tarea de código independiente — NO migración SQL)* | Retirar el wrapper TypeScript sin uso `getTenantEffectiveEntitlements()` de `packages/db/src/queries/tenants.ts` (manteniendo `_get_tenant_effective_entitlements` privada sin `GRANT EXECUTE`), junto con alineaciones posteriores de `packages/db`, `packages/domain` y `apps/web` | `packages/db`, `packages/domain`, `apps/web` | Post-migraciones `00001`–`00008` |

> **Compuerta de aislamiento:** Staging (`cnezjenbqwmljvnndjhx`) no recibirá tráfico, seeds operativos ni credenciales reales hasta haber aplicado y verificado **`00001` hasta `00007`** (todas las migraciones de endurecimiento de seguridad).

---

## 2. Especificación definitiva por migración (`00002`–`00008`)

### 2.1 `00002_harden_default_privileges.sql`

- **Fundamento técnico (PostgreSQL 17):**
  - En PostgreSQL, los privilegios por defecto incorporados (`acldefault()`) otorgan **`EXECUTE` sobre `FUNCTIONS`/`ROUTINES` a `PUBLIC` de manera global** (en cualquier esquema), mientras que `TABLES` y `SEQUENCES` no otorgan privilegios a `PUBLIC` por defecto.
  - Las reglas definidas con `ALTER DEFAULT PRIVILEGES ... IN SCHEMA public` son **estrictamente aditivas** sobre los defaults globales (o sobre los defaults incorporados si no existe entrada global en `pg_default_acl`). Por tanto, revocar `ON FUNCTIONS` únicamente con `IN SCHEMA public` **no elimina** el permiso global `PUBLIC=X` en funciones futuras; se requiere una revocación **global** (sin cláusula `IN SCHEMA`) además de las revocaciones específicas del esquema `public`.
  - Limitación de plataforma: las entradas de `pg_default_acl` pertenecientes a `supabase_admin` no pueden modificarse bajo el rol no-superuser `postgres`; esto no afecta a los objetos creados por las migraciones de Kora (ejecutadas como `postgres`), pero sí a eventuales objetos creados directamente por `supabase_admin`.
- **Alcance exacto:**
  1. **Revocaciones globales para `postgres` (sin `IN SCHEMA`):**
     - `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;` *(obligatoria para suprimir el default incorporado `PUBLIC=X`)*
     - `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;` *(defensiva)*
     - `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;` *(defensiva)*
  2. **Revocaciones en el esquema `public` para `postgres`:**
     - `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;`
     - `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;`
     - `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;`
- **Comportamiento esperado:** todo objeto nuevo (`TABLE`, `VIEW`, `SEQUENCE`, `FUNCTION`/`PROCEDURE`) creado posteriormente por `postgres` en `public` nace con **0 privilegios** para `PUBLIC`, `anon`, `authenticated` y `service_role`, conservando `postgres` todos los privilegios de propietario. No modifica objetos preexistentes (que se sanean en `00003`–`00005`).
- **Criterios de validación:**
  1. Inspección de `pg_default_acl` para `defaclrole = 'postgres'::regrole` (tanto `defaclnamespace = 0` como `public`): ausencia total de concesiones a `PUBLIC`, `anon`, `authenticated` y `service_role`.
  2. **Prueba transaccional obligatoria ejecutada como `postgres` y finalizada con `ROLLBACK`:** dentro de `BEGIN; ... ROLLBACK;`, crear en `public` una tabla normal de prueba (no `TEMP`, para evaluar el esquema `public`), una vista de prueba, una secuencia de prueba y una función de prueba; verificar mediante `has_table_privilege`, `has_sequence_privilege` y `has_function_privilege` que `PUBLIC`, `anon`, `authenticated` y `service_role` tienen `false` en todos los privilegios (y `postgres` mantiene propiedad/acceso); finalizar con `ROLLBACK` sin dejar residuos.

---

### 2.2 `00003_cleanup_residual_grants_and_rates_view.sql`

- **Postura definitiva de `service_role` (Opción B aprobada):**
  - La auditoría exhaustiva de solo lectura sobre el repositorio confirmó **0 consumidores activos** de `SUPABASE_SERVICE_ROLE_KEY` en todo el código ejecutable, pruebas y configuraciones de aplicación (`apps/web`, `packages/*`), y que producción ya tiene **0 privilegios DML (`SELECT`/`INSERT`/`UPDATE`/`DELETE`) y 0 `EXECUTE`** para `service_role` en `public`. Asimismo, el usuario confirmó que no conoce integraciones externas dependientes de `service_role` sobre `public`.
  - Se adopta definitivamente la **Opción B**: ejecutar **`REVOKE ALL PRIVILEGES` para `service_role` sobre todas las 21 tablas, 6 vistas y 49 funciones del esquema `public`** (eliminando el privilegio peligroso `TRUNCATE` —que ignora RLS— y los residuales `REFERENCES`, `TRIGGER`, `MAINTAIN`).
  - **No** se conceden privilegios preventivos a `service_role`. Si en el futuro un módulo o Edge Function requiriera acceso vía `service_role`, otorgará `GRANT` explícitos y mínimos en su propia migración.
  - **Límite estricto de esquema:** esta migración opera **exclusivamente sobre el esquema `public`**; **no** modifica permisos sobre `auth`, `storage`, `extensions`, `vault` ni ningún otro esquema.
- **Alcance exacto:**
  1. **21 tablas de `public`:** `REVOKE ALL PRIVILEGES ON TABLE public.<tabla> FROM PUBLIC, anon, authenticated, service_role;` seguido de `GRANT SELECT ON TABLE public.<tabla> TO authenticated;` únicamente sobre las **20 tablas** legibles por usuarios autenticados (las 16 core + 4 SaaS). `public.platform_admins` queda con **0 privilegios** para `PUBLIC`, `anon`, `authenticated` y `service_role` (accesible únicamente desde funciones `SECURITY DEFINER`).
  2. **6 vistas de `public` (incluida `v_latest_exchange_rates`):** `REVOKE ALL PRIVILEGES ON TABLE public.<vista> FROM PUBLIC, anon, authenticated, service_role;` seguido únicamente de `GRANT SELECT ON TABLE public.<vista> TO authenticated;`. La definición SQL y `security_invoker = true` de `v_latest_exchange_rates` permanecen intactos.
  3. **49 funciones de `public`:** garantizar explícitamente `REVOKE ALL PRIVILEGES ON FUNCTION public.<fn>(...) FROM PUBLIC, anon, service_role;` (manteniendo los `GRANT EXECUTE TO authenticated` existentes en las 37 funciones hasta la revocación puntual de `00005`).
- **Comportamiento esperado:**
  - `anon`: **0 privilegios** en las 21 tablas, 6 vistas y 49 funciones de `public`.
  - `service_role`: **0 privilegios** en las 21 tablas, 6 vistas y 49 funciones de `public`.
  - `authenticated`: únicamente `SELECT` en 20 tablas y 6 vistas (incluida `v_latest_exchange_rates`); **0** `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`/`REFERENCES`/`TRIGGER`/`MAINTAIN` directos; **0** privilegios en `platform_admins`.
- **Criterios de validación:** matriz completa vía `has_table_privilege` (las 21 tablas y 6 vistas × los 8 privilegios `arwdDxtm` × `PUBLIC`, `anon`, `authenticated`, `service_role`) y `has_function_privilege` (las 49 funciones × `EXECUTE` × los 4 roles), confirmando exactamente 0 bits residuales `xtm`/`Dxtm` y 0 cambios fuera de `public`.

---

### 2.3 `00004_normalize_rls_policies_to_authenticated.sql`

- **Alcance exacto:**
  - Eliminar la política huérfana `profiles_update_own` sobre `public.profiles` (carece de `GRANT UPDATE` a nivel de tabla y columna; documentada como código muerto en [security-findings-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-findings-review.md)).
  - Reemplazar (`DROP POLICY` + `CREATE POLICY` o `ALTER POLICY ... TO authenticated`) las **15 políticas activas** que actualmente apuntan a `TO public` para que apunten explícitamente a **`TO authenticated`**, preservando de forma literal sus expresiones `USING` y `WITH CHECK`.
- **Comportamiento esperado:** exactamente **21 políticas RLS** en `public`, el **100 %** dirigidas a `roles = '{authenticated}'`, todas las 21 tablas con `rowsecurity = true`, sin cambios funcionales para usuarios autenticados y con defensa en profundidad ante `anon`.
- **Criterios de validación:** consultar `pg_policies` en `public` confirmando `COUNT(*) = 21`, `0` políticas con `'public' = ANY(roles)`, ausencia de `profiles_update_own`, y equivalencia exacta de predicados `qual` / `with_check` en las 21 políticas resultantes.

---

### 2.4 `00005_revoke_unused_register_customer_payment.sql`

- **Alcance exacto:**
  - Conservar intacta la definición SQL de `public.register_customer_payment(uuid, uuid, text, text, numeric, numeric, text)` en `pg_proc`.
  - Ejecutar `REVOKE ALL ON FUNCTION public.register_customer_payment(uuid, uuid, text, text, numeric, numeric, text) FROM PUBLIC, anon, authenticated, service_role;`.
- **Comportamiento esperado:** la función deja de ser invocable por cualquier rol cliente (`authenticated`, incluido `cajero`), neutralizando el hallazgo ADV-02 asociado a funcionalidad fuera de alcance sin destruir el historial del esquema.
- **Criterios de validación:** verificar presencia en `pg_proc`, `has_function_privilege(..., 'EXECUTE') = false` para `PUBLIC`, `anon`, `authenticated` y `service_role`, y rechazo efectivo con `permission denied for function register_customer_payment` al invocarla bajo `SET ROLE authenticated`.

---

### 2.5 `00006_harden_void_refund_and_cash_close_rpcs.sql`

- **Decisión de concurrencia (Opción 1 de la auditoría de lock graph — [final-migration-readiness-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/final-migration-readiness-review.md)):**
  - El análisis exhaustivo del grafo de bloqueos de `00001` demostró que el esquema actual sigue el DAG a nivel de tabla **`delivery_notes → products → tenant_sequences → tenants → {cash_register_sessions, tenant_memberships, tenant_subscriptions}`** (ya que `create_delivery_note` bloquea `products FOR UPDATE` antes de que el trigger `assign_delivery_note_session` bloquee `tenants FOR UPDATE`, y `register_inventory_movement`/`update_product`/`set_product_active` bloquean `products FOR UPDATE` antes de adquirir FK `FOR KEY SHARE` en `tenants`).
  - Por tanto, adquirir un bloqueo de fila sobre `tenants` al inicio de `void_delivery_note` o de `register_delivery_note_refund` **introduciría nuevos ciclos de deadlock** (`tenants ↔ products` contra `create_delivery_note`, y `delivery_notes ↔ tenants` por conflicto `FOR UPDATE` vs FK `FOR KEY SHARE`).
- **Alcance exacto:**
  1. **`public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)`:**
     - Mantener el bloqueo inicial `SELECT * INTO v_note FROM public.delivery_notes WHERE id = p_delivery_note_id FOR UPDATE;` (orden **`delivery_notes`** primero).
     - Añadir comprobación temprana **sin bloqueo de fila** (lectura MVCC) tras validar existencia de la nota: `IF NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = v_note.tenant_id AND t.is_active = true) THEN RAISE EXCEPTION 'El negocio no existe o está inactivo'; END IF;`.
     - Mantener `has_tenant_role(v_note.tenant_id, ARRAY['owner', 'admin'])` y `v_note.status <> 'voided'`.
     - Añadir **`ORDER BY product_id`** en el cursor `FOR v_item IN SELECT * FROM public.delivery_note_items WHERE delivery_note_id = v_note.id AND tenant_id = v_note.tenant_id ORDER BY product_id` antes de adquirir `products FOR UPDATE` (elimina el riesgo intra-tabla `void ↔ void`).
     - **Después** de completar el procesamiento de `products`, adquirir bloqueo serializado `PERFORM 1 FROM public.tenants WHERE id = v_note.tenant_id AND is_active = true FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'El negocio no existe o está inactivo'; END IF;` (respetando estrictamente la dirección **`delivery_notes → products → tenants`** y evitando que una desactivación concurrente del tenant permita confirmar la anulación).
     - **No** invocar `assert_tenant_feature_access` ni exigir suscripción activa (anulaciones correctivas permitidas con suscripción vencida o suspendida).
     - Reafirmar explícitamente `REVOKE ALL` + `GRANT EXECUTE TO authenticated` (manteniendo `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`).
  2. **`public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text)`:**
     - Añadir comprobación temprana **sin bloqueo de fila** (lectura MVCC) inmediatamente tras las validaciones de parámetros y roles: `IF NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = p_tenant_id AND t.is_active = true) THEN RAISE EXCEPTION 'El negocio no existe o está inactivo'; END IF;`.
     - **No** introducir ningún bloqueo temprano sobre `public.tenants` antes de `delivery_notes`: conservar el orden actual **`delivery_notes (FOR UPDATE)` → `INSERT delivery_note_refunds` → trigger `assign_open_cash_session()` (`tenants FOR UPDATE`)**.
     - **No** invocar `assert_tenant_feature_access` ni exigir suscripción activa (devoluciones correctivas permitidas con suscripción vencida o suspendida).
     - Reafirmar explícitamente `REVOKE ALL` + `GRANT EXECUTE TO authenticated` (manteniendo `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`).
  3. **`public.close_cash_register(...)`:**
     - **Sin cambios funcionales** (no se reescribe en `00006` para minimizar superficie de cambio): ya bloquea `tenants FOR UPDATE`, exige `t.is_active IS TRUE`, valida roles (`owner`/`admin`/`cajero`), propiedad (`opened_by = v_actor_id` para cajeros) y `status = 'open'`, y permite cerrar cajas abiertas con suscripción vencida o suspendida sin entitlements. *(La cualificación menor `public.jsonb_object_length` —ADV-08— queda opcional para una intervención futura si se edita esta función.)*
- **Limitación explícita de concurrencia (backlog):**
  - **No se afirma que el sistema quede libre de deadlocks.** Esta migración evita introducir nuevos ciclos a nivel de tabla y elimina los deadlocks `void ↔ void` sobre `products`, pero **persiste el riesgo preexistente de deadlock multi-producto (`products(P1) ↔ products(P2)`) en `create_delivery_note`** ([L1935–L1965](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1935-L1965), iteración de `p_items` sin `ORDER BY product_id`), que queda registrado como **backlog independiente** sin ampliar el alcance de `00006`.
- **Criterios de validación:**
  1. Negocio activo + suscripción vencida o suspendida: `create_delivery_note` y `open_cash_register` fallan (`K0002`); `close_cash_register`, `void_delivery_note` y `register_delivery_note_refund` (con rol válido, sesión abierta y estado correcto) se ejecutan correctamente.
  2. Negocio inactivo (`tenants.is_active = false`) con suscripción `active`: `void_delivery_note`, `register_delivery_note_refund` y `close_cash_register` rechazan la operación (`El negocio no existe o está inactivo`).
  3. Roles, propiedad y estado: `cajero` no puede ejecutar `void_delivery_note` ni `register_delivery_note_refund`; `cajero` solo puede cerrar su propia sesión abierta; notas ya anuladas no pueden re-anularse; notas no anuladas no pueden reembolsarse.
  4. Permisos: `EXECUTE` concedido únicamente a `authenticated` (`PUBLIC`/`anon`/`service_role` = `false`).

---

### 2.6 `00007_harden_tenant_active_state.sql` *(migración dedicada — ADV-01)*

- **Análisis verificado de funciones y callers:**

| Función (`00001`) | Estado actual ante `tenants.is_active = false` | Callers SQL / Código verificados | Corrección exacta en `00007` |
|---|---|---|---|
| `add_tenant_member` ([L1219–L1364](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1219-L1364)) | Bloquea `tenants FOR UPDATE` sin `is_active = true`; permite alta si la suscripción sigue `active`. | **0** callers SQL · `addTenantMemberAction` ([members.ts:76](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/members.ts#L76)), que ya exige `is_active = true`. | Añadir `AND is_active = true` en el bloqueo inicial de `public.tenants` (lanzando `'El negocio no existe o está inactivo'`, idéntico a `transfer_tenant_ownership` y `get_tenant_members`). |
| `set_tenant_member_active` ([L4709–L4856](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L4709-L4856)) | Bloquea `tenants FOR UPDATE` sin `is_active = true`; permite desactivar siempre y reactivar si la suscripción sigue `active`. | **0** callers SQL · `setTenantMemberActiveAction` ([members.ts:110](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/members.ts#L110)), que ya exige `is_active = true`. | Añadir `AND is_active = true` en el bloqueo inicial de `public.tenants` (bloquea tanto activar como desactivar miembros en negocios inactivos). |
| `update_tenant_member_role` ([L5251–L5365](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L5251-L5365)) | Bloquea `tenants FOR UPDATE` sin `is_active = true` y no consulta suscripción; permite cambiar roles siempre. | **0** callers SQL · `updateTenantMemberRoleAction` ([members.ts:93](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/members.ts#L93)), que ya exige `is_active = true`. | Añadir `AND is_active = true` en el bloqueo inicial de `public.tenants`. |
| `tenant_has_feature` ([L883–L921](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L883-L921)) | Devuelve `true` para un negocio inactivo con suscripción `active`, contradiciendo a `assert_tenant_feature_access` (`K0001`). | **0** callers SQL · `checkTenantFeature` ([tenants.ts:160](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts#L160)) con **0** usos actuales en `apps/web`. No rompe ningún flujo legítimo. | Añadir tras `has_tenant_role(...)`: `IF NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = p_tenant_id AND t.is_active = true) THEN RETURN false; END IF;`. |

- **Comportamiento esperado:** conserva intactas firmas, `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`, jerarquías `owner`/`admin`, protección del `owner`, cupos `max_users`, registros en `audit_logs`, y reafirma `REVOKE ALL` + `GRANT EXECUTE TO authenticated` en las 4 funciones.
- **Criterios de validación:** con `tenants.is_active = false` y suscripción `active`, las 3 RPCs de membresía fallan con `'El negocio no existe o está inactivo'` (incluyendo `set_tenant_member_active(..., false)`) y `tenant_has_feature` retorna `false`; con `tenants.is_active = true`, se conservan exactamente los permisos, jerarquías y cupos existentes.

---

### 2.7 `00008_selective_fk_indexes.sql`

- **Alcance exacto:** crear únicamente los **2 índices FK aprobados**:
  1. `CREATE INDEX idx_tenant_subscriptions_billing_option_id ON public.tenant_subscriptions (billing_option_id);`
  2. `CREATE INDEX idx_audit_logs_actor_id ON public.audit_logs (actor_id);`
  *(Los otros 10 FKs sin índice permanecen descartados según la decisión aprobada en [staging-reconstruction-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/staging-reconstruction-plan.md).)*
- **Comportamiento esperado:** el esquema `public` pasa de `73` a `75` índices totales (`29` de PK/UNIQUE + `46` explícitos), sin duplicados ni índices innecesarios.
- **Criterios de validación:** verificar existencia y definición exacta en `pg_indexes`, conteo total = `75`, y comprobación mediante `get_advisors` (`performance`) en staging.

---

### 2.8 Tarea independiente de código TypeScript *(NO migración SQL)*

- Retirar el wrapper TypeScript no utilizado `getTenantEffectiveEntitlements()` de [packages/db/src/queries/tenants.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts) sin crear migración SQL ni conceder `EXECUTE` sobre el helper privado `public._get_tenant_effective_entitlements`.
- Alinear en tareas de código separadas (tras validar `00001`–`00008` en staging) el contrato `PaymentMethod`/`CurrencyCode`, roles de `apps/web/src/app/actions/sales.ts` y `resolveTenantContext`, ejecutando luego `pnpm --filter @kora/domain test`, `pnpm --filter @kora/db test`, `pnpm check-types`, `pnpm lint` y `pnpm build`.

---

## 3. Compatibilidad PostgreSQL 17 confirmada para `00001` (ADV-03 y ADV-04)

Confirmado contra la documentación y el código fuente oficial de PostgreSQL 17 en [final-migration-readiness-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/final-migration-readiness-review.md):

1. **ADV-03 (`CREATE EXTENSION IF NOT EXISTS`, líneas 36–40 de `00001`):** en `src/backend/commands/extension.c` (`CreateExtension()`), PostgreSQL 17 consulta `get_extension_oid()` al inicio y, si la extensión ya existe, emite `NOTICE` y retorna temprano antes de leer `.control` o validar permisos/esquema. Es seguro en staging **siempre que** las 5 extensiones (`plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`) ya estén preinstaladas.
2. **ADV-04 (`GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.<vista>`, líneas 6063–6081 de `00001`):** válido en PostgreSQL 17 (`ACL_ALL_RIGHTS_RELATION` en `src/include/utils/acl.h`, donde `MAINTAIN` es exclusivo de PG ≥ 17). Se conserva en `00001` para paridad 1:1 y se limpia completamente en `00003`. *(Incompatibilidad documentada: `00001` no es compatible con PostgreSQL ≤ 16.)*

---

## 4. Riesgos y pruebas que NO pueden validarse sin PostgreSQL 17 en staging

Dado que no hay motor `psql`/Docker local en esta estación y aún no se ha ejecutado SQL contra staging (`cnezjenbqwmljvnndjhx`), los siguientes riesgos y validaciones **solo podrán comprobarse al ejecutar contra PostgreSQL 17.12 en staging**:

| Categoría | Qué no puede validarse estáticamente y exige PostgreSQL 17 en staging | Acción obligatoria en staging |
|---|---|---|
| **Extensiones y esquema limpio (ADV-03)** | Presencia real de `plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements` y `supabase_vault` en `pg_extension` de staging y ausencia de objetos previos en `public`. | Ejecutar `list_extensions` y `list_tables` de solo lectura en `supabase-staging` **antes** de aplicar `00001`. |
| **Ejecución real de `00001` (ADV-04, ADV-06, ADV-07)** | Ejecución efectiva de las 410 sentencias DDL en PG 17.12 bajo el rol no-superuser `postgres`, especialmente `CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users`, `GRANT ... MAINTAIN` en vistas y `GRANT USAGE ON SCHEMA public`. | Aplicar `00001`, verificar ausencia de errores fatales, confirmar `auth.users.on_auth_user_created` (`tgenabled = 'O'`) en `pg_trigger`, y ejecutar la matriz completa de paridad por catálogos frente a producción. |
| **Default privileges efectivos (`00002`)** | Comprobación empírica en motor PG 17 de que los defaults globales + `IN SCHEMA public` impiden herencia de `PUBLIC=X` en funciones y `arwdDxtm`/`Dxtm` en tablas/vistas/secuencias nuevas. | Ejecutar la **prueba transaccional como `postgres` con tabla, vista, secuencia y función de prueba finalizada con `ROLLBACK`**, validando `has_*_privilege` = `false` para `PUBLIC`, `anon`, `authenticated`, `service_role`. |
| **Privilegios efectivos y RLS (`00003`–`00005`)** | Verificación en tiempo de ejecución de `permission denied` para `anon`, `service_role` (en las 21 tablas, 6 vistas y 49 funciones de `public`) y `authenticated` (en `register_customer_payment` y `platform_admins`), más evaluación real de las 21 políticas RLS `TO authenticated`. | Consultas de catálogo (`has_table_privilege`, `has_function_privilege`, `pg_policies`) + pruebas `SET LOCAL ROLE` en transacciones con `ROLLBACK`. |
| **Comportamiento funcional y bloqueos (`00006`–`00007`)** | Ejecución real de los escenarios de suscripción vencida/suspendida vs `tenants.is_active = false`, validación de roles/propiedad, orden `ORDER BY product_id` en `void_delivery_note` y ausencia de errores de firma/permisos tras `CREATE OR REPLACE FUNCTION`. | Batería funcional en staging (criterios de validación de §2.5 y §2.6) antes de abrir staging a tráfico o seeds. |
| **Advisors y tipos (`00008`)** | Resultado real de `get_advisors` (`security` y `performance`) y verificación adicional de `supabase gen types` contra el esquema reconstruido. | Ejecutar `get_advisors` en `supabase-staging` al completar `00001`–`00008`. |
| **Integraciones externas fuera de Git** | Existencia de webhooks, cron o scripts no versionados configurados directamente en paneles externos usando `SUPABASE_SERVICE_ROLE_KEY`. | Mitigado por confirmación del usuario (sin integraciones externas conocidas sobre `public`) y porque producción ya carece de CRUD/`EXECUTE` para `service_role` en `public`. |
| **Backlog de concurrencia (`create_delivery_note`)** | Riesgo preexistente de deadlock multi-producto (`products(P1) ↔ products(P2)`) en `create_delivery_note` bajo ventas concurrentes con ítems compartidos en orden inverso. | Documentado como backlog independiente; no forma parte de `00006`. |
