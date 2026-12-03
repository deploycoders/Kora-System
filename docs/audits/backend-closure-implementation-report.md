# Kora POS — Informe Consolidado de Implementación del Backend (Fases 3.17–3.19)

**Fecha:** `2026-12-01`  
**Fases cubiertas:** `3.17` (cierre integral de `GAP-01`–`GAP-09`), `3.18` (rediseño de `GAP-04` sin correo + perfil), `3.19` (auditoría de seguridad y endurecimiento de `GAP-04`)  
**Repositorio:** `J:\Mis proyectos\kora` (rama `master`)  
**Entorno staging de referencia:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) — migraciones **`00001`–`00010` aplicadas remotamente**; migraciones **`00011`–`00015` únicamente locales (pendientes)**  
**Entorno producción:** `fbcbdbsmvufgucptdmna` — **protegida y sin modificaciones** (ninguna migración de staging se presenta como aplicada en producción)  
**Operaciones remotas / Git:** **0 escrituras en staging**, **0 migraciones aplicadas remotamente**, **0 conexiones a producción**, **0 operaciones Git**, **0 modificaciones a `.env`/`.env.local`**, **0 cambios en `00001`–`00010`**.

---

## 1. Estado final local de cada GAP

*(Todas las implementaciones listadas corresponden al repositorio local y pruebas automatizadas/mocks; la validación real en vivo en staging permanece abierta bajo `VAL-01`.)*

