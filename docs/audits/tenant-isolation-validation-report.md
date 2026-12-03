# Kora POS — Fase C: Informe de Auditoría de Aislamiento Multi-Tenant

**Fecha:** `2026-12-01`  
**Fase:** Fase 3.13 — Auditoría de aislamiento multi-tenant (solo lectura + pruebas unitarias)  
**Proyecto verificado (exclusivamente solo lectura):** `kora-pos-staging` (`cnezjenbqwmljvnndjhx` · `https://cnezjenbqwmljvnndjhx.supabase.co` · `PostgreSQL 17.12`)  
**Producción (`fbcbdbsmvufgucptdmna`):** **0 conexiones / 0 consultas**  
**Restricciones cumplidas:** Sin DDL/DML ni RPC mutadoras en Supabase; sin crear usuarios, negocios, planes ni datos; sin modificar lógica de producción, migraciones, RLS, permisos, `.env` ni Git.

---

## 1. Alcance auditado

1. **Identidad de staging:** confirmada vía `supabase-staging/get_project_url` → `https://cnezjenbqwmljvnndjhx.supabase.co`.
2. **Contexto de tenant y sesiones (`apps/web/src/lib/`):** resolución de tenant activo, cookies `kora_tenant_id`, validación de membresía, separación entre `platform_admin` y roles de tenant, comportamiento ante tenant inexistente/inactivo/sin membresía y protección contra manipulación del identificador.
3. **Server Actions y API Routes (`apps/web/src/app/actions/*`, `apps/web/src/app/api/**`, layouts y páginas):** auditoría de los 11 módulos del sistema (productos, inventario, ventas/notas de entrega, clientes, proveedores, caja, tipos de cambio, miembros, auditoría, configuración del negocio y plataforma global).
4. **PostgreSQL y RLS (`supabase-staging` en modo lectura):** las **21 tablas** en `public`, las **22 políticas RLS**, las **6 vistas** (`security_invoker=true`), las **49 funciones** (`prosecdef`, `search_path`, privilegios `EXECUTE` para `PUBLIC`/`anon`/`authenticated`/`service_role`) y la inspección del código SQL de los RPC `SECURITY DEFINER` que reciben `p_tenant_id` o IDs de negocio.
5. **Pruebas automatizadas locales (sin tocar lógica de producción):** ejecución de las suites existentes y adición de pruebas unitarias de aislamiento y matriz RBAC en `apps/web/test/tenant-isolation-rbac.test.mjs`.

---

## 2. Archivos y funciones revisados

### Aplicación (`apps/web` y `packages/db`)
- **Contexto, sesiones y autorización:** `apps/web/src/middleware.ts`, `apps/web/src/lib/auth/session.ts`, `apps/web/src/lib/permissions/authorize.ts`, `apps/web/src/lib/tenant/context.ts`, `apps/web/src/lib/tenant/selection.ts`, `apps/web/src/lib/tenant/cookie.ts`, `apps/web/src/lib/http/parse-json.ts`, `apps/web/src/lib/errors/backend-error.ts`.
- **Server Actions:** `apps/web/src/app/actions/auth.ts`, `inventory.ts`, `sales.ts`, `customers.ts`, `suppliers.ts`, `cash-register.ts`, `rates.ts`, `members.ts`, `platform.ts`.
- **API Routes:** `apps/web/src/app/api/auth/me/route.ts`, `tenants/route.ts`, `tenant-context/route.ts`, `select-tenant/route.ts`, `platform/plans/route.ts`, `platform/billing-options/route.ts`, `platform/tenants/route.ts`, `platform/subscriptions/route.ts`, `platform/audit-logs/route.ts`.
- **Layouts y páginas:** `apps/web/src/app/(dashboard)/layout.tsx`, `ventas/page.tsx`, `inventario/page.tsx`, `tasas/page.tsx`, `select-tenant/page.tsx`, `platform/layout.tsx`, `platform/page.tsx`, `platform/plans/page.tsx`, `platform/tenants/page.tsx`, `platform/subscriptions/page.tsx`, `platform/audit/page.tsx`.
- **Capa de consultas:** `packages/db/src/queries/{tenants,platform,members,inventory,sales,customers,suppliers,rates,cash-register,cash-closures,audit-logs}.ts`.

