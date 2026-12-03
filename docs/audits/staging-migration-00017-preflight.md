# Kora POS — Preflight de Migración `00017` en STAGING

**Fecha:** `2026-12-02`  
**Migración objetivo:** `supabase/migrations/00017_global_official_rates_and_inventory_audit.sql`  
**Proyecto objetivo exclusivo:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`)  
**Producción (`fbcbdbsmvufgucptdmna`):** `0` conexiones, `0` lecturas, `0` escrituras  
**Escrituras remotas realizadas en este preflight:** **Ninguna (`0`) — estrictamente solo lectura**

---

## Dictamen Final: **`READY`** *(mediante Supabase SQL Editor en transacción única)*

- El proyecto enlazado coincide exactamente con **STAGING** (`kora-pos-staging` / `cnezjenbqwmljvnndjhx`).
- Las **16 migraciones previas (`00001`–`00016`)** coinciden 1:1 entre el repositorio local y el historial remoto `supabase_migrations.schema_migrations` sin ninguna discrepancia.
- Ninguno de los 6 objetos nuevos de `00017` existe aún en staging y todas sus dependencias y firmas coinciden con el catálogo vivo en **PostgreSQL 17.12**.
- **Condición operativa clave:** Supabase CLI en esta máquina falla actualmente con `DbConfigLoginRoleStatusError` (`HTTP 403`), por lo que la vía **única recomendada** en el estado actual es **Supabase SQL Editor** (en el Dashboard de `kora-pos-staging`) ejecutando `00017` y su registro en `supabase_migrations.schema_migrations` dentro de una única transacción `BEGIN; ... COMMIT;`.

---

## 1. Proyecto verificado

| Fuente de verificación (solo lectura) | Resultado | Evidencia exacta |
|---|---|---|
| `supabase/.temp/project-ref` | **`MATCH`** | `cnezjenbqwmljvnndjhx` |
| `supabase/.temp/linked-project.json` | **`MATCH`** | `{"ref":"cnezjenbqwmljvnndjhx","name":"kora-pos-staging","organization_id":"xaqyvyererrfigkijwrp"}` |
| MCP `supabase-staging/get_project_url` | **`MATCH`** | `https://cnezjenbqwmljvnndjhx.supabase.co` |
| Motor PostgreSQL vivo (`SELECT version()`) | **`MATCH`** | `PostgreSQL 17.12 on aarch64-unknown-linux-gnu` (BD `postgres`, rol `postgres`) |
| Supabase CLI (`pnpm exec supabase migration list --linked`) | **`TARGET MATCH / CLI 403`** | Resolvió target `kora-pos-staging (cnezjenbqwmljvnndjhx)`, pero falló al inicializar el login role con `DbConfigLoginRoleStatusError` (`HTTP 403`: `"Your account does not have the necessary privileges to access this endpoint"`). |

---

## 2. Estado de migraciones (Local vs Remoto STAGING)

Consultado mediante `supabase-staging/list_migrations` (solo lectura) frente a `supabase/migrations/`:

| Versión | Nombre | Local | Remoto STAGING | Estado |
|---|---|---|---|---|
| `00001` | `baseline_production_schema` | Presente | Aplicada | Sincronizada |
| `00002` | `harden_default_privileges` | Presente | Aplicada | Sincronizada |
| `00003` | `cleanup_residual_grants_and_rates_view` | Presente | Aplicada | Sincronizada |
| `00004` | `normalize_rls_policies_to_authenticated` | Presente | Aplicada | Sincronizada |
| `00005` | `revoke_unused_register_customer_payment` | Presente | Aplicada | Sincronizada |
| `00006` | `harden_void_refund_and_cash_close_rpcs` | Presente | Aplicada | Sincronizada |
| `00007` | `harden_tenant_active_state` | Presente | Aplicada | Sincronizada |
| `00008` | `selective_fk_indexes` | Presente | Aplicada | Sincronizada |
| `00009` | `allow_platform_admin_select_tenants` | Presente | Aplicada | Sincronizada |
| `00010` | `add_tenant_scope_to_void_delivery_note` | Presente | Aplicada | Sincronizada |
| `00011` | `add_product_categories` | Presente | Aplicada | Sincronizada |
| `00012` | `add_commercial_reports_rpc` | Presente | Aplicada | Sincronizada |
| `00013` | `add_platform_set_tenant_active` | Presente | Aplicada | Sincronizada |
| `00014` | `add_tenant_invitations` | Presente | Aplicada | Sincronizada |
| `00015` | `add_update_my_profile_rpc` | Presente | Aplicada | Sincronizada |
| `00016` | `platform_tenant_owner_onboarding` | Presente | Aplicada | Sincronizada |
| `00017` | `global_official_rates_and_inventory_audit` | **Presente** | **Pendiente** | **Única migración pendiente** |

