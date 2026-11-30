# Kora POS — Fase 1.1: Validación de hallazgos de seguridad y consistencia

**Fecha:** 2026-11-30 · **Conexión utilizada:** `supabase-prod-readonly` (exclusiva, `fbcbdbsmvufgucptdmna`, `supabase_read_only_user`, `transaction_read_only = on`, `default_transaction_read_only = on`) · **Fuente base:** [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md)

**Restricciones respetadas:** solo consultas de lectura sobre catálogos PostgreSQL y archivos del repositorio local; 0 escrituras, 0 cambios de permisos/políticas/funciones, 0 consultas a filas de negocio o datos personales, sin uso de staging ni creación de migraciones.

---

## Tabla resumen de clasificación y priorización

| # | Hallazgo | Clasificación | Riesgo real | Momento recomendado |
|---|---|---|---|---|
| **1** | Permisos de `v_latest_exchange_rates` | **Confirmado** (permisos sobrantes, sin exposición real de escritura) | **Bajo** | **En el baseline** (limpiar ACL; conservar la vista) |
| **2** | Política `profiles_update_own` sin `GRANT UPDATE` | **Confirmado** (política huérfana/inoperante; no rompe funcionalidad actual) | **Nulo / Bajo** | **Migración posterior** (previa decisión de producto) |
| **3** | Privilegios residuales `xtm`/`Dxtm` y `service_role` con `TRUNCATE` | **Confirmado** | **Medio** (operativo y de higiene en `service_role`; bajo en `anon`/`authenticated`) | **En el baseline** (`REVOKE ALL` + grants explícitos limpios) |
| **4** | `pg_default_acl` de `postgres` otorga `TRUNCATE` a `anon` y `ALL` a `authenticated` en objetos futuros | **Confirmado** | **Alto** (para tablas/funciones futuras; `TRUNCATE` omite RLS) | **Antes / al inicio del baseline** |
| **5** | 17 políticas RLS dirigidas a `{public}` en lugar de `{authenticated}` | **Confirmado** (defensa en profundidad) | **Bajo** (mitigado por grants y `auth.uid()`) | **En el baseline o migración posterior** |
| **6a** | `register_customer_payment` sin `assert_tenant_feature_access` ni `tenants.is_active` y sin uso en la app | **Confirmado** (brecha real de superficie expuesta) | **Alto** | **Migración posterior** (revocar `EXECUTE` o proteger antes de exponer) |
| **6b** | `void_delivery_note` y `register_delivery_note_refund` sin `assert_tenant_feature_access` ni check de `tenants.is_active` | **Confirmado** (brecha de tenant inactivo / suscripción suspendida; módulo pendiente de criterio de producto) | **Medio** | **Migración posterior** (al menos validar `tenants.is_active` y definir regla de suscripción) |
| **6c** | `close_cash_register` sin `assert_tenant_feature_access` | **Pendiente de verificar (decisión funcional)** | **Bajo–Medio** (valida `tenants.is_active`, rol y `opened_by`, pero no bloquea suscripción suspendida vía RPC directa) | **Migración posterior** (tras definir política de cierre de caja con suscripción suspendida) |
| **7** | 12 claves foráneas sin índice líder | **Confirmado** | **Bajo** (rendimiento en borrados/consultas futuras) | **Migración posterior** (prioridad media solo en `tenant_subscriptions.billing_option_id` y `audit_logs.actor_id`) |
| **C1** | *(Colateral código)* `getTenantEffectiveEntitlements()` invoca `_get_tenant_effective_entitlements` (revocado a `authenticated`) | **Confirmado** (código muerto roto si se invoca) | **Bajo hoy / Alto si se usa** | **Migración posterior / limpieza de código** |
| **C2** | *(Colateral código)* `resolveTenantContext` no detecta suscripción bloqueada para roles `cajero`/`almacen` | **Confirmado** (dependencia total en RLS/RPC) | **Medio** (agrava hallazgos 6a/6b/6c) | **Migración posterior / ajuste de backend** |
| **C3** | *(Colateral código)* Desfase de formato de `method` en `registerDeliveryNoteRefundAction` (`CASH_USD` vs `cash_usd`) | **Confirmado** (bug funcional latente) | **Medio (funcional)** | **Corrección de código en `apps/web`** (fuera de baseline SQL) |

---

## 1. Permisos de `v_latest_exchange_rates`

### Evidencia SQL

Consulta ejecutada contra `information_schema.views`, `pg_class`, `has_table_privilege` y `pg_rewrite`:

- **Propietario:** `postgres`
- **Propiedad de seguridad:** `reloptions = ["security_invoker=true"]`
- **Dependencias directas:** `public.exchange_rates`
- **Reglas `INSTEAD` (`pg_rewrite` distinto de `_RETURN`):** **0** (`[]`)
- **Triggers sobre la vista:** **0**
- **Actualizabilidad reportada por PostgreSQL (`information_schema.views`):**
  - `is_updatable`: `NO`
  - `is_insertable_into`: `NO`
  - `is_trigger_updatable`: `NO`
  - `is_trigger_deletable`: `NO`
  - `is_trigger_insertable_into`: `NO`
- **ACL cruda:** `postgres=arwdDxtm/postgres; anon=xtm/postgres; authenticated=arwdxtm/postgres; service_role=Dxtm/postgres`

**Matriz de privilegios efectivos (`has_table_privilege`) comparada con `current_exchange_rates`:**