### PostgreSQL (`kora-pos-staging`, solo lectura)
- **21 tablas (`pg_class` + `pg_policies`):** `audit_logs`, `cash_closures`, `cash_register_sessions`, `customers`, `delivery_note_items`, `delivery_note_refunds`, `delivery_notes`, `exchange_rates`, `inventory_movements`, `payments`, `plan_billing_options`, `plans`, `platform_admins`, `platform_audit_logs`, `products`, `profiles`, `suppliers`, `tenant_memberships`, `tenant_sequences`, `tenant_subscriptions`, `tenants`.
- **6 vistas:** `current_exchange_rates`, `customer_product_purchase_summary`, `customer_purchase_history`, `customer_purchase_summary`, `product_stock_alerts`, `v_latest_exchange_rates`.
- **49 funciones (`pg_proc` + `pg_get_functiondef`):** todas las 36 funciones ejecutables por `authenticated` más los triggers críticos (`assign_delivery_note_session`, `assign_open_cash_session`, `handle_new_user`) y helpers privados (`assert_tenant_feature_access`, `_get_tenant_effective_entitlements`).

---

## 3. Análisis por bloque de auditoría

### A. Contexto de tenant y cookies
- **Cookie `kora_tenant_id`:** configurada con `httpOnly: true`, `sameSite: 'lax'`, `secure: process.env.NODE_ENV === 'production'`, `path: '/'`. Se elimina en `logoutAction`.
- **Validación en cada petición:** ningún endpoint ni Server Action confía ciegamente en `kora_tenant_id`. Siempre se llama a `resolveTenantContext` / `resolveTenantNavigationContext` → `getUserMembershipInTenant(client, user.id, tenantId)`.
- **Tenant inexistente, inactivo o sin membresía:**
  - Sin membresía → `403 FORBIDDEN`.
  - Membresía desactivada (`is_active = false`) → `403 MEMBERSHIP_INACTIVE`.
  - Negocio inactivo (`tenants.is_active = false`) → `403 TENANT_INACTIVE`.
  - Suscripción inactiva/vencida → `403 SUBSCRIPTION_INACTIVE` en `resolveTenantContext` (operaciones comerciales), permitida únicamente en navegación (`resolveTenantNavigationContext`) y operaciones correctivas autorizadas (`close_cash_register`, `void_delivery_note`, `register_delivery_note_refund`), conservando siempre `tenants.is_active = true` y rol autorizado.
- **Separación `platform_admin` vs. tenant:** `platform_admin` accede a `/platform` sin cookie `kora_tenant_id` (`middleware.ts:66`), pero si intenta operar en un tenant donde no tiene membresía activa en `tenant_memberships`, tanto `resolveTenantContext` como `has_tenant_role` en PostgreSQL lo bloquean (`403 FORBIDDEN` / `false`).

### B. Matriz de módulos, permisos y aislamiento (Server Actions, API Routes y SQL)

