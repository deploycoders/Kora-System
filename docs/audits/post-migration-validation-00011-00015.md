# Kora POS — Fase 3.21: Validación Post-Migración `00011`–`00015` en Staging

**Fecha:** `2026-12-01`  
**Proyecto validado (exclusivamente solo lectura):** `kora-pos-staging` (`cnezjenbqwmljvnndjhx` · `https://cnezjenbqwmljvnndjhx.supabase.co`)  
**Producción (`fbcbdbsmvufgucptdmna`):** `0` accesos, `0` consultas, `0` modificaciones  
**Restricciones cumplidas:** **0 escrituras SQL**, **0 usuarios/invitaciones/tenants/registros creados**, **0 cambios en código o migraciones**, **0 operaciones Git**.

---

## 1. Confirmación de identidad y registro de migraciones

- **`supabase-staging/get_project_url`:** `https://cnezjenbqwmljvnndjhx.supabase.co` (**PASS**).
- **`supabase-staging/list_migrations`:** exactamente **`15` migraciones registradas** en orden consecutivo (`00001`–`00015`), incluyendo las cinco nuevas:
  - `00011` — `add_product_categories`
  - `00012` — `add_commercial_reports_rpc`
  - `00013` — `add_platform_set_tenant_active`
  - `00014` — `add_tenant_invitations`
  - `00015` — `add_update_my_profile_rpc`
- **Verificación global de privilegios en `public` (sobre las `15` migraciones):**
  - `PUBLIC`: **`0` privilegios** en tablas, vistas o funciones.
  - `service_role`: **`0` privilegios** en tablas, vistas o funciones.
  - `anon`: **`0` privilegios** en tablas o vistas y **exactamente `1` función autorizada**: `EXECUTE` sobre `public.inspect_tenant_invitation(text, uuid, text)` (intencional, sin acceso ejecutable a `auth.users`).

---

## 2. Resumen de estado por migración (diferenciando estructura, integración y ejecución real)

> **Criterio de rigor:** ninguna funcionalidad se declara operativa E2E únicamente porque su tabla o RPC exista en el catálogo. Cada bloque se evalúa separadamente en **(A) Instalación estructural en staging**, **(B) Integración de código y contratos** y **(C) Funcionamiento real E2E en staging**.

| Migración / Módulo | (A) Instalación estructural (Staging real) | (B) Integración de código y rutas | (C) Funcionamiento real E2E (Staging) | Estado consolidado de Fase 3.21 | Hallazgos |
|---|---|---|---|---|---|
| **`00011` — GAP-01 (Categorías)** | **`PASS`** | **`PASS`** *(con hallazgo `LOW`)* | **`BLOCKED / PENDING`** *(sin datos de prueba en esta fase solo lectura)* | **`PASS` (Estructura + Integración) · E2E Pendiente** | `POST-03` (`LOW`) |
| **`00012` — GAP-02 (Reportes)** | **`PASS`** | **`PASS`** *(con hallazgo `LOW`)* | **`BLOCKED / PENDING`** *(sin ventas/datos reales en esta fase)* | **`PASS` (Estructura + Integración) · E2E Pendiente** | `POST-02` (`LOW`) |
| **`00013` — GAP-07 (Estado de negocios)** | **`PASS`** | **`PASS`** *(con hallazgo `LOW`)* | **`BLOCKED / PENDING`** *(sin mutación viva en esta fase)* | **`PASS` (Estructura + Integración) · E2E Pendiente** | `POST-01` (`LOW`) |
| **`00014` — GAP-04 (Activación sin correo)** | **`PASS`** | **`PASS`** | **`BLOCKED / PENDING`** *(sin ejecución viva GoTrue + PostgreSQL)* | **`PASS` (Estructura + Integración) · E2E Pendiente** | `POST-04` (`INFO`/`WARN` Advisors) |
| **`00015` — GAP-10 (Perfil)** | **`PASS`** | **`PASS`** | **`BLOCKED / PENDING`** *(sin actualización viva de perfil/contraseña)* | **`PASS` (Estructura + Integración) · E2E Pendiente** | Ninguno |

