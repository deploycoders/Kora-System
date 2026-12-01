# Kora POS — Fase 3.8: Revisión de preparación de staging (`00001`–`00009`)

**Fecha:** 2026-11-30  
**Repositorio:** `J:\Mis proyectos\kora`  
**Proyecto staging diagnosticado (solo lectura):** `cnezjenbqwmljvnndjhx` (`https://cnezjenbqwmljvnndjhx.supabase.co`)  
**Proyecto producción (referencia, sin escrituras ni consultas nuevas):** `fbcbdbsmvufgucptdmna`  
**Restricciones cumplidas:** no se ejecutó SQL de escritura, no se aplicaron migraciones, no se ejecutaron `db push`/`db reset`/`db pull`/`migration up`, no se crearon usuarios ni datos de prueba, no se modificó `.env` ni se expusieron secretos, no se ejecutaron operaciones Git de escritura y no se modificó el frontend visual.

---

## 1. Estado de los cambios de la Fase 3.7 (Fase A)

Se ejecutaron únicamente `git status --short` y `git diff` (solo lectura) sobre el árbol de trabajo:

- **Archivos modificados confirmados:** **17 archivos** de backend y pruebas de backend (`+214 / -104` líneas), **0 archivos visuales/páginas del frontend**, **0 migraciones previas alteradas** (`00001`–`00008` intactas):
  - `apps/web/src/lib/tenant/context.ts` y `apps/web/src/lib/permissions/authorize.ts`: opción `TenantContextOptions { allowInactiveSubscription?: boolean }` (por defecto `false`), preservando siempre membresía activa, `tenants.is_active = true` y validación de rol.
  - `apps/web/src/app/actions/sales.ts`, `packages/db/src/queries/sales.ts`, `packages/db/src/types/database.ts`: contrato SQL canónico (`cash_usd/USD`, `cash_bs/BS`, `pago_movil/BS`, `transfer_bs/BS`, `usdt/USDT`), tasa obligatoria en `BS`, `ivaRate` `0..100`, motivos ≥ 3 caracteres, UUIDs, roles `['owner', 'admin']` y `allowInactiveSubscription: true` en anulación y devolución.
  - `apps/web/src/app/actions/cash-register.ts` y `packages/domain/src/cash-closure.ts`: `allowInactiveSubscription: true` exclusivamente en `closeCashRegisterAction`, validación UUID de `session_id` y paridad 1:1 de `USDT` con `USD`.
  - `apps/web/src/app/actions/rates.ts` y `packages/db/src/queries/rates.ts`: roles `['owner', 'admin', 'cajero']` (excluyendo `almacen`), uso de `TENANT_COOKIE_NAME` y validación estricta `bcv_usd | euro | usdt`.
  - `apps/web/src/app/actions/inventory.ts`: `quantity_decimals` en `0..4`, soporte a `qty` negativo no nulo en `'adjustment'` y validación estricta `'true' | 'false'` en `setProductActiveAction`.
  - `apps/web/src/app/actions/members.ts`: `toBackendError` en `resolveManagementContext` y bloqueo de auto-edición de rol.
  - `apps/web/src/app/actions/platform.ts`, `apps/web/src/app/api/platform/billing-options/route.ts`, `apps/web/src/app/api/platform/plans/route.ts`, `apps/web/src/app/api/platform/subscriptions/route.ts`: esquemas Zod alineados a los `CHECK` de PostgreSQL (`billingPeriod`, `currencyCode`, `newStatus`, `plan.code`).
  - `packages/db/src/queries/tenants.ts` y `packages/db/test/services.test.mjs`: eliminación de `getTenantEffectiveEntitlements()` y `TenantEntitlements`, y tests alineados a `'bcv_usd'` y `'cash_usd'`.
- **Resultado de revisión:** todas las correcciones reportadas en [backend-db-closure-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/backend-db-closure-review.md) están efectivamente implementadas, sin regresiones ni cambios incompletos *(precisión menor: el conteo exacto es de 17 archivos modificados incluyendo `apps/web/src/app/api/platform/plans/route.ts`, ya listado en la tabla §9 del informe anterior)*.

---

## 2. Análisis del hallazgo RLS de `platform_admin` (Fase B)

Se revisaron conjuntamente [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql), [00003_cleanup_residual_grants_and_rates_view.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00003_cleanup_residual_grants_and_rates_view.sql), [00004_normalize_rls_policies_to_authenticated.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00004_normalize_rls_policies_to_authenticated.sql) y [packages/db/src/queries/platform.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/platform.ts):