- **Discrepancias en `00001`–`00016`:** **Ninguna (`0`).**
- **Estructura confirmada de `supabase_migrations.schema_migrations`:** `version text NOT NULL`, `statements text[] NULL`, `name text NULL`.

---

## 3. Revisión técnica de `00017` contra el catálogo vivo de STAGING

Archivo revisado (sin modificar): [00017_global_official_rates_and_inventory_audit.sql](file:///j:/Mis proyectos/kora/supabase/migrations/00017_global_official_rates_and_inventory_audit.sql)

### 3.1 Objetos que creará o modificará

| Tipo | Objeto | Acción | Dependencias verificadas en STAGING |
|---|---|---|---|
| Tabla | `public.official_exchange_rates` | **CREATE** | No existe aún; usa `pg_catalog.gen_random_uuid()` (verificado). |
| Índice | `public.idx_official_exchange_rates_latest` | **CREATE** | Sobre `official_exchange_rates(currency_code, effective_date DESC, revision DESC, created_at DESC)`. |
| Tabla | `public.official_rate_sync_state` | **CREATE** | No existe aún. |
| Vista | `public.v_latest_official_exchange_rates` | **CREATE OR REPLACE** | `WITH (security_invoker = true)` sobre `official_exchange_rates`. |
| Vista | `public.v_official_rate_sync_status` | **CREATE OR REPLACE** | `WITH (security_invoker = true)` sobre `official_rate_sync_state` (excluye `last_error`). |
| Políticas RLS | `official_exchange_rates_select_authenticated`, `official_rate_sync_state_select_authenticated` | **DROP IF EXISTS + CREATE** | `FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL)`. |
| Función RPC | `public.sync_official_exchange_rates(text, text, date, timestamptz, numeric, numeric)` | **CREATE OR REPLACE** | `SECURITY DEFINER`, `search_path='pg_catalog','public'`; usa `auth.role()`, `public.is_platform_admin()`, `pg_catalog.hashtext(text)`, `pg_catalog.pg_advisory_xact_lock(bigint)` (todas verificadas). |
| Función RPC | `public.record_official_rate_sync_failure(text, text, text)` | **CREATE OR REPLACE** | `SECURITY DEFINER`, `search_path='pg_catalog','public'`; usa `auth.role()`, `public.is_platform_admin()`. |
| Función RPC | `public.register_inventory_movement(uuid, uuid, text, numeric, numeric, uuid, text)` | **CREATE OR REPLACE** | Firma exacta idéntica a la actual en STAGING (`returns uuid`); mantiene `assert_tenant_feature_access`, `has_tenant_role`, `products`, `suppliers`, `inventory_movements`, `audit_logs` y añade `'purchase_in'` al bloque `IF` de auditoría atómica usando `pg_catalog.jsonb_strip_nulls(jsonb)` (verificado). |

### 3.2 Verificación de seguridad, idempotencia y datos existentes

- **Orden de creación y dependencias:** Correcto de arriba hacia abajo (tablas → índice → vistas → RLS/políticas → `REVOKE`/`GRANT` de tablas y vistas → funciones RPC → `REVOKE`/`GRANT` de funciones). No existen referencias adelantadas.
- **Compatibilidad con `public.audit_logs`:** Confirmado en STAGING que `public.audit_logs` no tiene restricciones `CHECK` sobre `action` que bloqueen `'inventory.purchase_in'`.
- **Compatibilidad con `register_inventory_movement`:** La firma de 7 parámetros y los `DEFAULT NULL` coinciden exactamente con el objeto actual en STAGING, por lo que `CREATE OR REPLACE FUNCTION` actualiza el cuerpo in-place sin romper llamadores ni crear sobrecargas.
- **Privilegios (`GRANT`/`REVOKE`):**
  - `PUBLIC` y `anon`: `0` privilegios en tablas, vistas y funciones.
  - `service_role`: `0` privilegios en tablas y vistas; `EXECUTE` únicamente en los 2 RPC globales (`sync_official_exchange_rates` y `record_official_rate_sync_failure`), sin acceso a tablas ni RPCs de tenants.
  - `authenticated`: `SELECT` en `official_exchange_rates`, `v_latest_official_exchange_rates`, `v_official_rate_sync_status` y solo en las 7 columnas no sensibles de `official_rate_sync_state` (**sin permiso sobre `last_error`**); `0` privilegios de escritura directa (`INSERT`/`UPDATE`/`DELETE`); `EXECUTE` en los RPC de sincronización protegido internamente por `public.is_platform_admin()` (`ERRCODE = '42501'`); `EXECUTE` preservado en `register_inventory_movement`.
- **Idempotencia ante re-ejecución / fallo parcial:** Todos los DDL son idempotentes (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE VIEW`, `DROP POLICY IF EXISTS`, `CREATE OR REPLACE FUNCTION`, `REVOKE ALL` antes de `GRANT`). Si se ejecuta dentro de `BEGIN; ... COMMIT;`, cualquier fallo revierte el 100% sin dejar estado parcial.
- **Riesgos sobre datos existentes:** **Ninguno (riesgo cero de pérdida o mutación de datos).** No ejecuta `ALTER TABLE`, `DROP TABLE`, `DELETE` ni `UPDATE` sobre datos existentes; solo crea 2 tablas globales vacías, 2 vistas y actualiza la lógica de auditoría de futuros movimientos `purchase_in` en `register_inventory_movement`.

### 3.3 Riesgos encontrados durante el preflight

| Severidad | Riesgo | Impacto y mitigación |
|---|---|---|
| **MEDIUM** | **Supabase CLI devuelve `HTTP 403 DbConfigLoginRoleStatusError`** en la máquina local al ejecutar `supabase migration list --linked`. | Impide usar `supabase db push` en este momento sin antes reparar la sesión/permisos de CLI. **Mitigación:** aplicar mediante **Supabase SQL Editor** en transacción única `BEGIN; ... COMMIT;` registrando `00017` en `supabase_migrations.schema_migrations`. |
| **LOW** | **En SQL Editor, `schema_migrations` no se actualiza automáticamente.** | Si se ejecutara solo el archivo SQL sin insertar la fila en `supabase_migrations.schema_migrations`, una futura ejecución de CLI detectaría desincronización. **Mitigación:** incluir el `INSERT INTO supabase_migrations.schema_migrations` dentro de la misma transacción `BEGIN; ... COMMIT;` del procedimiento. |
| **LOW** | **PostgREST schema cache (`pgrst`) tras crear tablas/vistas nuevas.** | En algunos casos PostgREST tarda unos segundos en refrescar su caché de esquema tras DDL manual en SQL Editor. **Mitigación:** añadir `NOTIFY pgrst, 'reload schema';` justo antes de `COMMIT;` (o esperar refresco automático) y confirmar con las consultas de verificación. |

---

## 4. Comparación de canales y procedimiento único elegido

### Comparación

| Criterio | Opción A: Supabase CLI (`db push --remote`) | Opción B: Supabase SQL Editor (Dashboard STAGING) |
|---|---|---|
| **Disponibilidad real verificada hoy** | **NO OPERATIVA (`HTTP 403 DbConfigLoginRoleStatusError`)** | **OPERATIVA** (acceso directo del propietario al proyecto `kora-pos-staging`) |
| **Transaccionalidad atómica** | Sí (por archivo) | Sí, envolviendo explícitamente en `BEGIN; ... COMMIT;` |
| **Registro en `supabase_migrations.schema_migrations`** | Automático | Manual pero atómico dentro del mismo bloque `BEGIN; ... COMMIT;` |
| **Riesgo de aplicar migraciones no deseadas** | Bajo (solo hay 1 pendiente), pero depende de sesión CLI válida | Nulo si se pega exclusivamente el contenido de `00017` tras verificar `current_database()` y project ref en la URL |

### Opción única elegida: **Supabase SQL Editor (Dashboard de `kora-pos-staging`)**

**Justificación:** En el estado real verificado en este preflight, Supabase CLI está bloqueada por `DbConfigLoginRoleStatusError (HTTP 403)` sobre la cuenta local, mientras que el historial remoto `00001`–`00016` está 100% limpio y alineado. Ejecutar `00017` en el SQL Editor del proyecto **`kora-pos-staging` (`cnezjenbqwmljvnndjhx`)** dentro de una única transacción `BEGIN; ... COMMIT;` que incluya el registro en `supabase_migrations.schema_migrations` y `NOTIFY pgrst, 'reload schema';` permite aplicar **exclusivamente `00017`** de forma atómica, sin tocar producción y manteniendo paridad exacta con el historial de migraciones.

### Procedimiento paso a paso (NO ejecutar hasta autorización del propietario)

1. Abrir el Dashboard de Supabase exclusivamente en el proyecto **`kora-pos-staging`** y confirmar en la barra de dirección el ref **`cnezjenbqwmljvnndjhx`** (nunca `fbcbdbsmvufgucptdmna`).
2. Abrir **SQL Editor → New query** y ejecutar primero la verificación de pre-check (solo lectura):
   ```sql
   SELECT version(), current_database(), current_user,
          (SELECT max(version) FROM supabase_migrations.schema_migrations) AS last_migration;
   ```
   Confirmar `last_migration = '00016'` y `PostgreSQL 17.12`.
3. En una nueva pestaña del SQL Editor, ejecutar en **una única transacción atómica**:
   ```sql
   BEGIN;

   -- [Pegar aquí el contenido íntegro y sin cambios de:
   --  supabase/migrations/00017_global_official_rates_and_inventory_audit.sql]

   INSERT INTO supabase_migrations.schema_migrations (version, name)
   VALUES ('00017', 'global_official_rates_and_inventory_audit')
   ON CONFLICT (version) DO NOTHING;

   NOTIFY pgrst, 'reload schema';

   COMMIT;
   ```
4. Ejecutar inmediatamente las consultas de solo lectura de la **Sección 5** para verificar objetos, permisos, ocultación de `last_error`, `service_role`, `register_inventory_movement` y registro de `00017`.

---

## 5. Consultas SQL de verificación post-aplicación (100% solo lectura)

### 5.1 Existencia de tablas, índices, vistas y RLS
```sql
SELECT
  c.relname AS object_name,
  CASE c.relkind
    WHEN 'r' THEN 'table'
    WHEN 'v' THEN 'view'
    WHEN 'i' THEN 'index'
  END AS object_type,
  c.relrowsecurity AS rls_enabled,
  c.reloptions AS view_options
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'official_exchange_rates',
    'official_rate_sync_state',
    'idx_official_exchange_rates_latest',
    'v_latest_official_exchange_rates',
    'v_official_rate_sync_status'
  )
ORDER BY object_type, object_name;
```
**Esperado:** 5 filas; `rls_enabled = true` en ambas tablas; `view_options = {security_invoker=true}` en ambas vistas.

### 5.2 Existencia, firmas, `SECURITY DEFINER` y `search_path` de las funciones RPC
```sql
SELECT
  p.proname,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_catalog.pg_get_function_result(p.oid) AS return_type,
  p.prosecdef AS is_security_definer,
  p.proconfig AS fn_config
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'sync_official_exchange_rates',
    'record_official_rate_sync_failure',
    'register_inventory_movement'
  )