**Hallazgos `BLOCKER`, `CRITICAL`, `HIGH` o `MEDIUM`:** **`0`** (no se requirió detención por defecto grave).

---

## 3. Detalle comprobado por módulo

### 3.1 `00011` — GAP-01: Categorías de productos
- **Instalación estructural verificada en `cnezjenbqwmljvnndjhx` (`PASS`):**
  - Tabla `public.product_categories` (`id`, `tenant_id`, `name`, `description`, `created_at`, `updated_at`), `rls_enabled = true`.
  - Columna `public.products.category_id` (`uuid`, nullable).
  - Constraints: `product_categories_pkey`, `product_categories_tenant_id_id_key` (`UNIQUE (tenant_id, id)`), `product_categories_tenant_id_fkey` (`ON DELETE CASCADE`), `product_categories_name_check` (`btrim(name) <> '' AND char_length <= 80`), y `fk_products_tenant_category` en `public.products` (`FOREIGN KEY (tenant_id, category_id) REFERENCES product_categories(tenant_id, id) ON DELETE RESTRICT`).
  - Índices: `idx_product_categories_tenant_name`, `idx_product_categories_tenant_name_ci` (`UNIQUE (tenant_id, lower(btrim(name)))`) e `idx_products_tenant_category_fk` (`(tenant_id, category_id) WHERE category_id IS NOT NULL`).
  - Política RLS: `product_categories_select_member` (`PERMISSIVE FOR SELECT TO authenticated`, `USING (is_tenant_member(tenant_id))`).
  - Privilegios de tabla: `authenticated` posee exclusivamente `SELECT` (`INSERT/UPDATE/DELETE = false`); `PUBLIC`, `anon`, `service_role` = `false` en todo.
  - Funciones (`SECURITY DEFINER`, `search_path = pg_catalog, public`, `EXECUTE` exclusivo para `authenticated`, **sin sobrecargas huérfanas**):
    - `create_product_category(p_tenant_id uuid, p_name text, p_description text DEFAULT NULL)` → `uuid`
    - `update_product_category(p_tenant_id uuid, p_category_id uuid, p_name text, p_description text DEFAULT NULL)` → `uuid`
    - `delete_product_category(p_tenant_id uuid, p_category_id uuid)` → `void`
    - `create_product(..., p_category_id uuid DEFAULT NULL)` → `uuid` (**exactamente 1 sobrecarga**)
    - `update_product(..., p_category_id uuid DEFAULT NULL)` → `uuid` (**exactamente 1 sobrecarga**)
- **Integración con código (`PASS` con `POST-03` `LOW`):**
  - Paridad exacta de parámetros nombrados en [`packages/db/src/queries/inventory.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/inventory.ts) (`getProductCategories`, `createProductCategory`, `updateProductCategory`, `deleteProductCategory`, `getProducts` con `categoryId`, `createProduct`, `updateProduct`).
  - Conectado en [`apps/web/src/app/actions/inventory.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/inventory.ts) (`owner`, `admin`, `almacen`, auth-first) y en [`apps/web/src/app/(dashboard)/inventario/page.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/inventario/page.tsx) (`CategoryManager`, `ProductForm`, filtro `?category=`).

### 3.2 `00012` — GAP-02: Reportes comerciales básicos
- **Instalación estructural verificada en `cnezjenbqwmljvnndjhx` (`PASS`):**
  - Índice `idx_delivery_note_refunds_tenant_created` (`btree (tenant_id, created_at DESC)`) presente en `public.delivery_note_refunds`.
  - Función `public.get_commercial_report(p_tenant_id uuid, p_from timestamptz DEFAULT NULL, p_to timestamptz DEFAULT NULL, p_top_limit integer DEFAULT 10)` → `jsonb`: `STABLE SECURITY DEFINER`, `search_path = pg_catalog, public`, `EXECUTE` exclusivo para `authenticated` (`anon/service_role/PUBLIC = false`).
  - Definición verificada en `pg_proc`: exige `auth.uid()`, `has_tenant_role(p_tenant_id, ARRAY['owner', 'admin', 'cajero'])`, `tenants.is_active = true`, `v_from < v_to`, y retorna `period`, `summary` (`gross_completed_sales_usd`, `voided_sales_usd`, `refunds_usd`, `cash_net_inflow_usd` sin doble conteo), `sales_by_day`, `payments_by_method` y `top_products` (solo notas `completed`).
- **Integración con código (`PASS` con `POST-02` `LOW`):**
  - Paridad exacta de argumentos y tipos en [`packages/db/src/queries/reports.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/reports.ts), [`apps/web/src/app/api/reports/commercial/route.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/reports/commercial/route.ts) y [`apps/web/src/app/(dashboard)/reportes/page.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/reportes/page.tsx) (coherencia de roles `owner`/`admin`/`cajero` y lectura permitida con suscripción vencida).