1. **`public.tenants`:** tiene RLS habilitado (`ENABLE ROW LEVEL SECURITY`) y en `00003` concede únicamente `GRANT SELECT TO authenticated` (0 permisos de `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` para `PUBLIC`, `anon`, `authenticated` y `service_role`).
2. **Política existente `tenants_select_member`:** `AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_tenant_member(id))`. Solo permite ver negocios donde el usuario tenga membresía activa en `public.tenant_memberships`.
3. **Función `public.is_platform_admin()` ([00001 L678–L689](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L678-L689)):** `RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'`, consulta exclusivamente `public.platform_admins WHERE user_id = auth.uid()`. Tiene `GRANT EXECUTE TO authenticated` (`PUBLIC`/`anon`/`service_role` revocados) y ya se utiliza en las políticas RLS de `plans`, `plan_billing_options`, `platform_audit_logs` y `tenant_subscriptions`.
4. **`public.platform_admins`:** RLS habilitado sin políticas (deny-all) y 0 grants para roles cliente; solo accesible internamente vía `SECURITY DEFINER`.
5. **Verificación de recursión RLS:** `tenants_select_platform_admin` invoca `public.is_platform_admin()` (`SECURITY DEFINER`), que consulta únicamente `public.platform_admins` (nunca `public.tenants` ni `public.tenant_memberships`) → **0 riesgo de recursión**.
6. **Impacto en consultas del panel global:** `getPlatformTenants()` (`SELECT *, tenant_subscriptions!tenant_subscriptions_tenant_id_fkey (*) FROM public.tenants`) consumida por `/platform`, `/platform/tenants`, `/platform/subscriptions` y `GET /api/platform/tenants` funcionará para `platform_admin` sin requerir membresía en cada negocio.

---

## 3. Contenido y justificación de `00009_allow_platform_admin_select_tenants.sql`

Cumplidos los 7 requisitos de seguridad de la Fase B y sin modificar `00004`, se creó la migración candidata [00009_allow_platform_admin_select_tenants.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00009_allow_platform_admin_select_tenants.sql) (1 967 bytes):

```sql
DROP POLICY IF EXISTS tenants_select_platform_admin ON public.tenants;

CREATE POLICY tenants_select_platform_admin
  ON public.tenants
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());
```

- **Seguridad verificada:** solo `FOR SELECT TO authenticated`; no otorga escritura (`INSERT`/`UPDATE`/`DELETE`); no amplía acceso a usuarios normales (`is_platform_admin()` = `false` fuera de `platform_admins`); mantiene `ENABLE ROW LEVEL SECURITY` y `tenants_select_member` intacta; idempotente sin ocultar errores estructurales; total resultante tras `00001`–`00009` = **22 políticas RLS**, 100 % `TO authenticated`.

---

## 4. Estado real de staging y evidencia de comprobaciones (Fase C — solo lectura)

Todas las consultas se ejecutaron exclusivamente a través del servidor MCP **`supabase-staging`** en modo **solo lectura** (0 escrituras):

| Comprobación | Herramienta MCP (`supabase-staging`) | Evidencia obtenida en vivo | Estado |
|---|---|---|---|
| **Project ref exacto** | `get_project_url` | `https://cnezjenbqwmljvnndjhx.supabase.co` (`cnezjenbqwmljvnndjhx`) | **CONFIRMADO** |
| **Versión PostgreSQL y rol** | `execute_sql` (`SELECT version(), current_database(), current_user, session_user`) | `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` · DB `postgres` · `current_user = postgres` · `session_user = postgres` (paridad exacta con producción `17.12`) | **CONFIRMADO** |
| **Esquemas base** | `execute_sql` (`pg_namespace`) | `["auth", "extensions", "public", "storage", "vault"]` (todos los esquemas requeridos existen; `supabase_migrations` aún no existe) | **CONFIRMADO** |
| **Tablas en `public`** | `list_tables (schemas: ["public"])` + `pg_class` | `[]` (**0** tablas, **0** vistas, **0** secuencias) | **VACÍO** |
| **Funciones, triggers, políticas y tipos en `public`** | `execute_sql` (`pg_proc`, `pg_trigger`, `pg_policies`, `pg_type`) | `public_functions: []`, `public_triggers: []`, `public_policies: []`, `public_types: []` | **VACÍO** |
| **Triggers en `auth.users`** | `execute_sql` (`pg_trigger` en `auth.users`) | `auth_users_triggers: []` (**0** triggers de usuario; sin colisión con `on_auth_user_created`) | **LIMPIO** |
| **Migraciones registradas** | `list_migrations` | `{"migrations": []}` (**0** migraciones previas) | **VACÍO** |
| **5 extensiones requeridas por `00001`** | `list_extensions` + `execute_sql` (`pg_extension`) | `plpgsql` `1.0` (`pg_catalog`), `pgcrypto` `1.3` (`extensions`), `uuid-ossp` `1.1` (`extensions`), `pg_stat_statements` `1.11` (`extensions`), `supabase_vault` `0.3.2` (`vault`) — **5/5 ya preinstaladas en los esquemas exactos de `00001`** | **ADV-03 RESUELTO** |
| **`pg_default_acl` actual en staging** | `execute_sql` (`pg_default_acl`) | `postgres` en `public` otorga hoy `Dxtm` (`TRUNCATE, REFERENCES, TRIGGER, MAINTAIN`) en `r` a `anon`/`authenticated`/`service_role` y carece de revocación global sobre `f` (dejando activo el `PUBLIC=X` incorporado). Confirma que `00002` es indispensable inmediatamente después de `00001`. | **CONFIRMADO** |