| Módulo | Capa `apps/web` | Autenticación y rol | Origen de `tenant_id` | Validación SQL (`SECURITY DEFINER` + RLS) | Estado de aislamiento |
|---|---|---|---|---|---|
| **Productos** | `actions/inventory.ts` (`create`/`update`/`setActive`) + `/inventario` | `owner`, `admin`, `almacen` | Exclusivamente cookie validada (`context.tenant.id`); ignora `FormData` | `assert_tenant_feature_access('inventory')` + `has_tenant_role` + `WHERE id = p_product_id AND tenant_id = p_tenant_id`; RLS `is_tenant_member(tenant_id)` | **Aislado** *(hallazgo menor `ISO-04` UUID)* |
| **Inventario** | `actions/inventory.ts` (`registerInventoryMovementAction`) | `owner`, `admin`, `almacen` | Exclusivamente `context.tenant.id` | `assert_tenant_feature_access('inventory')` + `has_tenant_role` + valida `products` y `suppliers` con `AND tenant_id = p_tenant_id`; RLS `is_tenant_member(tenant_id)` | **Aislado** *(`ISO-04`)* |
| **Ventas y notas de entrega** | `actions/sales.ts` (`createDeliveryNote`, `voidDeliveryNote`, `registerDeliveryNoteRefund`) + `/ventas` | Emisión: `owner`, `admin`, `cajero`; Anulación/reembolso: `owner`, `admin` | Emisión/reembolso: `context.tenant.id`. **Anulación:** `void_delivery_note` deriva `tenant_id` desde `delivery_note_id` sin contrastar con `resolved.tenantId` | Emisión y reembolso filtran `tenant_id = p_tenant_id` en productos/clientes/notas. **`void_delivery_note`** valida `has_tenant_role(v_note.tenant_id, owner/admin)` pero **no recibe `p_tenant_id`** | **Aislado entre usuarios distintos; hallazgo `ISO-01` (`MEDIUM`) para usuario `owner`/`admin` en múltiples tenants + `ISO-02` (`LOW`)** |
| **Clientes** | `actions/customers.ts` (`create`/`update`/`setActive`) | `owner`, `admin`, `cajero` | Exclusivamente `context.tenant.id` | `assert_tenant_feature_access('customers')` + `has_tenant_role` + `WHERE id = p_customer_id AND tenant_id = p_tenant_id`; RLS + 3 vistas `security_invoker=true` | **Aislado** *(`ISO-04`)* |
| **Proveedores** | `actions/suppliers.ts` (`create`/`update`/`setActive`) | `owner`, `admin`, `almacen` | Exclusivamente `context.tenant.id` | `assert_tenant_feature_access('suppliers')` + `has_tenant_role` + `WHERE id = p_supplier_id AND tenant_id = p_tenant_id`; RLS `is_tenant_member(tenant_id)` | **Aislado** *(`ISO-04`)* |
| **Caja** | `actions/cash-register.ts` (`open`/`close`) | `owner`, `admin`, `cajero` (cierre: quien abrió o `owner`/`admin`) | Exclusivamente `context.tenant.id` | `open_cash_register` y `close_cash_register` validan `has_tenant_role`, `tenants.is_active = true` y `s.tenant_id = p_tenant_id`; triggers verifican `tenant_id` | **Aislado** |
| **Tipos de cambio** | `actions/rates.ts` (`createExchangeRateAction`) + `/tasas` | `owner`, `admin`, `cajero` | Exclusivamente `context.tenant.id` | `assert_tenant_feature_access('exchange_rates')` + `has_tenant_role`; RLS `rates_select_member` + vistas `security_invoker=true` | **Aislado** |
| **Miembros** | `actions/members.ts` (5 acciones) | `owner` (todo menos sí mismo/`owner`); `admin` (solo `cajero`/`almacen`) | Exclusivamente `context.tenant.id` | `get_tenant_members`, `add_tenant_member`, `update_tenant_member_role`, `set_tenant_member_active`, `transfer_tenant_ownership` validan `tenants.is_active = true`, rol, jerarquía y `tenant_id = p_tenant_id` | **Aislado** *(`ISO-04`)* |
| **Auditoría de negocio** | `packages/db/src/queries/audit-logs.ts` (sin ruta/acción en `apps/web`) | RLS exige `owner` o `admin` | Parámetro `tenantId` en servicio `@kora/db` | RLS `audit_logs_select_owner_admin` (`has_tenant_role(tenant_id, owner/admin)`); `0` escrituras directas | **Aislado en BD** *(pendiente capa `apps/web`, `GAP-08`)* |
| **Configuración del negocio** | Sin wrapper ni ruta/acción en `apps/web` (`GAP-03`) | En SQL: `owner`, `admin` | N/A en `apps/web` | `update_tenant_settings` valida `assert_tenant_feature_access(p_tenant_id, NULL)`, `has_tenant_role(owner/admin)` antes y después de `FOR UPDATE` | **Aislado en BD** *(no expuesto en `apps/web`)* |
| **Plataforma global** | `/platform/*`, `actions/platform.ts`, `/api/platform/*` | `requirePlatformAdmin` (`is_platform_admin()`) | Solo `platform_admin` puede indicar `tenantId` en operaciones globales (`GET/POST/PATCH` validan `requirePlatformAdmin` primero) | Los 10 RPC `platform_*` validan `is_platform_admin()` (`42501`); RLS en `plans`, `plan_billing_options`, `platform_audit_logs`, `tenants` (`00009`), `tenant_subscriptions`; `platform_admins` deny-all | **Aislado** *(hallazgos `LOW`: `ISO-03`, `ISO-05`)* |