### 3.3 `00013` — GAP-07: Estado de negocios (plataforma)
- **Instalación estructural verificada en `cnezjenbqwmljvnndjhx` (`PASS`):**
  - Función `public.platform_set_tenant_active(p_tenant_id uuid, p_is_active boolean, p_reason text DEFAULT NULL)` → `uuid`: `SECURITY DEFINER`, `search_path = pg_catalog, public`, `EXECUTE` exclusivo para `authenticated` (`anon/service_role/PUBLIC = false`).
  - Definición verificada en `pg_proc`: valida `is_platform_admin()` (`42501`), bloquea `tenants FOR UPDATE`, actualiza únicamente `tenants.is_active` y registra `tenant.activated` / `tenant.deactivated` en `public.platform_audit_logs`.
- **Integración con código (`PASS` con `POST-01` `LOW`):**
  - Paridad exacta en [`packages/db/src/queries/platform.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/platform.ts) (`setPlatformTenantActive`), [`apps/web/src/app/api/platform/tenants/route.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/platform/tenants/route.ts) (`PATCH` auth-first con `requirePlatformAdmin`), `setPlatformTenantActiveAction` y [`apps/web/src/app/platform/tenants/page.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/platform/tenants/page.tsx) (`TenantActiveForm`).

### 3.4 `00014` — GAP-04: Activación de usuarios sin correo
- **Instalación estructural verificada en `cnezjenbqwmljvnndjhx` (`PASS`):**
  - Tabla `public.tenant_invitations` (15 columnas, `rls_enabled = true`, `UNIQUE(token_hash)`, índice único parcial `idx_tenant_invitations_one_pending_email` `WHERE status = 'pending'`, checks de `email`, `role IN ('admin','cajero','almacen')`, `status`, `delivery_channel`, `activation_mode`, `expires_at > created_at`).
  - Políticas RLS en `tenant_invitations`: `tenant_invitations_select_owner_admin` y `tenant_invitations_select_invitee` (`FOR SELECT TO authenticated`).
  - Privilegios por columna en `tenant_invitations`: `token_hash` confirmado **`auth_select = false, anon_select = false, svc_select = false, pub_select = false`**; las otras 14 columnas seguras con `SELECT` únicamente para `authenticated` (`INSERT/UPDATE/DELETE = false`).
  - Tabla `public.activation_rate_limits`: `rls_enabled = true`, **`0` políticas**, `false` en todos los privilegios para `PUBLIC`, `anon`, `authenticated` y `service_role` (deny-all efectivo).
  - Helpers privados: `_normalize_activation_code(text)` y `_consume_activation_rate_limit(text, text, integer, integer)` confirmados con `EXECUTE = false` para `PUBLIC`, `anon`, `authenticated` y `service_role`.
  - RPCs verificadas en `pg_proc` (`SECURITY DEFINER`, `search_path = pg_catalog, public`):
    - `create_tenant_invitation(p_tenant_id uuid, p_email text, p_role text, p_expires_in_days integer DEFAULT 7, p_delivery_channel text DEFAULT 'manual_code')`: `EXECUTE` solo `authenticated`; confirmado uso de `extensions.gen_random_bytes(20)` (160 bits íntegros) y `FOR UPDATE`.
    - `inspect_tenant_invitation(p_code text, p_tenant_id uuid DEFAULT NULL, p_client_key text DEFAULT NULL)`: `EXECUTE` para `anon, authenticated` (`service_role/PUBLIC = false`), confirmado uso de `_consume_activation_rate_limit` y **`0` referencias ejecutables a `auth.users`** (`executable_reads_auth_users = false`).
    - `get_my_invitation_activation_status(p_token text, p_tenant_id uuid DEFAULT NULL)`: `STABLE`, `EXECUTE` solo `authenticated`.
    - `accept_tenant_invitation(p_token text, p_tenant_id uuid DEFAULT NULL, p_activation_mode text DEFAULT 'existing_account', p_full_name text DEFAULT NULL)`: `EXECUTE` solo `authenticated`, confirmado uso de `_consume_activation_rate_limit`, `FOR UPDATE` e idempotencia; **`0` `INSERT INTO auth.users`**.
    - `revoke_tenant_invitation(p_tenant_id uuid, p_invitation_id uuid)` y `reject_tenant_invitation(p_invitation_id uuid)`: `EXECUTE` solo `authenticated`, ambos con `FOR UPDATE`.
- **Integración con código y seguridad (`PASS`):**
  - Paridad exacta en [`packages/db/src/queries/members.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/members.ts), [`activation-service.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-service.ts), [`auth-admin.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/supabase/auth-admin.ts), [`actions/activation.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/activation.ts), [`/equipo`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/equipo/_components/TeamManagementPanel.tsx) y [`/activar-acceso`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/activar-acceso/page.tsx).
  - Confirmado que no existe envío de correos, el código no se expone en URLs (`/activar-acceso` limpio), `SUPABASE_SERVICE_ROLE_KEY` solo aparece en `auth-admin.ts` (protegido con `import 'next/headers'` + `assertServerOnly()`), y `0` componentes `'use client'` acceden a credenciales privilegiadas.

### 3.5 `00015` — GAP-10: Perfil de usuario
- **Instalación estructural verificada en `cnezjenbqwmljvnndjhx` (`PASS`):**
  - `public.profiles` mantiene `rls_enabled = true`, política única `profiles_select_own` (`id = auth.uid()`) y privilegios exclusivos de `SELECT` para `authenticated` (`INSERT/UPDATE/DELETE = false`).
  - Función `public.update_my_profile(p_full_name text)` → `text`: `SECURITY DEFINER`, `search_path = pg_catalog, public`, `EXECUTE` exclusivo para `authenticated` (`anon/service_role/PUBLIC = false`).
  - Definición verificada en `pg_proc`: sin parámetro `user_id`, exige `auth.uid() IS NOT NULL`, valida longitud `2..120` y actualiza exclusivamente `public.profiles.full_name` y `updated_at` donde `id = auth.uid()`.
- **Integración con código (`PASS`):**
  - Paridad exacta en `updateMyProfile` ([`packages/db/src/queries/tenants.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts)), [`apps/web/src/app/actions/profile.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/profile.ts) (`updateMyProfileAction` y `changeMyPasswordAction` verificando contraseña actual con `signInWithPassword` antes de `auth.updateUser`), [`/perfil`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/perfil/page.tsx) y menú lateral en [`layout.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/layout.tsx).