---

## 5. Compatibilidad y riesgos del conjunto `00001`–`00009` (Fase D)

Validación estática conjunta ejecutada sobre las 9 migraciones (`validate_migrations_00002_00008.mjs` ampliado a `00009`): **25 / 25 PASS, 0 FAIL**.

| Aspecto | Evaluación conjunta (`00001`–`00009`) |
|---|---|
| **Orden y dependencias** | Estricto y acíclico: `00001` (esquema base) → `00002` (default privileges futuros) → `00003` (limpieza de grants en `public` y Opción B `service_role`) → `00004` (normalización de 15 políticas + drop `profiles_update_own` → 21 políticas) → `00005` (revocación `register_customer_payment`) → `00006` (hardening `void_delivery_note` y `register_delivery_note_refund` con lock graph Opción 1) → `00007` (hardening `tenants.is_active` en membresías y `tenant_has_feature`) → `00008` (2 índices FK selectivos → 75 índices) → `00009` (`tenants_select_platform_admin` → 22 políticas `TO authenticated`). |
| **Compatibilidad PostgreSQL 17.12 y extensiones** | Staging ejecuta exactamente **PostgreSQL 17.12** con las 5 extensiones ya instaladas en los esquemas exactos de `00001` (`pg_catalog`, `extensions`, `vault`), por lo que ADV-03 queda resuelto y `MAINTAIN` (ADV-04) es nativo en 17.12 y se elimina en `00003`. |
| **Grants, revokes y compatibilidad backend (`00003`)** | **0 escrituras directas** en todo el backend; todas las mutaciones usan RPCs ejecutables por `authenticated`; todas las lecturas usan las 20 tablas y 6 vistas con `GRANT SELECT TO authenticated`; `platform_admins` en deny-all; `service_role` y `anon` con 0 privilegios en `public`; sin tocar `auth` ni `storage`. |
| **Seguridad `SECURITY DEFINER`** | 48/48 funciones `SECURITY DEFINER` fijan `SET search_path TO 'pg_catalog', 'public'`, 100 % cualificadas, sin otorgar permisos a funciones privadas (`_get_tenant_effective_entitlements`, `assert_tenant_feature_access`, triggers, etc.). |
| **Riesgos conocidos que exigen verificación runtime al aplicar en staging** | Las validaciones estáticas **no sustituyen** la ejecución en PostgreSQL 17: tras aplicar `00001`–`00009` deberá verificarse en vivo: (1) creación efectiva de `auth.users.on_auth_user_created` (`tgenabled = 'O'`), (2) paridad de catálogos post-`00001`, (3) prueba transaccional `ROLLBACK` de `00002`, (4) matriz `has_table_privilege`/`has_function_privilege`/`pg_policies` (22 políticas `TO authenticated`), (5) pruebas funcionales de `00006`–`00007` y `00009`, y (6) `get_advisors` (`security` y `performance`). Persiste en backlog independiente el ordenamiento multi-producto en `create_delivery_note`. |

---

## 6. Bloqueos encontrados

**Ninguno (`0` bloqueos).**

- El único bloqueo técnico de base de datos detectado en Fase 3.7 (RLS de `public.tenants` para `platform_admin`) queda resuelto con [00009_allow_platform_admin_select_tenants.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00009_allow_platform_admin_select_tenants.sql).
- El servidor MCP `supabase-staging` está conectado al proyecto correcto (`cnezjenbqwmljvnndjhx`), PostgreSQL es `17.12`, el esquema `public` está 100 % vacío y las 5 extensiones requeridas están preinstaladas.

---

## 7. Recomendación final y veredicto

### Veredicto: **`READY FOR STAGING`**

Staging (`cnezjenbqwmljvnndjhx`) y el conjunto de migraciones `00001`–`00009` están **preparados para solicitar autorización explícita** para su primera aplicación controlada, manteniendo staging aislado de tráfico y datos operativos hasta completar y verificar las nueve migraciones (`00001`–`00009`) junto con la batería de verificación post-migración en PostgreSQL 17.12.