### C. Verificación de PostgreSQL y RLS (`kora-pos-staging`, solo lectura)
- **RLS habilitado en `21 / 21` tablas** (`relrowsecurity = true`).
- **Políticas RLS:** exactamente `22` políticas `PERMISSIVE FOR SELECT TO authenticated` (`0` políticas de escritura, `0` políticas en `{public}`):
  - `12` tablas operativas filtran estrictamente con `is_tenant_member(tenant_id)`.
  - `audit_logs` filtra con `has_tenant_role(tenant_id, ARRAY['owner', 'admin'])`.
  - `profiles` filtra con `id = auth.uid()`.
  - `tenant_memberships` filtra con `user_id = auth.uid()` o `is_tenant_member(tenant_id)` (mismo tenant únicamente; `profiles` impide leer correos de otros usuarios fuera de `get_tenant_members`).
  - `tenants` permite `is_tenant_member(id)` o `is_platform_admin()` (`00009`).
  - `tenant_subscriptions` permite `is_platform_admin()` o `has_tenant_role(tenant_id, ARRAY['owner', 'admin'])`.
  - `plans`, `plan_billing_options` y `platform_audit_logs` exigen `is_platform_admin()`.
  - `platform_admins` tiene `0` políticas (deny-all) y `0` grants a roles cliente.
- **Vistas (`6 / 6`):** todas con `security_invoker=true` y solo `SELECT` a `authenticated`.
- **Funciones (`49 / 49`):**
  - `48` `SECURITY DEFINER` fijan `SET search_path TO 'pg_catalog', 'public'`; `1` `SECURITY INVOKER` (`jsonb_object_length`) fija `SET search_path TO 'pg_catalog'`.
  - `PUBLIC`, `anon` y `service_role` tienen `EXECUTE = false` en `49 / 49`.
  - `authenticated` tiene `EXECUTE = true` únicamente en las `36` funciones autorizadas (`13` funciones privadas/triggers/revocadas protegidas).
  - Todas las funciones que reciben `p_tenant_id` ejecutan `has_tenant_role(p_tenant_id, ...)` y/o `assert_tenant_feature_access(p_tenant_id, ...)` con `auth.uid()` y filtran explícitamente por `tenant_id = p_tenant_id` en lecturas/actualizaciones.

---

## 4. Hallazgos clasificados

*(Sin hallazgos `CRITICAL` ni `HIGH` en aislamiento entre negocios independientes.)*