---

## 4. Hallazgos concretos y severidad

| ID | Severidad | Migración / Archivo | Descripción |
|---|---|---|---|
| **`POST-01`** | `LOW` | `00013` · `public.platform_set_tenant_active` / [`platform.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/platform.ts#L353-L355) | `platform_set_tenant_active` registra `entity_type = 'tenant'` y `entity_id = p_tenant_id` en `public.platform_audit_logs`, pero deja `tenant_id = NULL`. El evento se registra y aparece en la bitácora global, pero no aparecerá si se invoca `getPlatformAuditLogs` filtrando por `tenantId`. |
| **`POST-02`** | `LOW` | `00012` · [`apps/web/src/app/api/reports/commercial/route.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/reports/commercial/route.ts#L53-L68) | Valida la ausencia de cookie `kora_tenant_id` (`400 TENANT_REQUIRED`) antes de `requireTenantRole` (`401 UNAUTHENTICATED`). Una petición anónima sin cookies recibe `400` en lugar de `401` (sin fuga de datos ni bypass de permisos). |
| **`POST-03`** | `LOW` | `00011` · [`apps/web/src/app/(dashboard)/inventario/page.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/inventario/page.tsx#L57-L65) | El parámetro `?category=` no valida formato UUID antes de consultar `.eq('category_id', ...)`; una URL manipulada con valor no-UUID produce error PostgREST `22P02` y renderiza catálogo vacío de forma segura sin fallo de página. |
| **`POST-04`** | `INFO` / `WARN` | `supabase-staging/get_advisors` (`security`) | `0` alertas `ERROR`. Avisos esperados por arquitectura: `rls_enabled_no_policy` (`INFO`) en tablas deny-all `activation_rate_limits` y `platform_admins`; `anon_security_definer_function_executable` (`WARN`) en `inspect_tenant_invitation`; `authenticated_security_definer_function_executable` (`WARN`) en 48 RPCs. Adicionalmente, `auth_leaked_password_protection` (`WARN`) está desactivado en la configuración de Supabase Auth en staging (recomendado activar antes de producción). |

---

## 5. Pruebas funcionales que todavía requieren intervención manual / ejecución viva (`VAL-01`)

Al haberse realizado esta fase estrictamente en modo **solo lectura** (sin crear datos de prueba), siguen pendientes las siguientes comprobaciones reales en `kora-pos-staging`:

1. **GAP-01 (`00011`):** crear, renombrar y eliminar categorías desde `/inventario`; asignar categoría a un producto; verificar bloqueo real `ON DELETE RESTRICT` al intentar eliminar una categoría con productos asociados; validar con JWT de Tenant B que no puede leer ni asignar una categoría de Tenant A.
2. **GAP-02 (`00012`):** registrar ventas completadas, una venta anulada y un reembolso; comprobar en `/reportes` y `GET /api/reports/commercial` que `gross_completed_sales_usd`, `voided_sales_usd`, `refunds_usd`, `cash_net_inflow_usd` y `top_products` cuadran sin doble descuento y que `almacen` recibe `403`.
3. **GAP-07 (`00013`):** desactivar y reactivar un negocio desde `/platform/tenants` y `PATCH /api/platform/tenants`; confirmar registro en `platform_audit_logs` y bloqueo real (`K0001`) de operaciones del tenant inactivo (incluido cierre de caja).
4. **GAP-04 (`00014`):**
   - Generar un código desde `/equipo`, confirmar que no se muestra en la URL y que un `SELECT *` desde PostgREST sobre `tenant_invitations` rechaza acceso a `token_hash`.
   - Activar un **usuario nuevo** en `/activar-acceso` validando creación real en GoTrue (`auth.admin.createUser` con `email_confirm: true`), trigger `handle_new_user()`, creación de membresía y consumo único del código.
   - Activar un **usuario existente** verificando autenticación previa, coincidencia de correo y preservación de su contraseña.
   - Probar código expirado/revocado/reutilizado, límite real `max_users` y disparo real de `rate_limited` (`429`) en `activation_rate_limits`.
5. **GAP-10 (`00015`):** actualizar el nombre propio y cambiar la propia contraseña en `/perfil` (comprobando rechazo con contraseña actual errónea y acceso posterior con la contraseña nueva).