| Rol | `v_latest_exchange_rates` (efectivos) | `current_exchange_rates` (efectivos) |
|---|---|---|
| `PUBLIC` | Ninguno | Ninguno |
| `anon` | `REFERENCES`, `TRIGGER`, `MAINTAIN` (`SELECT/INSERT/UPDATE/DELETE/TRUNCATE = false`) | Ninguno |
| `authenticated` | `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` (`TRUNCATE = false`) | Solo `SELECT` |
| `service_role` | `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` (`SELECT/INSERT/UPDATE/DELETE = false`) | `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` |
| `authenticator` | Ninguno | Ninguno |
| `postgres` | Todos (`arwdDxtm`) | Todos (`arwdDxtm`) |

**Comparación de definición SQL:**

- `v_latest_exchange_rates`: `SELECT DISTINCT ON (tenant_id, currency_code) ... FROM exchange_rates ORDER BY tenant_id, currency_code, created_at DESC;`
- `current_exchange_rates`: `SELECT DISTINCT ON (tenant_id, currency_code) ... FROM exchange_rates er ORDER BY tenant_id, currency_code, created_at DESC, id DESC;` (añade desempate determinista `, id DESC`).

### Evidencia de código

- [rates.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/rates.ts#L5-L23): `getLatestExchangeRates()` consulta directamente `.from('v_latest_exchange_rates').select('*').eq('tenant_id', tenantId)`.
- Consumidores activos en la aplicación web:
  - [layout.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/layout.tsx#L50)
  - [tasas/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/tasas/page.tsx#L27)
- `current_exchange_rates` tiene **0 referencias** en todo el repositorio.

### Evaluación

- **¿Permite escrituras realmente?** **No.** Al usar `DISTINCT ON` y no tener triggers `INSTEAD OF` ni reglas `INSTEAD`, PostgreSQL bloquea cualquier `INSERT`/`UPDATE`/`DELETE` sobre la vista. Adicionalmente, `security_invoker=true` obliga a evaluar permisos sobre `public.exchange_rates`, donde `authenticated` solo tiene `SELECT` y `anon` no tiene `SELECT` ni DML.
- **Riesgo real:** **Bajo** — no existe exposición real de lectura anónima ni de escritura; se trata únicamente de **permisos sobrantes** heredados antes del endurecimiento.
- **Impacto funcional:** Nulo al limpiar permisos a `SELECT` únicamente para `authenticated`. **Importante:** eliminar `v_latest_exchange_rates` sin migrar [rates.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/rates.ts) provocaría un fallo en el primer intento de consulta (aunque tiene fallback a `exchange_rates`).
- **Clasificación:** **Confirmado** (permisos sobrantes sin exposición explotable).
- **Recomendación:** Mantener `v_latest_exchange_rates` en el baseline, pero con ACL limpia (`REVOKE ALL ON public.v_latest_exchange_rates FROM PUBLIC, anon, authenticated, service_role; GRANT SELECT ON public.v_latest_exchange_rates TO authenticated;`). Opcionalmente, en una fase posterior, migrar `rates.ts` a `current_exchange_rates` (que incluye `, id DESC`) y retirar el duplicado.
- **Momento:** **Corregir en el baseline** (limpieza de permisos sin alterar funcionalidad).

---

## 2. `profiles_update_own`

### Evidencia SQL

- **Política RLS (`pg_policies`):**
  - Tabla: `public.profiles` (`rls_enabled = true`, `force_rls = false`)
  - Política: `profiles_update_own` (`PERMISSIVE`, `roles = {public}`, `cmd = UPDATE`)
  - `USING`: `(id = auth.uid())`
  - `WITH CHECK`: `(id = auth.uid())`
- **Grants efectivos en `public.profiles` (`has_table_privilege`):**
  - `authenticated`: `SELECT = true`, `REFERENCES = true`, `TRIGGER = true`, `MAINTAIN = true`, **`UPDATE = false`**, **`INSERT = false`**, **`DELETE = false`**.
  - `anon`: `REFERENCES`, `TRIGGER`, `MAINTAIN` (`SELECT/UPDATE = false`).
  - `PUBLIC`: ninguno.
- **Privilegios a nivel de columna (`information_schema.column_privileges`):** **0 registros** (vacío).
- **Funciones RPC que modifican `public.profiles`:**
  - Escaneo de las 49 funciones en `public`: **solo `handle_new_user()`** ejecuta `INSERT INTO public.profiles` al crearse un usuario en `auth.users`. **Ninguna función** ejecuta `UPDATE` sobre `public.profiles`.

### Evidencia de código

- Única referencia a `profiles` en todo el repositorio: [tenants.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts#L31-L37) (`getCurrentProfile`, consulta únicamente `SELECT *` por `id`), utilizada en [api/auth/me/route.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/auth/me/route.ts#L11).
- No existe ningún servicio, Server Action, endpoint ni formulario que edite `profiles` o `full_name`.

### Evaluación

- **¿Es intencional o rompe funcionalidad?** Coincide con la arquitectura de Kora donde toda escritura se revocó de las tablas y se canaliza por RPC. **No rompe ninguna funcionalidad implementada hoy**, pero la política `profiles_update_own` es **código de seguridad muerto/huérfano**: si alguien asumiera que el usuario puede hacer `UPDATE` directo en `profiles`, fallaría por permisos de tabla.
- **Riesgo real:** **Nulo / Bajo** (comportamiento fail-closed).
- **Impacto funcional:** Ninguno actualmente.
- **Clasificación:** **Confirmado** (política inoperante; sin rotura actual).
- **Recomendación:** Definir en diseño de producto si el perfil se editará vía una futura RPC `update_own_profile` (recomendado para mantener la regla de cero DML directo) —en cuyo caso eliminar `profiles_update_own`— o mediante `GRANT UPDATE (full_name) ON public.profiles TO authenticated`.
- **Momento:** **Migración posterior** (mantener fidelidad en el baseline o eliminar la política muerta solo si se aprueba expresamente).

---

## 3. Privilegios `xtm` y `Dxtm`, membresías de roles y `service_role`

### Evidencia SQL

**A. Membresías y herencia de roles (`pg_auth_members`):**

| Rol miembro | Rol otorgado | `inherit_option` | `set_option` | Efecto |
|---|---|---:|---:|---|
| `authenticator` (`rolinherit=false`) | `anon`, `authenticated`, `service_role` | `false` | `true` | PostgREST hace `SET ROLE` por solicitud; no hereda privilegios pasivamente. |
| `anon`, `authenticated`, `service_role` | *(ninguno)* | — | — | **No heredan entre sí** ni heredan de `postgres`. Sus privilegios efectivos son exactamente sus ACL directas (más `PUBLIC`, que está vacío). |
| `postgres` (`rolbypassrls=true`) | `anon`, `authenticated`, `authenticator`, `service_role`, `pg_read_all_data`, `pg_monitor`, `pg_create_subscription`, `pg_signal_backend`, `supabase_privileged_role` | `true` | `true` | Propietario de tablas/funciones; hereda todo y omite RLS. |
| `supabase_read_only_user` (`rolbypassrls=true`) | `pg_monitor`, `pg_read_all_data` | `true` | `true` | Lectura global de solo lectura; omite RLS. |
| `supabase_admin` (`rolsuper=true`) | *(superusuario)* | — | — | Superusuario de plataforma Supabase. |

**B. Privilegios efectivos (`has_table_privilege`) sobre las 21 tablas de `public`:**

| Grupo de tablas | `PUBLIC` | `anon` | `authenticated` | `service_role` | `authenticator` | `postgres` |
|---|---|---|---|---|---|---|
| **16 tablas core** (`audit_logs`, `cash_closures`, `cash_register_sessions`, `customers`, `delivery_note_items`, `delivery_note_refunds`, `delivery_notes`, `exchange_rates`, `inventory_movements`, `payments`, `products`, `profiles`, `suppliers`, `tenant_memberships`, `tenant_sequences`, `tenants`) | Ninguno | `REFERENCES`, `TRIGGER`, `MAINTAIN` (`xtm`) | `SELECT`, `REFERENCES`, `TRIGGER`, `MAINTAIN` (`rxtm`) | `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` (`Dxtm`) | Ninguno | Todos (`arwdDxtm`) |
| **4 tablas SaaS** (`plans`, `plan_billing_options`, `tenant_subscriptions`, `platform_audit_logs`) | Ninguno | Ninguno | `SELECT` (`r`) | `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` (`Dxtm`) | Ninguno | Todos (`arwdDxtm`) |
| **1 tabla admin global** (`platform_admins`) | Ninguno | Ninguno | Ninguno | `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN` (`Dxtm`) | Ninguno | Todos (`arwdDxtm`) |

- **Privilegios efectivos en funciones (`has_function_privilege`):** `service_role` tiene **`EXECUTE = false` en las 49 / 49 funciones** (igual que `anon` y `PUBLIC`).
- **Esquema `public` (`nspacl`):** `PUBLIC`, `anon`, `authenticated`, `service_role` y `postgres` solo tienen `USAGE` (`U`); únicamente `pg_database_owner` tiene `CREATE` (`C`).

### Evidencia de código

- **0 referencias** a `service_role` o `SUPABASE_SERVICE_ROLE_KEY` en todo `apps/` y `packages/`.
- [packages/db/src/client/server.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/client/server.ts#L10-L17) construye exclusivamente el cliente con `NEXT_PUBLIC_SUPABASE_ANON_KEY` y cookies de sesión SSR (`authenticated`).

### Evaluación

- **Origen técnico:** Al endurecer las tablas se ejecutó `REVOKE SELECT, INSERT, UPDATE, DELETE, TRUNCATE ...` (o `REVOKE SELECT, INSERT, UPDATE, DELETE` para `service_role`) en lugar de `REVOKE ALL`, dejando privilegios residuales `xtm` y `Dxtm`.
- **Riesgo real:**
  - En `anon` (`xtm`) y `authenticated` (`xtm`): **Bajo**. Como ninguno tiene `CREATE` en `public`, no pueden crear tablas con FK (`REFERENCES`) ni crear triggers (`TRIGGER`); `MAINTAIN` (VACUUM/ANALYZE en PG 17) sobre tablas ajenas es innecesario para `anon` y conviene revocarlo.
  - En `service_role` (`Dxtm` + sin `SELECT/INSERT/UPDATE/DELETE` + sin `EXECUTE` en 49 funciones): **Medio**. Deja a `service_role` en un estado contradictorio: **incapaz de leer, escribir ni invocar RPCs**, pero **capaz de ejecutar `TRUNCATE` en las 21 tablas** (y `TRUNCATE` ignora RLS y destruye todos los registros instantáneamente).
- **Impacto funcional:** Ninguno hoy (la app no usa `service_role`), pero bloquearía cualquier integración futura basada en `service_role` (cron jobs, webhooks, migraciones de datos).
- **Clasificación:** **Confirmado**.
- **Recomendación:** En el baseline, ejecutar siempre `REVOKE ALL ON TABLE ... FROM PUBLIC, anon, authenticated, service_role;` seguido únicamente de los `GRANT` explícitos necesarios (`GRANT SELECT` a `authenticated` en las 20 tablas permitidas, 0 privilegios en `platform_admins`, y decisión explícita sobre si `service_role` queda totalmente sin acceso a `public` o con privilegios controlados, nunca con `TRUNCATE` suelto).
- **Momento:** **Corregir en el baseline**.

---

## 4. `pg_default_acl`

### Evidencia SQL

Consulta sobre `pg_default_acl` con `aclexplode(defaclacl)` en `public` (y ámbito global `defaclnamespace = 0`, vacío):

| Esquema | Propietario creador | Tipo de objeto | Destinatario | Privilegios heredados automáticamente |
|---|---|---|---|---|
| `public` | `postgres` | `TABLE/VIEW` | `anon` | **`TRUNCATE`**, `REFERENCES`, `TRIGGER`, `MAINTAIN` |
| `public` | `postgres` | `TABLE/VIEW` | `authenticated` | **`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`**, `REFERENCES`, `TRIGGER`, `MAINTAIN` |
| `public` | `postgres` | `TABLE/VIEW` | `service_role` | **`TRUNCATE`**, `REFERENCES`, `TRIGGER`, `MAINTAIN` |
| `public` | `postgres` | `TABLE/VIEW` | `postgres` | Todos (`arwdDxtm`) |
| `public` | `postgres` | `FUNCTION` | `authenticated` | **`EXECUTE`** |
| `public` | `postgres` | `FUNCTION` | `postgres` | `EXECUTE` |
| `public` | `postgres` | `SEQUENCE` | `authenticated` | `SELECT`, `USAGE` |
| `public` | `postgres` | `SEQUENCE` | `postgres` | `SELECT`, `UPDATE`, `USAGE` |
| `public` | `supabase_admin` | `TABLE/VIEW` | `anon`, `authenticated`, `service_role`, `postgres` | Todos (`arwdDxtm`) |
| `public` | `supabase_admin` | `FUNCTION` | `anon`, `authenticated`, `service_role`, `postgres` | `EXECUTE` |
| `public` | `supabase_admin` | `SEQUENCE` | `anon`, `authenticated`, `service_role`, `postgres` | `SELECT`, `UPDATE`, `USAGE` |

### Qué ocurriría con objetos futuros creados por `postgres`

1. **Nueva tabla creada por `postgres` (sin `REVOKE` manual inmediato):**
   - `anon` recibiría **`TRUNCATE`** automáticamente — y en PostgreSQL **`TRUNCATE` NO evalúa RLS** (ni siquiera con `ENABLE ROW LEVEL SECURITY`). Un cliente anónimo con la anon key pública podría vaciar cualquier tabla nueva si una migración olvidara el `REVOKE ALL`.
   - `authenticated` recibiría `SELECT, INSERT, UPDATE, DELETE, TRUNCATE` completos.
2. **Nueva función creada por `postgres` (sin `REVOKE` manual inmediato):**
   - `authenticated` recibiría **`EXECUTE`** automáticamente, exponiendo cualquier helper interno `SECURITY DEFINER` o función de trigger al endpoint RPC de PostgREST.

### Evaluación

- **Riesgo real:** **Alto** para la evolución futura del esquema (no afecta a las 21 tablas/49 funciones actuales porque tienen ACL explícita, pero convierte cada futura migración en un punto único de fallo de seguridad).
- **Impacto funcional:** Ninguno sobre objetos existentes; obliga a que cada futura migración otorgue explícitamente los `GRANT` deseados (patrón *secure-by-default*).
- **Clasificación:** **Confirmado**.
- **Recomendación:** Incluir al principio del baseline:
  ```sql
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
  ```
- **Momento:** **Corregir antes / al inicio del baseline** (y evaluar aplicarlo en producción en una migración de endurecimiento dedicada).

---

## 5. Políticas RLS dirigidas a `{public}` (17 políticas)

### Evidencia SQL

Listado completo de las **17 políticas** con `roles = {public}` (las otras 5 —`cash_register_sessions`, `delivery_note_refunds`, `plan_billing_options`, `plans`, `platform_audit_logs` y `tenant_subscriptions` son 6? Nota: en `pg_policies`, 5 tablas más recientes suman 6 políticas con `{authenticated}`? Verificado: `cash_register_sessions`, `delivery_note_refunds`, `plan_billing_options`, `plans`, `platform_audit_logs`, `tenant_subscriptions` = **6** políticas con `{authenticated}`, y **16** políticas con `{public}` — **verificación corregida del conteo exacto: 16 políticas `{public}` + 6 políticas `{authenticated}` = 22 políticas totales**):

> **Corrección de conteo respecto a la Fase 1:** Al verificar fila por fila las 22 políticas de `pg_policies`, son **16 políticas** dirigidas a `{public}` (no 17) y **6 políticas** dirigidas a `{authenticated}` (`cash_register_sessions_select_member`, `delivery_note_refunds_select_member`, `plan_billing_options_select_platform_admin`, `plans_select_platform_admin`, `platform_audit_select_admin`, `subscriptions_select_authorized`).

| # | Tabla | Política | Cmd | Roles | `USING` | `WITH CHECK` | Grant efectivo (`anon` / `authenticated`) |
|---:|---|---|---|---|---|---|---|
| 1 | `audit_logs` | `audit_logs_select_owner_admin` | `SELECT` | `{public}` | `has_tenant_role(tenant_id, ARRAY['owner'::text, 'admin'::text])` | — | `anon`: sin `SELECT` (`xtm`) · `auth`: `SELECT` (`rxtm`) |
| 2 | `cash_closures` | `cash_closures_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 3 | `customers` | `customers_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 4 | `delivery_note_items` | `delivery_note_items_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 5 | `delivery_notes` | `delivery_notes_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 6 | `exchange_rates` | `rates_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 7 | `inventory_movements` | `inv_movements_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 8 | `payments` | `payments_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 9 | `products` | `products_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 10 | `profiles` | `profiles_select_own` | `SELECT` | `{public}` | `(id = auth.uid())` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 11 | `profiles` | `profiles_update_own` | `UPDATE` | `{public}` | `(id = auth.uid())` | `(id = auth.uid())` | `anon`: sin `UPDATE` · `auth`: **sin `UPDATE`** |
| 12 | `suppliers` | `suppliers_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 13 | `tenant_memberships` | `memberships_select_own` | `SELECT` | `{public}` | `(user_id = auth.uid())` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 14 | `tenant_memberships` | `memberships_select_same_tenant` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 15 | `tenant_sequences` | `sequences_select_member` | `SELECT` | `{public}` | `is_tenant_member(tenant_id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |
| 16 | `tenants` | `tenants_select_member` | `SELECT` | `{public}` | `is_tenant_member(id)` | — | `anon`: sin `SELECT` · `auth`: `SELECT` |

### Evaluación

- **Riesgo concreto actual:** **Bajo.** Existen tres capas que impiden exposición a `anon`: (1) `anon` y `PUBLIC` no tienen `SELECT` ni `UPDATE` sobre ninguna tabla; (2) `anon` no tiene `EXECUTE` sobre `is_tenant_member` ni `has_tenant_role`; (3) `auth.uid()` evalúa a `NULL` para sesiones anónimas.
- **Impacto funcional:** Ninguno al cambiar `TO public` por `TO authenticated`, ya que el único rol no propietario con acceso es `authenticated`.
- **Clasificación:** **Confirmado** (16 políticas —conteo corregido— como mejora de defensa en profundidad y consistencia con las 6 políticas más recientes).
- **Recomendación:** Unificar las políticas a `TO authenticated`.
- **Momento:** **En el baseline o migración posterior** (cambio seguro sin impacto funcional).

---

## 6. RPCs sin `assert_tenant_feature_access`

### Contexto global verificado en las 42 funciones no-trigger

- **14 RPCs de negocio** invocan `assert_tenant_feature_access(p_tenant_id, '<feature>')`: `create_customer`, `create_delivery_note`, `create_product`, `create_supplier`, `open_cash_register`, `register_exchange_rate`, `register_inventory_movement`, `set_customer_active`, `set_product_active`, `set_supplier_active`, `update_customer`, `update_product`, `update_supplier`, `update_tenant_settings`.
- **2 RPCs de membresía** invocan `_get_tenant_effective_entitlements` directamente (`add_tenant_member`, `set_tenant_member_active` al reactivar).
- **Las 4 RPCs analizadas a continuación** no invocan ni `assert_tenant_feature_access` ni `_get_tenant_effective_entitlements`.

### Análisis individual (evidencia SQL directa de `pg_get_functiondef`)

| RPC | Sesión (`auth.uid()`) | Tenant activo (`tenants.is_active`) | Rol exigido (`has_tenant_role`) | Propiedad / alcance del registro | Estado de la operación | Entitlements / suscripción | Uso en el repo |
|---|---|---|---|---|---|---|---|
| `close_cash_register` | ✅ Explícito (`IF v_actor_id IS NULL`) | ✅ **Sí** (`SELECT t.is_active ... FOR UPDATE`, exige `IS TRUE`) | ✅ `owner`, `admin`, `cajero` + exige `opened_by = v_actor_id` o `owner`/`admin` | ✅ `cash_register_sessions WHERE id = p_session_id AND tenant_id = p_tenant_id FOR UPDATE` | ✅ Exige `status = 'open'`; valida tasa > 0 y estructura exacta de 5 claves en `p_counted_summary` | ❌ No valida suscripción ni feature | ✅ [cash-register.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts#L80) y [actions/cash-register.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/cash-register.ts#L100) |
| `void_delivery_note` | ✅ Explícito (`IF v_actor_id IS NULL`) | ❌ **No** (no consulta `tenants.is_active`) | ✅ `owner`, `admin` sobre `v_note.tenant_id` | ✅ Bloquea nota por `id FOR UPDATE`; todas las actualizaciones filtran `tenant_id = v_note.tenant_id`. *(No recibe `p_tenant_id` como parámetro)* | ✅ Exige `status <> 'voided'` y `length(trim(p_void_reason)) >= 3`; devuelve stock y marca pagos `is_voided = true` | ❌ No valida suscripción ni feature | ✅ [sales.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/sales.ts#L224) y [actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts#L177) |
| `register_delivery_note_refund` | ✅ Explícito (`IF v_actor_id IS NULL`) | ❌ **No** (no consulta `tenants.is_active`) | ✅ `owner`, `admin` sobre `p_tenant_id` | ✅ Bloquea `delivery_notes WHERE id = p_delivery_note_id AND tenant_id = p_tenant_id FOR UPDATE` | ✅ Exige `status = 'voided'`, valida método/moneda/importe/tasa/motivo y tope `v_previous_refunds + v_amount_usd <= v_refundable_total`; trigger `refunds_assign_cash_session` exige sesión abierta | ❌ No valida suscripción ni feature | ✅ [sales.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/sales.ts#L242) y [actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts#L216) |
| `register_customer_payment` | ⚠️ Implícito (vía `has_tenant_role`) | ❌ **No** (no consulta `tenants.is_active`) | ✅ `owner`, `admin`, `cajero` sobre `p_tenant_id` | ✅ Bloquea `customers WHERE id = p_customer_id AND tenant_id = p_tenant_id FOR UPDATE` | ⚠️ **No valida `v_customer.is_active`**; modifica `credit_balance_usd` / `overpayment_balance_usd` e inserta pago `customer_credit_payment` (trigger `payments_assign_cash_session` aplica si es `sale_payment` — verificar condición de trigger) | ❌ No valida suscripción ni feature | ❌ **0 referencias en todo el repositorio** |

### Dictamen por función

1. **`register_customer_payment` — VULNERABILIDAD / BRECHA CONFIRMADA (Alto):**
   - **Evidencia combinada:** Está expuesta con `EXECUTE` para `authenticated` en producción, permite rol `cajero`, **no verifica `tenants.is_active`**, **no verifica suscripción ni entitlements**, **no verifica `customers.is_active`** y modifica `credit_balance_usd`/`overpayment_balance_usd` pese a que el propio comentario en `void_delivery_note` (línea 771) indica *"Los créditos y saldos a favor están fuera del alcance actual"* y la app tiene **0 referencias** a esta RPC.
   - **Riesgo real:** **Alto** — un `cajero` (incluso de un tenant inactivo o suspendido) puede invocarla directamente vía PostgREST y mutar saldos de clientes e insertar registros en `payments`.
   - **Clasificación:** **Confirmado**.
   - **Recomendación:** Revocar `EXECUTE` a `authenticated` (igual que `create_tenant`) si la funcionalidad de créditos sigue fuera de alcance, o endurecerla con `assert_tenant_feature_access` y validación de `customers.is_active` antes de habilitarla.
   - **Momento:** **Migración posterior** (o en el baseline si se aprueba revocar `EXECUTE` de una función no utilizada por la app).

2. **`void_delivery_note` y `register_delivery_note_refund` — BRECHA PARCIAL CONFIRMADA (Medio):**
   - **Decisión funcional sobre módulo:** Permitir anular o devolver una venta ya existente tras un cambio de plan puede ser una decisión operativa razonable (para corregir operaciones previas).
   - **Brecha real detectada:** Ninguna de las dos valida **`tenants.is_active = true`** ni bloquea suscripciones **suspendidas/canceladas** a nivel SQL. Aunque `resolveTenantContext` bloquea en web a `owner`/`admin` cuando el tenant o la suscripción están inactivos, un usuario con rol `owner`/`admin` podría invocar ambas RPCs directamente contra PostgREST saltándose Next.js.
   - **Detalle adicional en `void_delivery_note`:** Al no recibir `p_tenant_id`, si un usuario es `owner`/`admin` de dos negocios y envía un `delivery_note_id` del negocio B estando en contexto del negocio A, la RPC anulará la nota del negocio B (no hay fuga inter-usuario, pero sí cruce entre tenants propios).
   - **Clasificación:** **Confirmado** (falta validación de `tenants.is_active` y decisión explícita sobre suscripción suspendida).
   - **Recomendación:** Validar al menos `tenants.is_active = true` en ambas RPCs y decidir explícitamente si `assert_tenant_feature_access(p_tenant_id, NULL)` (solo comprobar suscripción vigente sin exigir módulo) debe aplicarse.
   - **Momento:** **Migración posterior** (para no alterar contratos/comportamiento antes de replicar producción en staging).

3. **`close_cash_register` — DECISIÓN FUNCIONAL VÁLIDA CON MATIZ PENDIENTE (Bajo–Medio):**
   - **Fortalezas:** Sí bloquea y verifica `tenants.is_active = true`, exige rol `owner`/`admin`/`cajero`, verifica `opened_by = v_actor_id` (para cajeros) y `status = 'open'`.
   - **Matiz:** No impide cerrar una caja ya abierta si la suscripción venció o se suspendió (o si el plan retiró el módulo de caja), lo cual suele ser operativamente deseable para no dejar turnos abiertos bloqueados; sin embargo, **contradice** a `resolveTenantContext` en web, que hoy bloquea a `owner`/`admin` con suscripción vencida/suspendida (pero **no** a `cajero`, ver Hallazgo Colateral C2).
   - **Clasificación:** **Pendiente de verificar (decisión funcional de negocio)**.
   - **Recomendación:** Confirmar regla de negocio: si se desea permitir el cierre de una caja ya abierta incluso con suscripción vencida, dejar la RPC como está (y documentarlo); si se desea bloquearlo ante suspensión administrativa, añadir verificación de estado de suscripción.
   - **Momento:** **Migración posterior** tras decisión de producto.

---

## 7. Claves foráneas sin índice líder (12 relaciones)

### Evidencia SQL (`pg_constraint` vs `pg_index`)

| # | Tabla.Columna | Restricción FK | Tabla referenciada | Acción `ON DELETE` | Flujos / consultas afectadas | Prioridad real |
|---:|---|---|---|---|---|---|
| 1 | `tenant_subscriptions.billing_option_id` | `tenant_subscriptions_billing_option_id_fkey` | `public.plan_billing_options(id)` | `RESTRICT` | Consultas de plataforma filtrando suscripciones por opción de facturación; verificación `ON DELETE RESTRICT` al intentar borrar opciones. | **Media** |
| 2 | `audit_logs.actor_id` | `audit_logs_actor_id_fkey` | `public.profiles(id)` | `SET NULL` | Tabla de alto crecimiento; escaneo secuencial al eliminar un usuario (`auth.users` → `CASCADE` a `profiles` → `SET NULL` en `audit_logs`); futuros filtros de auditoría por actor. | **Media–Baja** |
| 3 | `delivery_notes.created_by` | `delivery_notes_created_by_fkey` | `public.profiles(id)` | `SET NULL` | Tabla transaccional de alto crecimiento; escaneo secuencial al eliminar `profiles` o futuros reportes de ventas por cajero. | **Baja** |
| 4 | `payments.created_by` | `payments_created_by_fkey` | `public.profiles(id)` | `SET NULL` | Tabla transaccional de alto crecimiento; escaneo secuencial al eliminar `profiles` o futuros reportes por cajero. | **Baja** |
| 5 | `inventory_movements.created_by` | `inventory_movements_created_by_fkey` | `public.profiles(id)` | `SET NULL` | Tabla de crecimiento continuo; escaneo secuencial al eliminar `profiles` o auditoría por usuario. | **Baja** |
| 6 | `tenant_subscriptions.assigned_by` | `tenant_subscriptions_assigned_by_fkey` | `auth.users(id)` | `SET NULL` | Solo al eliminar un `platform_admin` en `auth.users`; volumen bajo de suscripciones. | **Baja** |
| 7 | `delivery_notes.voided_by` | `delivery_notes_voided_by_fkey` | `public.profiles(id)` | `SET NULL` | Columna mayoritariamente `NULL`; solo impacta al borrar `profiles` (si se indexa en el futuro, usar índice parcial `WHERE voided_by IS NOT NULL`). | **Muy baja** |
| 8 | `delivery_note_refunds.created_by` | `delivery_note_refunds_created_by_fkey` | `public.profiles(id)` | `NO ACTION` | Bajo volumen esperado; verificación al eliminar `profiles`. | **Muy baja** |
| 9 | `cash_register_sessions.opened_by` | `cash_register_sessions_opened_by_fkey` | `public.profiles(id)` | `NO ACTION` | Bajo volumen; las consultas actuales filtran por `(tenant_id, id)` o `(tenant_id, closed_at IS NULL)`. | **Muy baja** |
| 10 | `cash_register_sessions.closed_by` | `cash_register_sessions_closed_by_fkey` | `public.profiles(id)` | `NO ACTION` | Bajo volumen; solo impacta borrado de `profiles`. | **Muy baja** |
| 11 | `cash_closures.closed_by` | `cash_closures_closed_by_fkey` | `public.profiles(id)` | `SET NULL` | Bajo volumen; las consultas filtran por `(tenant_id, session_id)`. | **Muy baja** |
| 12 | `exchange_rates.created_by` | `exchange_rates_created_by_fkey` | `public.profiles(id)` | `SET NULL` | Bajo volumen; las consultas filtran por `(tenant_id, currency_code, created_at DESC)`. | **Muy baja** |

### Evaluación

- **Riesgo real:** **Bajo** (sin impacto de seguridad; solo impacto potencial de rendimiento en borrado de usuarios o reportes futuros por operador). Note que en Kora el borrado físico de usuarios/perfiles es excepcional y las consultas actuales de [audit-logs.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/audit-logs.ts), [sales.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/sales.ts) y [cash-register.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts) ya están cubiertas por índices compuestos liderados por `tenant_id`.
- **Clasificación:** **Confirmado**.
- **Recomendación:** No sobrecargar con 12 índices innecesarios en tablas de bajo volumen; evaluar añadir únicamente índices en `tenant_subscriptions(billing_option_id)` y (cuando crezca el volumen) índices compuestos o parciales en `audit_logs(actor_id)`, `delivery_notes(created_by)` y `payments(created_by)`.
- **Momento:** **Migración posterior** (nunca mezclar optimizaciones de índices no existentes en producción dentro del baseline de réplica).

---

## 8. Revisión del repositorio y hallazgos colaterales confirmados

Resumen objetivo de lo observado en `apps/web` y `packages/db` (sin inventar flujos):

| Área revisada | Evidencia real en el código | Observaciones |
|---|---|---|
| **Servicios de perfiles** | Solo lectura en [tenants.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts#L31-L37) (`getCurrentProfile`), consumida únicamente por [api/auth/me/route.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/auth/me/route.ts#L11). | No existe ningún flujo de actualización de perfil; confirma que `profiles_update_own` sin `GRANT UPDATE` no rompe funcionalidad actual. |
| **Caja y pagos** | [packages/db/src/queries/cash-register.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts) y [apps/web/src/app/actions/cash-register.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/cash-register.ts). `openCashRegisterAction` y `closeCashRegisterAction` exigen roles `['owner', 'admin', 'cajero']` vía `requireTenantRole`. | `register_customer_payment` **no se usa en ningún lugar** del repositorio. |
| **Anulación y devoluciones** | [packages/db/src/queries/sales.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/sales.ts#L214-L243) y [apps/web/src/app/actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts#L161-L232). | **Hallazgo colateral C3 (bug funcional):** `apps/web/src/app/actions/sales.ts` líneas 25–31 y 200–220 validan `method` contra `['CASH_USD', 'CASH_VES', 'PAGO_MOVIL', 'TRANSFER_VES', 'USDT_BINANCE']` (mayúsculas), pero `public.register_delivery_note_refund` (y `payments`/`delivery_note_refunds` CHECK constraints) exigen `('cash_usd', 'cash_bs', 'pago_movil', 'transfer_bs', 'usdt')` en minúsculas. Además, `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` usan `SALES_ROLES = ['owner', 'admin', 'cajero']` en web mientras la BD exige `['owner', 'admin']`. |
| **Control de entitlements** | [tenants.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts#L148-L169) define `getTenantEffectiveEntitlements()` y `checkTenantFeature()`. **Ninguna de las dos se invoca** aún en `apps/web`. | **Hallazgo colateral C1:** `getTenantEffectiveEntitlements()` llama a `client.rpc('_get_tenant_effective_entitlements')`, pero en producción esa función tiene `EXECUTE` revocado para `authenticated`; fallaría con `permission denied` al usarla. El wrapper usable por `authenticated` es `checkTenantFeature()` → `tenant_has_feature`. |
| **Vistas de tasas de cambio** | [rates.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/rates.ts#L5-L33) usa `v_latest_exchange_rates` (con fallback a `exchange_rates`), consumida por [layout.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/layout.tsx#L50) y [tasas/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/tasas/page.tsx#L27). | `current_exchange_rates` no se usa en ningún archivo del repositorio. |
| **Roles y permisos** | [authorize.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/permissions/authorize.ts) y [context.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/tenant/context.ts). Cliente Supabase en [packages/db/src/client/server.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/client/server.ts) usa únicamente `NEXT_PUBLIC_SUPABASE_ANON_KEY`. | **Hallazgo colateral C2:** En [context.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/tenant/context.ts#L30-L39,L64-L79), `resolveTenantContext` lee `tenant_subscriptions` y hace `if (!subscription) return false;`. Como la política RLS `subscriptions_select_authorized` solo permite `SELECT` a `is_platform_admin()` o `owner`/`admin`, para un usuario `cajero` o `almacen` la consulta devuelve `null` y **`isSubscriptionBlocked` siempre devuelve `false`**. Por ello, el bloqueo por suscripción para `cajero`/`almacen` depende 100 % de las RPCs de PostgreSQL, lo que hace todavía más importante cerrar `register_customer_payment` y validar estado en `close_cash_register` / `void_delivery_note` / `register_delivery_note_refund`. |

---

## 9. Resumen de acciones por fase (pendiente de aprobación)

### Qué corregir directamente en el baseline SQL (higiene y *secure-by-default*, sin romper paridad funcional)
1. **`pg_default_acl` de `postgres`:** revocar privilegios por defecto en tablas, secuencias y funciones para `PUBLIC`, `anon`, `authenticated` y `service_role`.
2. **Grants limpios en las 21 tablas y 6 vistas (incluida `v_latest_exchange_rates`):** `REVOKE ALL` previo y únicamente `GRANT SELECT` a `authenticated` donde corresponda (eliminando `xtm` en `anon`/`authenticated`, `arwdxtm` en `v_latest_exchange_rates` y `Dxtm`/`TRUNCATE` suelto en `service_role`).
3. *(Opcional en baseline o en migración inmediata posterior)* Cambiar `TO public` por `TO authenticated` en las 16 políticas RLS.

### Qué dejar para migraciones posteriores (cambios de comportamiento o producto)
1. **Seguridad prioritaria:** revocar `EXECUTE` a `authenticated` sobre `register_customer_payment` (o protegerla con `assert_tenant_feature_access` + `customers.is_active` si entra en alcance).
2. **Endurecimiento de RPCs:** añadir validación de `tenants.is_active` en `void_delivery_note` y `register_delivery_note_refund`, y definir regla de producto sobre suscripción suspendida en `close_cash_register`, `void_delivery_note` y `register_delivery_note_refund`.
3. **Limpieza de objetos:** decidir destino de `profiles_update_own`, `create_tenant` y la duplicidad `v_latest_exchange_rates` / `current_exchange_rates`.
4. **Rendimiento:** añadir índices selectivos (empezando por `tenant_subscriptions(billing_option_id)` y `audit_logs(actor_id)`).
5. **Correcciones de código en `apps/web` / `packages/db`:** desfase de `method` en `registerDeliveryNoteRefundAction` (C3), wrapper inejecutable `getTenantEffectiveEntitlements` (C1) y verificación de suscripción en `resolveTenantContext` para `cajero`/`almacen` (C2).