| ID | Severidad original | Estado local | Resumen de implementación | Dependencia en staging |
| --- | --- | --- | --- | --- |
| **`GAP-01`** | `HIGH` | **Resuelto en código y migración local (`00011`)** | Tabla `public.product_categories` por tenant, FK compuesta `(tenant_id, category_id)` con `ON DELETE RESTRICT` en `public.products`, RLS `SELECT`, RPCs `create_product_category`, `update_product_category`, `delete_product_category`, `create_product` y `update_product` con `p_category_id` opcional; servicios `@kora/db`, Server Actions auth-first y UI en `/inventario` (`CategoryManager`, `ProductForm`, filtro por categoría). | Aplicar `00011` en staging + `VAL-01`. |
| **`GAP-02`** | `HIGH` | **Resuelto en código y migración local (`00012`)** | RPC `STABLE SECURITY DEFINER` `public.get_commercial_report(p_tenant_id, p_from, p_to, p_top_limit)` e índice `idx_delivery_note_refunds_tenant_created`; `getCommercialReport` + `buildCommercialReportFromRows` en `@kora/db`; `GET /api/reports/commercial` y `/reportes`. | Aplicar `00012` en staging + `VAL-01`. |
| **`GAP-03`** | `HIGH` | **Resuelto en código y pruebas locales** | Wrapper `updateTenantSettings` sobre el RPC existente `public.update_tenant_settings`, `updateTenantSettingsAction` (roles `owner`/`admin`, auth-first) y `/configuracion` (`TenantSettingsForm`). | Sin migración nueva; pendiente `VAL-01`. |
| **`GAP-04`** | `HIGH` | **Resuelto y auditado en código y migraciones locales (`00014`–`00015`)** | Consolidado tras Fases 3.18–3.19 ([`gap-04-no-email-activation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-04-no-email-activation-report.md), [`gap-04-security-review-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-04-security-review-report.md)): códigos CSPRNG de 160 bits íntegros (`gen_random_bytes(20)`) desde `/equipo` sin contraseña ni correo ni secretos en URL (`/activar-acceso` limpio), rate limiting distribuido en PostgreSQL (`activation_rate_limits`), activación de usuarios nuevos (`auth.admin.createUser` solo servidor con `email_confirm: true` + verificación previa vía `get_my_invitation_activation_status` antes de compensar) y existentes (autenticación previa e idempotencia), `0` grants a `service_role` en `public`, más `/perfil` (`update_my_profile` + cambio propio de contraseña). | Aplicar `00014`–`00015` en staging + `VAL-01`. |
| **`GAP-05`** | `HIGH` | **Preservado — Resuelto en Fase 3.17** | Pagos mixtos completos en `createDeliveryNoteAction`, `DeliveryNoteForm.tsx` y `@kora/domain/mixed-payments.ts` ([`gap-05-mixed-payments-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-05-mixed-payments-report.md)), reforzado con el mapeo de errores `GAP-09`. | Sin migración nueva; pendiente `VAL-01`. |
| **`GAP-06`** | `HIGH` | **Resuelto en código y pruebas locales** | `getCashRegisterSessionSummary` (`packages/db/src/queries/cash-register.ts`) alineado con `public.close_cash_register` (`00001:1502-1670`): conserva `sale_payment` aunque `is_voided = true`, excluye `customer_credit_payment`, descuenta vueltos (incluyendo anuladas) y descuenta `delivery_note_refunds`. | Sin migración nueva; pendiente `VAL-01`. |
| **`GAP-07`** | `MEDIUM` | **Resuelto en código y migración local (`00013`)** | RPC `public.platform_set_tenant_active(p_tenant_id, p_is_active, p_reason)` restringido a `is_platform_admin()` (`42501`), audita en `platform_audit_logs`; `setPlatformTenantActive`, `setPlatformTenantActiveAction`, `PATCH /api/platform/tenants` (auth-first) y `TenantActiveForm` en `/platform/tenants`. | Aplicar `00013` en staging + `VAL-01`. |
| **`GAP-08`** | `MEDIUM` | **Resuelto en código y pruebas locales** | `getAuditLogs` con filtros (`from`, `to`, `actorId`, `action`, `entityType`), paginación exacta en servidor y orden estable (`created_at DESC, id DESC`); `GET /api/audit-logs` (`owner`/`admin`, auth-first) y `/bitacora`. | Sin migración nueva; pendiente `VAL-01`. |
| **`GAP-09`** | `MEDIUM` | **Resuelto en código y pruebas locales** | `mapSupabaseError` en `backend-error.ts` traduce `K0001`–`K0004`, `23514` (`max_users`), `42501`, `23505`, `23503` y `P0001` seguros sin filtrar detalles internos SQL; `requireTenantFeature` (`checkTenantFeature`) en `authorize.ts` preservando `allowInactiveSubscription: true` en operaciones correctivas. | Sin migración nueva; pendiente `VAL-01`. |

---

## 2. Migraciones nuevas generadas (5 migraciones exclusivamente locales)

Las migraciones `00001`–`00010` **no fueron modificadas** y se encuentran aplicadas y verificadas únicamente en staging (`cnezjenbqwmljvnndjhx`). Existen **5 nuevas migraciones locales** en `supabase/migrations/` pendientes de revisión final y autorización antes de aplicarse en staging:

| Archivo | GAP | Objetos creados / modificados | Backfill requerido | Dependencias de despliegue |
| --- | --- | --- | --- | --- |
| [`supabase/migrations/00011_add_product_categories.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00011_add_product_categories.sql) | `GAP-01` | Tabla `public.product_categories`, índice único por `(tenant_id, lower(btrim(name)))`, columna `products.category_id`, FK compuesta `(tenant_id, category_id) ON DELETE RESTRICT`, RLS `SELECT TO authenticated`, RPCs `create_product_category`, `update_product_category`, `delete_product_category`; `DROP FUNCTION` de firmas previas de `create_product`/`update_product` y recreación con `p_category_id uuid DEFAULT NULL`. | **Ninguno** (`category_id` es `NULL` por defecto). | Requiere `00001`–`00010`. |
| [`supabase/migrations/00012_add_commercial_reports_rpc.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00012_add_commercial_reports_rpc.sql) | `GAP-02` | Índice `idx_delivery_note_refunds_tenant_created` y función `STABLE SECURITY DEFINER` `public.get_commercial_report(uuid, timestamptz, timestamptz, integer)`. | **Ninguno**. | Requiere `00001`–`00010`. |
| [`supabase/migrations/00013_add_platform_set_tenant_active.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00013_add_platform_set_tenant_active.sql) | `GAP-07` | Función `SECURITY DEFINER` `public.platform_set_tenant_active(uuid, boolean, text)`. | **Ninguno**. | Requiere `00001`–`00010`. |
| [`supabase/migrations/00014_add_tenant_invitations.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00014_add_tenant_invitations.sql) | `GAP-04` | Tablas `public.tenant_invitations` (`delivery_channel`, `activation_mode`, `token_hash` excluido de `GRANT SELECT`) y `public.activation_rate_limits` (deny-all), helpers privados `_normalize_activation_code` y `_consume_activation_rate_limit`, códigos de 160 bits íntegros (`extensions.gen_random_bytes(20)`), y 6 RPCs `SECURITY DEFINER`: `create_tenant_invitation`, `inspect_tenant_invitation(text, uuid, text)` (sin leer `auth.users`), `get_my_invitation_activation_status(text, uuid)` (`STABLE`, solo `authenticated`), `revoke_tenant_invitation`, `accept_tenant_invitation` (idempotente y con rate limiting `K0004`) y `reject_tenant_invitation` (lock order `tenants -> tenant_invitations`). | **Ninguno** (tablas nuevas vacías). | Requiere `00001`–`00010` y extensión `pgcrypto` en `extensions`. |
| [`supabase/migrations/00015_add_update_my_profile_rpc.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00015_add_update_my_profile_rpc.sql) | `GAP-04` (Perfil) | Función `SECURITY DEFINER` `public.update_my_profile(p_full_name text)` con `EXECUTE` exclusivo para `authenticated`. | **Ninguno**. | Requiere `00001`–`00010`. |

---

## 3. Archivos creados y modificados (Fases 3.17–3.19)

### 3.1 Migraciones y tipos generados
| Acción | Archivo | Propósito |
| --- | --- | --- |
| **Creado** | [`supabase/migrations/00011_add_product_categories.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00011_add_product_categories.sql) | Esquema, RLS y RPCs de categorías de productos (`GAP-01`). |
| **Creado** | [`supabase/migrations/00012_add_commercial_reports_rpc.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00012_add_commercial_reports_rpc.sql) | Índice y RPC `get_commercial_report` (`GAP-02`). |
| **Creado** | [`supabase/migrations/00013_add_platform_set_tenant_active.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00013_add_platform_set_tenant_active.sql) | RPC `platform_set_tenant_active` (`GAP-07`). |
| **Creado** | [`supabase/migrations/00014_add_tenant_invitations.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00014_add_tenant_invitations.sql) | Esquema de activaciones sin correo, rate limiting distribuido y 6 RPCs (`GAP-04`). |
| **Creado** | [`supabase/migrations/00015_add_update_my_profile_rpc.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00015_add_update_my_profile_rpc.sql) | RPC `update_my_profile` para nombre propio (`GAP-04` / Perfil). |
| **Modificado** | [`supabase/database.types.generated.ts`](file:///J:/Mis%20proyectos/kora/supabase/database.types.generated.ts) | Tipos de tablas y firmas de RPCs de `00011`–`00015`. |

### 3.2 Capa de datos (`packages/db`)
| Acción | Archivo | Propósito |
| --- | --- | --- |
| **Modificado** | [`packages/db/src/types/database.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/types/database.ts) | Exportación de `ProductCategoryRow`. |
| **Modificado** | [`packages/db/src/queries/cash-register.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts) | `getCashRegisterSessionSummary` alineado con `close_cash_register` SQL (`GAP-06`). |
| **Modificado** | [`packages/db/src/queries/tenants.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts) | Wrappers `updateTenantSettings` (`GAP-03`) y `updateMyProfile` (`GAP-04` / Perfil). |
| **Modificado** | [`packages/db/src/queries/inventory.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/inventory.ts) | CRUD de categorías y `categoryId` en `getProducts`/`createProduct`/`updateProduct` (`GAP-01`). |
| **Creado** | [`packages/db/src/queries/reports.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/reports.ts) | `getCommercialReport` + helper determinista `buildCommercialReportFromRows` (`GAP-02`). |
| **Modificado** | [`packages/db/src/index.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/index.ts) | Re-exportación de `queries/reports.ts`. |
| **Modificado** | [`packages/db/src/queries/platform.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/platform.ts) | Wrapper `setPlatformTenantActive` (`GAP-07`). |
| **Modificado** | [`packages/db/src/queries/audit-logs.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/audit-logs.ts) | Filtros, paginación exacta en servidor y orden determinista (`GAP-08`). |
| **Modificado** | [`packages/db/src/queries/members.ts`](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/members.ts) | Consultas y RPCs de activaciones (`getTenantInvitations`, `getMyPendingInvitations`, `createTenantInvitation`, `inspectTenantInvitation`, `getMyInvitationActivationStatus`, `revokeTenantInvitation`, `acceptTenantInvitation`, `rejectTenantInvitation`) excluyendo siempre `token_hash` (`GAP-04`). |
| **Modificado** | [`packages/db/test/services.test.mjs`](file:///J:/Mis%20proyectos/kora/packages/db/test/services.test.mjs) | Pruebas unitarias de contrato para todos los nuevos wrappers (`21/21`). |

### 3.3 Aplicación web (`apps/web`)
| Acción | Archivo | Propósito |
| --- | --- | --- |
| **Modificado** | [`apps/web/src/middleware.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/middleware.ts) | Habilita acceso a `/activar-acceso` y `/invitations/accept` con y sin sesión (`GAP-04`). |
| **Modificado** | [`apps/web/src/lib/errors/backend-error.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/errors/backend-error.ts) | `mapSupabaseError` para `K0001`–`K0004`, `23514`, `42501`, `23505`, `23503` y `P0001` seguros (`GAP-09`, `GAP-04`). |
| **Modificado** | [`apps/web/src/lib/permissions/authorize.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/permissions/authorize.ts) | `requireTenantFeature` (`checkTenantFeature`) y opción `featureKey` (`GAP-09`). |
| **Creado** | [`apps/web/src/lib/supabase/auth-admin.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/supabase/auth-admin.ts) | Cápsula exclusivamente servidor para `auth.admin.createUser` / `deleteUser` con límite `next/headers` y `assertServerOnly()` (`GAP-04`). |
| **Creado** | [`apps/web/src/lib/security/rate-limit.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/security/rate-limit.ts) | `hashClientIpKey` (SHA-256) para alimentar el rate limiter distribuido en PostgreSQL (`GAP-04`). |
| **Creado** | [`apps/web/src/lib/invitations/activation-code.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-code.ts) | Normalización, validación estricta 160-bit Base32, ruta limpia `/activar-acceso` y política de contraseñas (`GAP-04`). |
| **Creado** | [`apps/web/src/lib/invitations/activation-service.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-service.ts) | Orquestador servidor de inspección, activación nuevo/existente, recuperación post-error de red, idempotencia y compensación segura (`GAP-04`). |
| **Modificado** | [`apps/web/src/app/(dashboard)/layout.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/layout.tsx) | Enlaces laterales `/reportes`, `/equipo`, `/configuracion` y `/perfil`. |
| **Creado** | [`apps/web/src/app/actions/tenant-settings.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/tenant-settings.ts) | `updateTenantSettingsAction` (`GAP-03`). |
| **Creado** | [`apps/web/src/app/actions/activation.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/activation.ts) | `inspectActivationCodeAction`, `activateNewUserAction`, `activateExistingUserAction` (`GAP-04`). |
| **Creado** | [`apps/web/src/app/actions/profile.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/profile.ts) | `updateMyProfileAction`, `changeMyPasswordAction` (`GAP-04` / Perfil). |
| **Modificado** | `apps/web/src/app/actions/` (`inventory.ts`, `sales.ts`, `cash-register.ts`, `customers.ts`, `suppliers.ts`, `rates.ts`, `platform.ts`, `members.ts`) | Integración de `GAP-01`, `GAP-04`, `GAP-07`, `GAP-09` y patrón auth-first preservando `GAP-05` e `ISO-01`. |
| **Creado / Modificado** | [`/api/reports/commercial`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/reports/commercial/route.ts), [`/api/audit-logs`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/audit-logs/route.ts), [`/api/platform/tenants`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/platform/tenants/route.ts) | Endpoints `GET` de reportes y bitácora y `PATCH` de activación global de tenants (todos auth-first). |
| **Creado / Modificado** | Pantallas UI: `/configuracion`, `/inventario` (+ `CategoryManager`), `/reportes`, `/bitacora`, `/equipo`, `/activar-acceso`, `/perfil`, `/invitations/accept` (redirección limpia), `/login` y `/platform/tenants` | Integración funcional de todos los flujos cerrados sin secretos en URL. |
| **Creado / Modificado** | [`apps/web/test/_harness.mjs`](file:///J:/Mis%20proyectos/kora/apps/web/test/_harness.mjs), [`apps/web/test/backend-closure-gaps.test.mjs`](file:///J:/Mis%20proyectos/kora/apps/web/test/backend-closure-gaps.test.mjs), [`apps/web/test/gap04-no-email-activation.test.mjs`](file:///J:/Mis%20proyectos/kora/apps/web/test/gap04-no-email-activation.test.mjs) | Pruebas unitarias, mocks y auditoría estática SQL/cliente. |

---

## 4. Decisiones arquitectónicas y seguridad

1. **Consistencia contable de caja (`GAP-06`):** `getCashRegisterSessionSummary` reproduce el cálculo exacto de `public.close_cash_register` sin divergir ante ventas anuladas o reembolsos.
2. **Integridad multi-tenant en categorías (`GAP-01`):** FK compuesta `(tenant_id, category_id) ON DELETE RESTRICT` impide referencias cruzadas entre tenants y borrado de categorías en uso.
3. **Agregación de reportes en PostgreSQL (`GAP-02`):** `get_commercial_report` evita el límite de 1,000 filas de PostgREST y separa `gross_completed_sales_usd`, `voided_sales_usd`, `refunds_usd` y `cash_net_inflow_usd` sin doble descuento.
4. **Separación estado de negocio vs. suscripción (`GAP-07`):** `platform_set_tenant_active` solo modifica `tenants.is_active` y registra auditoría global.
5. **Onboarding sin correo seguro (`GAP-04`, consolidado en Fase 3.19):**
   - `service_role` mantiene **0 privilegios en `public`**. `SUPABASE_SERVICE_ROLE_KEY` se usa exclusivamente en servidor dentro de `auth-admin.ts` para GoTrue `auth.admin.createUser` / `deleteUser` (0 `INSERT INTO auth.users`).
   - Códigos de **160 bits íntegros** (`extensions.gen_random_bytes(20)`), solo `token_hash` SHA-256 persistido y excluido de `GRANT SELECT`, cero secretos en URLs (`/activar-acceso`), y rate limiting distribuido en PostgreSQL (`public.activation_rate_limits` deny-all).
   - `anon` mantiene **0 grants de tablas y 0 grants de mutación de negocio**; únicamente `EXECUTE` en `inspect_tenant_invitation(text, uuid, text)`, que nunca lee `auth.users`.
   - Recuperación segura post-error de red mediante `get_my_invitation_activation_status` e idempotencia en `accept_tenant_invitation` (nunca elimina un usuario cuya membresía ya se confirmó ni en estado indeterminado).
6. **Errores y entitlements (`GAP-09`):** `mapSupabaseError` oculta detalles internos SQL y `authorize.ts` preserva `allowInactiveSubscription: true` en operaciones correctivas (`void`, `refund`, `close_cash_register`).

---

## 5. Resultados consolidados de pruebas y validaciones locales (Fase 3.19)

| Comando | Resultado | Evidencia exacta más reciente |
| --- | --- | --- |
| `pnpm --filter @kora/domain test` | **`PASS`** (exit `0`) | `7 / 7` pruebas aprobadas, `0` fallos. |
| `pnpm --filter @kora/db test` | **`PASS`** (exit `0`) | `21 / 21` pruebas aprobadas, `0` fallos. |
| `pnpm --filter web test` | **`PASS`** (exit `0`) | `59 / 59` pruebas aprobadas, `0` fallos *(nota: ejecuciones anteriores de Fases 3.17 y 3.18 reportaron `48 / 48` y `61 / 61` respectivamente; corresponden a ejecuciones de fases distintas)*. |
| `pnpm -r run check-types` | **`PASS`** (exit `0`) | `3 / 3` paquetes sin errores (`@kora/domain`, `@kora/db`, `web`). |
| `pnpm --filter web build` | **`PASS`** (exit `0`) | Next.js `15.5.29`, compilación en `14.9s`, `34 / 34` rutas generadas (`Middleware 95.9 kB`). |

---

## 6. Pendientes y bloqueos actuales

1. **Revisión final y aplicación autorizada de `00011`–`00015` en `kora-pos-staging` (`cnezjenbqwmljvnndjhx`):** las 5 migraciones existen solo en local y deben revisarse y aplicarse con autorización explícita, seguidas de re-auditoría de catálogo, privilegios y `Supabase Security Advisors`.
2. **Validación integral en vivo en staging (`VAL-01`):** pruebas autenticadas E2E reales contra PostgreSQL `17.12` y GoTrue (aislamiento Tenant A vs. Tenant B con JWTs reales, mutaciones `/platform`, operaciones POS, flujo real de `GAP-04`, concurrencia de RPCs y prueba `ROLLBACK` de `00002`).
3. **Consolidación Git:** cambios locales de las fases recientes pendientes de revisión y commit por el propietario en `master`.
4. *(Histórico — **RESUELTO** en Fases 3.18–3.19)* El antiguo bloqueo de Fase 3.17 sobre la entrega de invitaciones por correo / SMTP fue resuelto mediante el rediseño de códigos de activación sin correo (`/equipo` + `/activar-acceso` + `/perfil`).

---

## 7. Diferencias entre validación local y validación real en staging

| Dimensión | Validado localmente (Fases 3.17–3.19) | Pendiente de validar en vivo en `kora-pos-staging` (`VAL-01`) |
| --- | --- | --- |
| **Motor PostgreSQL (`17.12`)** | Auditoría estática de `00011`–`00015` (sintaxis, firmas, `search_path`, `REVOKE`/`GRANT`, RLS, `gen_random_bytes(20)`). | Ejecución real de `00011`–`00015`, FK compuestas, `activation_rate_limits` y `extensions.digest`. |
| **Supabase Auth (`GoTrue`)** | Gateway `auth-admin` y `signInWithPassword`/`updateUser` simulados en tests. | Ejecución real de `auth.admin.createUser`, `deleteUser` de compensación, `handle_new_user()` y `/perfil`. |
| **RLS, JWTs y PostgREST** | Mocks de cliente Supabase en `@kora/db` (`21/21`) y `apps/web` (`59/59`). | Evaluación real con JWTs de `owner`, `admin`, `cajero`, `almacen`, `platform_admin` y empleado invitado (Tenant A vs. Tenant B). |
| **Concurrencia y bloqueos** | Simulación de concurrencia y revisión de orden `FOR UPDATE`. | Pruebas concurrentes reales en PostgreSQL (última plaza `max_users`, ventas, caja e invitaciones). |
| **Advisors de seguridad** | No aplicable localmente. | Ejecución de `Supabase Security Advisors` en staging tras aplicar `00011`–`00015`. |