ORDER BY p.proname;
```
**Esperado:** 3 filas exactas (sin sobrecargas duplicadas), todas con `is_security_definer = true` y `fn_config = {search_path="pg_catalog, public"}`.

### 5.3 Matriz de permisos efectivos sobre tablas y vistas
```sql
SELECT
  obj.name AS object_name,
  r.rol,
  has_table_privilege(r.rol, 'public.' || obj.name, 'SELECT') AS can_select,
  has_table_privilege(r.rol, 'public.' || obj.name, 'INSERT') AS can_insert,
  has_table_privilege(r.rol, 'public.' || obj.name, 'UPDATE') AS can_update,
  has_table_privilege(r.rol, 'public.' || obj.name, 'DELETE') AS can_delete
FROM (VALUES
  ('official_exchange_rates'),
  ('official_rate_sync_state'),
  ('v_latest_official_exchange_rates'),
  ('v_official_rate_sync_status')
) AS obj(name)
CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(rol)
ORDER BY obj.name, r.rol;
```
**Esperado:**
- `anon`: `false` en todo.
- `service_role`: `false` en todo (0 privilegios directos de tabla/vista).
- `authenticated`: `can_insert = can_update = can_delete = false` en todos; `can_select = true` en `official_exchange_rates`, `v_latest_official_exchange_rates` y `v_official_rate_sync_status`; **`can_select = false` a nivel de tabla completa en `official_rate_sync_state`** (porque solo tiene `SELECT` por columna).

### 5.4 Verificación explícita de que `authenticated` NO puede leer `official_rate_sync_state.last_error`
```sql
SELECT
  a.attname AS column_name,
  has_column_privilege('anon', 'public.official_rate_sync_state', a.attname, 'SELECT') AS anon_select,
  has_column_privilege('authenticated', 'public.official_rate_sync_state', a.attname, 'SELECT') AS auth_select,
  has_column_privilege('service_role', 'public.official_rate_sync_state', a.attname, 'SELECT') AS sr_select