| ID | Severidad | Ubicación | Descripción y evidencia concreta | Corrección recomendada (pendiente aprobación) |
|---|---|---|---|---|
| — | `CRITICAL` | — | Ninguno encontrado. | — |
| — | `HIGH` | — | Ninguno encontrado. | — |
| `ISO-01` | `MEDIUM` | `apps/web/src/app/actions/sales.ts:189-194` y `public.void_delivery_note` | **Confusión de contexto para usuario multi-tenant en anulación de notas:** `voidDeliveryNoteAction` valida el contexto activo (`resolved.tenantId`), pero invoca `voidDeliveryNote(resolved.supabase, deliveryNoteId, voidReason)` sin verificar que `delivery_note_id` pertenezca a `resolved.tenantId`, y `void_delivery_note` SQL no recibe `p_tenant_id`. Si un usuario es `owner`/`admin` en Tenant A y Tenant B a la vez, puede anular una nota de Tenant B mientras opera con `kora_tenant_id = Tenant A`. *(Un usuario sin rol `owner`/`admin` en Tenant B sí es rechazado por PostgreSQL.)* | Verificar en `voidDeliveryNoteAction` que la nota pertenece a `resolved.tenantId` mediante `getDeliveryNoteById(resolved.supabase, resolved.tenantId, deliveryNoteId)` antes de invocar el RPC, y valorar en una futura migración añadir `p_tenant_id` a `void_delivery_note`. |
| `ISO-02` | `LOW` | `public.void_delivery_note` (SQL) | **Oráculo menor de existencia de UUID y lock prematuro:** `void_delivery_note` ejecuta `SELECT * INTO v_note FROM public.delivery_notes WHERE id = p_delivery_note_id FOR UPDATE` antes de comprobar `has_tenant_role(v_note.tenant_id, ...)`. Esto distingue el mensaje `'Nota de entrega no encontrada'` frente a `'Solo owner o admin pueden anular notas de entrega'` para un UUID ajeno y adquiere brevemente un row-lock antes del rollback. | Si se actualiza `void_delivery_note` con `p_tenant_id`, validar `has_tenant_role(p_tenant_id, ...)` antes de bloquear la nota con `WHERE id = p_delivery_note_id AND tenant_id = p_tenant_id FOR UPDATE`. |
| `ISO-03` | `LOW` | `apps/web/src/app/platform/{page,plans,tenants,subscriptions,audit}/page.tsx` y `apps/web/src/app/(dashboard)/layout.tsx:50` | **Defensa en profundidad en Server Components:** (1) las 5 páginas de `/platform` confían en `PlatformLayout` + RLS sin llamar directamente a `requirePlatformAdmin(supabase)`; (2) `DashboardLayout` pasa la variable `tenantId` de cookie a `getLatestExchangeRates(supabase, tenantId)` en lugar de `context.tenant.id` (aunque ambos coinciden tras `resolveTenantNavigationContext`). | Invocar `requirePlatformAdmin(supabase)` en cada `page.tsx` de `/platform` y pasar `context.tenant.id` en `DashboardLayout`. |
| `ISO-04` | `LOW` | `apps/web/src/app/actions/{inventory,customers,suppliers,members}.ts` | **Validación previa de formato UUID ausente en IDs de entidad:** a diferencia de `sales.ts` y `cash-register.ts`, estos módulos no validan `z.string().uuid()` sobre `product_id`, `customer_id`, `supplier_id`, `user_id` o `membership_id` antes de invocar el RPC (PostgreSQL igualmente los rechaza sin riesgo de fuga). | Añadir validación `z.string().uuid()` sobre todos los identificadores en Server Actions para devolver errores uniformes antes de invocar PostgreSQL. |
| `ISO-05` | `LOW` | `apps/web/src/app/actions/platform.ts` | **Orden validación vs. autorización en Server Actions de plataforma:** las 10 acciones validan `FormData` con Zod antes de `resolvePlatformAdminContext()`. Ningún RPC se ejecuta sin `is_platform_admin()`, pero invertir el orden equipara el estándar de `DEF-02`. | Ejecutar `resolvePlatformAdminContext()` al inicio de cada acción de `actions/platform.ts`. |

---

## 5. Pruebas ejecutadas y pruebas omitidas

### Pruebas ejecutadas (unitarias / estáticas — con mocks, NO sustituyen dos tenants reales)