FROM pg_catalog.pg_attribute a
WHERE a.attrelid = 'public.official_rate_sync_state'::regclass
  AND a.attnum > 0
  AND NOT a.attisdropped
ORDER BY a.attnum;
```
**Esperado:** `auth_select = false` **en `last_error`**, `auth_select = true` en las otras 7 columnas (`provider_id`, `source_label`, `last_attempt_at`, `last_success_at`, `last_status`, `last_effective_date`, `updated_at`), y `anon_select = sr_select = false` en todas.

Además confirmar que `v_official_rate_sync_status` no contiene `last_error`:
```sql
SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'v_official_rate_sync_status'
ORDER BY ordinal_position;
```
**Esperado:** 7 columnas; **`last_error` ausente**.

### 5.5 Políticas RLS activas
```sql
SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('official_exchange_rates', 'official_rate_sync_state')
ORDER BY tablename, policyname;
```
**Esperado:** exactamente 2 políticas `FOR SELECT TO {authenticated} USING ((auth.uid() IS NOT NULL))`.

### 5.6 Permisos efectivos de ejecución (`EXECUTE`) sobre las funciones RPC
```sql
SELECT
  p.proname,
  has_function_privilege('PUBLIC', p.oid, 'EXECUTE') AS public_exec,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS sr_exec
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'sync_official_exchange_rates',
    'record_official_rate_sync_failure',
    'register_inventory_movement'
  )
ORDER BY p.proname;
```
**Esperado:**
- `sync_official_exchange_rates`: `public=false, anon=false, authenticated=true` *(guardado por `is_platform_admin()`)*`, service_role=true`.
- `record_official_rate_sync_failure`: `public=false, anon=false, authenticated=true` *(guardado por `is_platform_admin()`)*`, service_role=true`.
- `register_inventory_movement`: `public=false, anon=false, authenticated=true, service_role=false`.

### 5.7 Verificación del cuerpo actualizado de `register_inventory_movement` (`purchase_in`)
```sql
SELECT
  pg_catalog.pg_get_functiondef(p.oid) LIKE '%''purchase_in'', ''internal_use'', ''waste'', ''adjustment''%' AS audits_purchase_in,
  pg_catalog.pg_get_functiondef(p.oid) LIKE '%IF v_actor_id IS NULL THEN%' AS checks_auth_uid,
  pg_catalog.pg_get_functiondef(p.oid) LIKE '%Stock insuficiente para movimiento de inventario%' AS has_inventory_stock_msg
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'register_inventory_movement';
```
**Esperado:** `audits_purchase_in = true`, `checks_auth_uid = true`, `has_inventory_stock_msg = true`.

*(Y tras realizar una compra de prueba desde la interfaz `/inventario` durante el QA posterior, validar con esta consulta de solo lectura que genera el evento `inventory.purchase_in` sin duplicados:)*
```sql
SELECT id, created_at, actor_id, action, entity_type, entity_id, metadata
FROM public.audit_logs
WHERE action = 'inventory.purchase_in'
ORDER BY created_at DESC
LIMIT 5;
```

### 5.8 Verificación del registro de la migración `00017`
```sql
SELECT version, name
FROM supabase_migrations.schema_migrations
WHERE version >= '00015'
ORDER BY version;
```
**Esperado:** filas `00015`, `00016` y `00017` (`global_official_rates_and_inventory_audit`).