| Suite / Comando | Tipo | Resultado | Qué demuestra |
|---|---|---|---|
| `pnpm --filter web test` | Unitarias / Handlers (`apps/web/test/*.test.mjs`) | **`PASS` — `28 / 28`** (`0` fallos) | `def01-tenant-context.test.mjs` (`7`): contexto de navegación vs. comercial, bloqueo de tenant inactivo/membresía inactiva/no-miembro, ruptura de loops. `def02-api-auth-order.test.mjs` (`16`): orden `401` → `403` → `400` → `200/201` en los 6 endpoints mutadores. **`tenant-isolation-rbac.test.mjs` (`5` nuevas):** ignorar `tenant_id` inyectado en `FormData`; cookie `kora_tenant_id` manipulada hacia Tenant B bloquea todas las Server Actions operativas (`0` RPCs); matriz RBAC (`cajero`, `almacen`, `admin`, `platform_admin` sin membresía); `GET /api/platform/*` (`401`/`403`); separación de identidad en `/api/auth/me` y `/api/tenants`. |
| `pnpm --filter @kora/db test` | Unitarias / Contratos (`packages/db`) | **`PASS` — `19 / 19`** (`0` fallos) | Verifica filtros `.eq('tenant_id', tenantId)` y contratos exactos de RPCs sin escrituras directas. |
| `pnpm --filter @kora/domain test` | Unitarias (`packages/domain`) | **`PASS` — `7 / 7`** (`0` fallos) | Reglas de pagos mixtos y redondeo. |
| `pnpm -r run check-types` | Estática TypeScript | **`PASS` — `3 / 3`** | Sin errores de tipos tras añadir `tenant-isolation-rbac.test.mjs`. |
| Catálogos `pg_policies` / `pg_proc` / `pg_get_functiondef` | SQL solo lectura en `kora-pos-staging` | **`PASS`** | Paridad real de las 21 tablas, 22 políticas RLS, 6 vistas `security_invoker=true` y 49 funciones en staging. |

### Pruebas omitidas (requieren dos tenants reales — detenidas por criterio de parada)

- Lectura cruzada en vivo vía PostgREST (`/rest/v1/*`) con JWT real de usuario de Tenant A intentando leer filas reales de Tenant B en las 21 tablas y 6 vistas.
- Invocación cruzada en vivo vía `/rest/v1/rpc/*` con JWT real de Tenant A pasando `p_tenant_id = Tenant B` y/o IDs reales (`product_id`, `customer_id`, `supplier_id`, `delivery_note_id`, `session_id`, `membership_id`) de Tenant B.
- Prueba cruzada real de `ISO-01` (usuario `owner` en ambos tenants anulando una nota de Tenant B con cookie en Tenant A).
- Prueba en vivo de un segundo usuario real autenticado sin `platform_admin` intentando acceder a `/platform` y `/api/platform/*`.
- Prueba en vivo de jerarquía `owner` / `admin` / `cajero` / `almacen` y límites `max_users` contra PostgreSQL real en staging.

---

## 6. Riesgos que requieren validación real con dos tenants

1. **Comportamiento real de PostgREST + JWT + RLS bajo carga de consultas anidadas (`select(..., relations)`):** las vistas y joins con foreign keys explícitas (`fk_delivery_notes_tenant_customer`, `fk_inventory_movements_tenant_product`, etc.) deben validarse con datos reales en Tenant A y Tenant B para confirmar `0` filas filtradas por error y ausencia de errores `42501` inesperados.
2. **Aislamiento real de triggers y constraints multi-tenant:** verificar en vivo `assign_delivery_note_session`, `assign_open_cash_session`, unicidad de SKU/documento por tenant (dos tenants pueden usar el mismo SKU o RIF de cliente/proveedor sin colisionar).
3. **Separación real `platform_admin` vs. datos operativos:** validar con JWT real de `qa-platform-admin@kora-staging.example.com` que ve Tenant A y Tenant B en `/platform/tenants`, pero obtiene `0` filas en tablas operativas y rechazo en RPCs POS si no es miembro.

---

## 7. Veredicto de Fase C

### **`PASS WITH FINDINGS`** *(auditoría estática, de código, RLS y pruebas unitarias completada; validación cruzada en vivo con dos tenants reales pendiente por restricción de no crear tenants/usuarios en esta fase)*

- **0 hallazgos `CRITICAL`**, **0 hallazgos `HIGH`**.
- **1 hallazgo `MEDIUM` (`ISO-01`)** y **4 hallazgos `LOW` (`ISO-02` a `ISO-05`)** documentados con plan de remediación (sin modificar lógica de producción).
- **Criterio de parada cumplido:** se detiene aquí antes de crear tenants/usuarios reales y antes de iniciar Fases E o F.
