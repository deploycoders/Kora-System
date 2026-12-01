# Kora POS — Fase 3.7: Auditoría integral, estabilización de BD y cierre del backend

**Fecha:** 2026-11-30  
**Repositorio:** `J:\Mis proyectos\kora`  
**Stack auditado:** Next.js 15.5.29 · TypeScript · Supabase / PostgreSQL 17.12 · `@supabase/ssr` / `@supabase/supabase-js` · pnpm + Turborepo (`apps/web`, `packages/db`, `packages/domain`).  
**Proyectos Supabase (sin conexión durante esta fase):** Producción `fbcbdbsmvufgucptdmna` · Staging `cnezjenbqwmljvnndjhx`.

---

## 1. Resumen ejecutivo

Se completó la auditoría integral de las ocho migraciones SQL (`00001`–`00008`), de toda la capa de acceso a datos (`packages/db`), del dominio (`packages/domain`) y del backend de `apps/web` (`middleware.ts`, `lib/*`, `app/api/**` y `app/actions/*`).

### Conclusiones principales
- **Base de datos (`00001`–`00008`):** las ocho migraciones son estructuralmente coherentes, cumplen el plan consolidado [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md), mantienen intacto [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql) y pasan **23 / 23** comprobaciones estáticas.
- **Permisos directos de `authenticated` en `00003`:** confirmado con **0 excepciones** que la aplicación realiza **0 escrituras directas** (`.insert()`, `.update()`, `.delete()`, `.upsert()`) contra Supabase; el **100 % de las mutaciones** pasa por funciones RPC `SECURITY DEFINER`, y el **100 % de las lecturas** apunta a las 20 tablas y 6 vistas con `GRANT SELECT TO authenticated`.
- **Correcciones aplicadas en backend (Fase D):** se corrigieron **12 archivos de backend/tests** (sin tocar migraciones ni componentes visuales del frontend), resolviendo incompatibilidades críticas reales:
  1. Contrato de métodos/monedas en `sales.ts` y `packages/db` alineado al contrato real de PostgreSQL (`cash_usd`/`USD`, `cash_bs`/`BS`, `pago_movil`/`BS`, `transfer_bs`/`BS`, `usdt`/`USDT`).
  2. Autorización y suscripción en operaciones correctivas: `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` restringidas a `['owner', 'admin']`; `closeCashRegisterAction`, `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` habilitadas con `{ allowInactiveSubscription: true }` en `resolveTenantContext` para no bloquear cierre de caja ni anulaciones/devoluciones cuando la suscripción esté vencida o suspendida (manteniendo siempre `tenants.is_active = true`, membresía activa y rol válido).
  3. Autorización y contrato en `rates.ts` (`['owner', 'admin', 'cajero']`, excluyendo `almacen`; validación estricta `bcv_usd | euro | usdt`), `inventory.ts` (`quantity_decimals` `0..4`; `adjustment` con signo; validación estricta de `is_active`), `members.ts` (`toBackendError` y protección contra auto-cambio de rol), y esquemas Zod de `platform.ts` / `/api/platform/*`.
  4. Eliminación del wrapper muerto `getTenantEffectiveEntitlements()` (que invocaba la función privada `_get_tenant_effective_entitlements`).
- **Hallazgo BLOQUEANTE nuevo descubierto en RLS de plataforma global:** `public.tenants` solo posee la política `tenants_select_member` (`USING (public.is_tenant_member(id))`) y **omite `public.is_platform_admin()`**, a diferencia de `plans`, `plan_billing_options`, `tenant_subscriptions` y `platform_audit_logs`. Un `platform_admin` sin membresía en los negocios no puede listarlos en `/platform`, `/platform/tenants`, `/platform/subscriptions` ni `GET /api/platform/tenants`. Al requerir un cambio de diseño fuera del alcance cerrado de `00004` (21 políticas sin alterar `USING`), se documenta como **BLOQUEANTE** proponiendo una migración dedicada `00009` previa aprobación.

---

## 2. Estado de las ocho migraciones (`00001`–`00008`)

| Migración | Estado estático | Verificación contra plan y auditorías | Observaciones |
|---|---|---|---|
| [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql) | **Intacta (202 465 B)** | Paridad 1:1 con producción (`21` tablas, `6` vistas, `49` funciones, `8` triggers, `73` índices, `22` políticas) | Pendiente ejecución real y `list_extensions` en staging (ADV-03/ADV-04). |
| [00002_harden_default_privileges.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00002_harden_default_privileges.sql) | **PASS estático** | 3 revocaciones globales (`FUNCTIONS`, `TABLES`, `SEQUENCES`) + 3 en `IN SCHEMA public` para `postgres`; no toca `supabase_admin` ni objetos existentes | Pendiente prueba transaccional `ROLLBACK` en staging. |
| [00003_cleanup_residual_grants_and_rates_view.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00003_cleanup_residual_grants_and_rates_view.sql) | **PASS estático** | `REVOKE ALL` para `service_role` y `anon` en `public` (21 tablas, 6 vistas, 49 funciones); `SELECT` a `authenticated` en 20 tablas + 6 vistas (`platform_admins` en deny-all; `v_latest_exchange_rates` solo `SELECT`); no toca `auth`/`storage` | Confirmado compatible al 100 % con todos los servicios del backend. |
| [00004_normalize_rls_policies_to_authenticated.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00004_normalize_rls_policies_to_authenticated.sql) | **PASS estático** | `DROP POLICY IF EXISTS profiles_update_own` + `15 ALTER POLICY ... TO authenticated`; preserva expresiones `USING`/`WITH CHECK` literales; resultado = **21 políticas** `TO authenticated` | No se alteró para respetar alcance aprobado; el hueco RLS de `platform_admin` sobre `public.tenants` se deriva a propuesta `00009`. |
| [00005_revoke_unused_register_customer_payment.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00005_revoke_unused_register_customer_payment.sql) | **PASS estático** | Conserva definición y revoca `EXECUTE` a `PUBLIC`, `anon`, `authenticated`, `service_role` | Confirmados **0** consumidores en todo el repositorio. |
| [00006_harden_void_refund_and_cash_close_rpcs.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00006_harden_void_refund_and_cash_close_rpcs.sql) | **PASS estático** | Respeta Opción 1 del lock graph (`delivery_notes → products (ORDER BY product_id) → tenants FOR SHARE` en `void_delivery_note`; MVCC temprano sin lock de `tenants` en `register_delivery_note_refund`; `close_cash_register` y `create_delivery_note` intactas) | No elimina el backlog preexistente multi-producto en `create_delivery_note`. |
| [00007_harden_tenant_active_state.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00007_harden_tenant_active_state.sql) | **PASS estático** | Añade `is_active = true` en `add_tenant_member`, `set_tenant_member_active`, `update_tenant_member_role` y `tenant_has_feature`; no toca `platform_*` ni `close_cash_register`; 0 grants nuevos a helpers privados | Callers de `tenant_has_feature`: 0 en SQL; `checkTenantFeature` (0 usos en `apps/web`). |
| [00008_selective_fk_indexes.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00008_selective_fk_indexes.sql) | **PASS estático** | Crea únicamente `idx_tenant_subscriptions_billing_option_id` y `idx_audit_logs_actor_id` (`CREATE INDEX IF NOT EXISTS ... USING btree`) | 0 duplicados frente a los 73 índices de `00001` (total final: `75`). |

---

## 3. Auditoría de privilegios y RLS

### 3.1 Verificación crítica de permisos directos de `authenticated` frente a `00003`

Se inspeccionaron recursivamente todas las llamadas `.insert(`, `.update(`, `.delete(`, `.upsert(`, `.from(` y `.rpc(` en `apps/web/src`, `packages/db/src` y `packages/domain/src`:

- **Escrituras directas sobre tablas/vistas:** **0** en todo el repositorio (la única aparición de `.delete(` es `cookieStore.delete(TENANT_COOKIE_NAME)` en [auth.ts:67](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/auth.ts#L67)).
- **Consultas de lectura (`.from(...)`):** todas las 41 llamadas en `packages/db/src/queries/*.ts` leen exclusivamente de las **20 tablas** y **6 vistas** que conservan `GRANT SELECT TO authenticated` en `00003`. Ningún módulo consulta `public.platform_admins` directamente.
- **Funciones RPC invocadas (`.rpc(...)`):** las 33 llamadas activas en `packages/db/src/queries/*.ts` (tras eliminar `getTenantEffectiveEntitlements`) invocan exclusivamente funciones que conservan `GRANT EXECUTE TO authenticated` tras `00003`–`00007`.
- **Conclusión sobre `00003`:** revocar DML directo y privilegios residuales de `authenticated`, `anon` y `service_role` **no bloquea ninguna operación legítima** de caja, ventas, inventario, clientes, proveedores, tasas, miembros ni RPCs de plataforma.

### 3.2 Hallazgo crítico de RLS: `public.tenants` para `platform_admin`

| Tabla consultada por `/platform` | Política RLS actual en `00001`/`00004` | ¿Accesible por `platform_admin` sin membresía? |
|---|---|---|
| `public.plans` | `plans_select_platform_admin` (`public.is_platform_admin()`) | Sí |
| `public.plan_billing_options` | `plan_billing_options_select_platform_admin` (`public.is_platform_admin()`) | Sí |
| `public.platform_audit_logs` | `platform_audit_select_admin` (`public.is_platform_admin()`) | Sí |
| `public.tenant_subscriptions` | `subscriptions_select_authorized` (`public.is_platform_admin() OR has_tenant_role(...)`) | Sí |
| **`public.tenants`** | **`tenants_select_member` (`public.is_tenant_member(id)`)** | **NO (BLOQUEANTE)** |

**Impacto real:** `getPlatformTenants()` ([packages/db/src/queries/platform.ts:223-249](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/platform.ts#L223-L249)), consumido por `/platform`, `/platform/tenants`, `/platform/subscriptions` y `GET /api/platform/tenants`, recibirá **0 filas** para negocios donde el `platform_admin` no sea miembro en `tenant_memberships` (incluidos los negocios recién creados por `platform_create_tenant`).  
**Solución recomendada (pendiente aprobación, sin crear todavía):** añadir una migración dedicada `00009_allow_platform_admin_select_tenants.sql` con:
```sql
CREATE POLICY tenants_select_platform_admin
  ON public.tenants
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());
```

---

## 4. Auditoría de RPC

- **Total en `00001`:** 49 funciones (`48 SECURITY DEFINER` con `SET search_path TO 'pg_catalog', 'public'`, `1 SECURITY INVOKER` `IMMUTABLE` con `SET search_path TO 'pg_catalog'`).
- **Ejecutables por `authenticated` tras `00005`:** **36 funciones** (10 `platform_*` + `is_platform_admin` + 22 RPCs de negocio/miembros/caja/tasas + 3 helpers `is_tenant_member`, `has_tenant_role`, `tenant_has_feature`).
- **Privadas / revocadas tras `00005`:** **13 funciones** (`_get_tenant_effective_entitlements`, `assert_tenant_feature_access`, `jsonb_object_length`, `next_delivery_note_number`, `create_tenant`, 7 funciones de trigger y `register_customer_payment`).
- **Consumidores de `register_customer_payment`:** **0** en todo el código fuente y tests.
- **Consumidores de `_get_tenant_effective_entitlements`:** solo internos SQL (`assert_tenant_feature_access`, `tenant_has_feature`, `add_tenant_member`, `set_tenant_member_active`); el wrapper TypeScript sin uso `getTenantEffectiveEntitlements()` fue eliminado en Fase D.
- **Coherencia de `00006` y `00007`:** firmas, retornos, auditoría y permisos verificados 1:1 contra `00001`.

---

## 5. Auditoría de autenticación y autorización

- **Login / Logout ([apps/web/src/app/actions/auth.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/auth.ts)):** usa `supabase.auth.signInWithPassword` y `signOut`, elimina cookie `kora_tenant_id` al cerrar sesión, redirige a `/platform` si `isPlatformAdmin` es verdadero sin exigir selección de tenant, y valida `resolveTenantContext` en `selectTenantAction` antes de emitir la cookie.
- **Validación de sesión ([apps/web/src/lib/auth/session.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/auth/session.ts) y [apps/web/src/middleware.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/middleware.ts)):** usa `supabase.auth.getUser()` (revalidado contra Supabase Auth, no confía en cookies sin verificar). Cookie `kora_tenant_id` con `httpOnly: true`, `sameSite: 'lax'` y `secure: process.env.NODE_ENV === 'production'`.
- **Autorización por capas ([apps/web/src/lib/permissions/authorize.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/permissions/authorize.ts)):**
  - `requirePlatformAdmin`: exige usuario autenticado + RPC `is_platform_admin()`. Todas las rutas `/api/platform/*`, `platform/layout.tsx` y las 10 Server Actions de `actions/platform.ts` la invocan.
  - `requireTenantMember` / `requireTenantRole`: resuelven el tenant contra `tenant_memberships` y `tenants` del usuario autenticado (nunca confían ciegamente en el `tenantId` de cookie o payload).
- **Defectos de autorización corregidos en Fase D:**
  - `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` permitían `cajero` en la acción antes de fallar en SQL → restringidas a `['owner', 'admin']`.
  - `createExchangeRateAction` usaba `requireTenantMember` (permitía `almacen`) → restringida a `['owner', 'admin', 'cajero']`.
  - `updateTenantMemberRoleAction` no bloqueaba auto-modificación antes del RPC → añadida comprobación `target.user_id === context.userId`.
  - `resolveManagementContext` en `members.ts` exponía `error.message` crudo → normalizado con `toBackendError(error)`.
- **Observación menor en `middleware.ts`:** las rutas `/api/*` se excluyen correctamente de redirecciones HTML (cada Route Handler valida su propia sesión/rol y devuelve JSON `401`/`403`), y las rutas `/platform` nunca exigen cookie `kora_tenant_id`.

---

## 6. Auditoría multi-tenant

- Todas las consultas en `packages/db/src/queries/*.ts` filtran explícitamente por `.eq('tenant_id', tenantId)` además de estar protegidas por RLS en PostgreSQL.
- Ninguna Server Action ni API Route acepta un `tenant_id` arbitrario sin validarlo contra `getUserMembershipInTenant(client, user.id, tenantId)`.
- El cambio de tenant (`POST /api/select-tenant`, `PUT /api/tenant-context`, `selectTenantAction`) valida membresía activa, tenant activo y suscripción antes de actualizar la cookie, impidiendo elevación de privilegios.
- **Ajuste crítico realizado en [apps/web/src/lib/tenant/context.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/tenant/context.ts):** se añadió `TenantContextOptions { allowInactiveSubscription?: boolean }` (por defecto `false`) para que las operaciones correctivas (`closeCashRegisterAction`, `voidDeliveryNoteAction`, `registerDeliveryNoteRefundAction`) no sean bloqueadas por `SUBSCRIPTION_INACTIVE` cuando la suscripción expire o se suspenda, manteniendo siempre las comprobaciones de usuario autenticado, membresía activa, `tenants.is_active = true` y rol autorizado.
- **Limitación conocida de `resolveTenantContext` para `cajero`/`almacen`:** por RLS de `tenant_subscriptions` (`owner`/`admin` + `platform_admin`), `getTenantCurrentSubscription` devuelve `null` para `cajero`/`almacen`, por lo que el bloqueo por suscripción vencida/suspendida en operaciones normales para esos roles recae en `assert_tenant_feature_access` en PostgreSQL (seguro en DB; solo conviene tenerlo presente al diseñar avisos en el frontend).

---

## 7. Auditoría de cada módulo de negocio

| Módulo | Estado backend | Hallazgos y correcciones aplicadas |
|---|---|---|
| **Administración global (`/platform`, `/api/platform/*`, `actions/platform.ts`)** | **Bloqueado por RLS en `public.tenants`** | Las 10 RPCs `platform_*`, `plans`, `plan_billing_options`, `tenant_subscriptions` y `platform_audit_logs` están protegidas por `is_platform_admin()` y no exigen tenant. Se endurecieron los esquemas Zod (`billingPeriod`, `currencyCode`, `newStatus`, `plan.code`). **Bloqueante:** falta política RLS `SELECT` para `platform_admin` sobre `public.tenants` (propuesta `00009`). |
| **Productos e inventario (`inventory.ts`)** | **Estable tras correcciones** | CRUD, activación/desactivación, kardex y alertas de stock usan RPCs y vistas reales. Corregidos: `quantity_decimals` a `0..4`, `adjustment` con cantidades negativas no nulas, y validación estricta de `is_active` (`'true' \| 'false'`). Permisos `['owner', 'admin', 'almacen']` alineados a SQL. |
| **Clientes y proveedores (`customers.ts`, `suppliers.ts`)** | **Estable** | Altas, ediciones, activación, búsqueda segura (`safeSearch`) y vistas de historial de compras por tenant. Roles alineados a SQL (`owner/admin/cajero` en clientes; `owner/admin/almacen` en proveedores). Los saldos de crédito no se escriben desde la app y `register_customer_payment` queda revocada en `00005`. |
| **Ventas, notas y devoluciones (`sales.ts`)** | **Estable tras correcciones** | Corregido el contrato real SQL (`cash_usd/USD`, `cash_bs/BS`, `pago_movil/BS`, `transfer_bs/BS`, `usdt/USDT`) tanto en emisión como en devolución, exigencia de tasa en `BS`, `iva_rate` `0..100`, motivos ≥ 3 caracteres, UUIDs, roles `['owner', 'admin']` y `allowInactiveSubscription: true` en anulación y devolución. *(Nota: el componente visual existente `DeliveryNoteForm.tsx` sigue enviando valores antiguos en mayúsculas y deberá actualizarse en la fase de frontend.)* |
| **Tasas de cambio y monedas (`rates.ts`, `packages/domain`)** | **Estable tras correcciones** | Lectura de `v_latest_exchange_rates` con fallback a `exchange_rates` e inserción vía `register_exchange_rate`. Corregidos: autorización (`['owner', 'admin', 'cajero']`), cookie constante y validación estricta `bcv_usd \| euro \| usdt`. *(Nota: los presets de `RateForm.tsx` envían códigos no válidos para SQL como `USD_BCV`/`EUR_BCV`/`PARALLEL` y deberán actualizarse en la fase de frontend.)* |
| **Caja (`cash-register.ts`, `cash-closures.ts`)** | **Estable tras corrección (1 observación importante)** | Apertura y cierre vía RPCs con validación de sesión abierta y roles `['owner', 'admin', 'cajero']`. Corregido: `closeCashRegisterAction` usa `allowInactiveSubscription: true` para no bloquear cierre con suscripción vencida/suspendida, y valida UUID de `session_id`. Corregido `calculateCashClosure` en `packages/domain` para tratar `USDT` 1:1 con `USD`. **Observación importante:** `getCashRegisterSessionSummary` ([cash-register.ts:115](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts#L115)) filtra `!payment.is_voided`, mientras que `close_cash_register` SQL incluye pagos originales de ventas anuladas y resta los reembolsos aparte; revisar al construir la vista previa de cierre en frontend para evitar divergencias numéricas. |
| **Equipo y miembros (`members.ts`)** | **Estable tras correcciones** | Las 5 RPCs (`get_tenant_members`, `add_tenant_member`, `update_tenant_member_role`, `set_tenant_member_active`, `transfer_tenant_ownership`) alineadas con `00007` (`tenants.is_active = true`), roles `owner`/`admin`, protección del `owner` y de auto-modificación, y `toBackendError`. |
| **Bitácora (`audit-logs.ts`)** | **Estable** | Lectura filtrada por `tenant_id` y protegida por RLS `audit_logs_select_owner_admin`. Escritura exclusivamente desde funciones `SECURITY DEFINER`. |

---

## 8. Discrepancias SQL / TypeScript encontradas

1. **Contratos de métodos de pago y monedas (CORREGIDA en backend):** `packages/db/src/types/database.ts` y `actions/sales.ts` usaban `'CASH_USD' | 'CASH_VES' | 'PAGO_MOVIL' | 'TRANSFER_VES' | 'USDT_BINANCE'` y `'VES'`, mientras PostgreSQL exige `'cash_usd' | 'cash_bs' | 'pago_movil' | 'transfer_bs' | 'usdt'` y `'USD' | 'BS' | 'USDT'` con pares estrictos. Se añadieron tipos canónicos `SqlPaymentMethod`, `SqlPaymentCurrency`, `SQL_PAYMENT_METHOD_CURRENCY` y se aplicaron en `packages/db/src/queries/sales.ts` y `apps/web/src/app/actions/sales.ts` (preservando alias legacy para no romper `@kora/domain` ni componentes visuales).
2. **Códigos de tasa de cambio (CORREGIDA en backend):** `exchange_rates_currency_code_check` exige `'bcv_usd' | 'euro' | 'usdt'`, mientras `actions/rates.ts` enviaba cualquier texto en mayúsculas y `services.test.mjs` probaba `'USD'`. Se añadió `SqlExchangeRateCode` y validación estricta en `actions/rates.ts` y `packages/db/src/queries/rates.ts`.
3. **Precisión decimal y ajustes de inventario (CORREGIDA en backend):** `products_quantity_decimals_check` limita `0..4` (la acción aceptaba `0..6`) y `register_inventory_movement` admite `p_qty` negativo en `'adjustment'` (la acción rechazaba negativos).
4. **Wrapper obsoleto sobre función privada (CORREGIDA):** `getTenantEffectiveEntitlements()` y `TenantEntitlements` invocaban `_get_tenant_effective_entitlements` (privada). Eliminados sin otorgar permisos a la función SQL privada.
5. **Esquemas Zod de plataforma más permisivos que PostgreSQL (CORREGIDA):** `billingPeriod`, `currencyCode` (3–10 chars), `newStatus` y `plan.code` alineados con los `CHECK` de `plans`, `plan_billing_options` y `tenant_subscriptions`.
6. **Cotejo de `supabase/database.types.generated.ts` vs `00001`:** coinciden exactamente las **21 tablas** y **6 vistas**; en `Functions` existen **39** entradas (las 10 ausentes respecto a las 49 de SQL son las 7 funciones de trigger, `jsonb_object_length`, y `is_platform_admin`/`is_tenant_member` —nota: `is_platform_admin` sí aparece en `database.types.generated.ts` con formato multilínea `Args: Record<PropertyKey, never>`, confirmado por `tsc --noEmit` al compilar `client.rpc('is_platform_admin')`). No se regeneraron tipos contra entornos remotos.
7. **Aliases de compatibilidad menores sin consumidores activos (NO eliminados para evitar churn):** `getInventoryItems` (`inventory.ts:100`) y `getSales` (`sales.ts:131`).
8. **Diferencia de criterio en vista previa de caja (ABIERTA — IMPORTANTE):** `getCashRegisterSessionSummary` (`!payment.is_voided`) vs `close_cash_register` SQL (incluye pagos de ventas anuladas y descuenta `delivery_note_refunds`).
9. **Test de dominio desacoplado (ABIERTA — MENOR):** `packages/domain/test/run-tests.mjs` duplica internamente `calculatePaymentBreakdown` en lugar de importar `packages/domain/src/mixed-payments.ts`.

---

## 9. Correcciones realizadas (Fase D)

Todas las correcciones se aplicaron exclusivamente en backend y tests de backend (**0 cambios** en migraciones SQL `00001`–`00008`, **0 cambios** en páginas/componentes visuales de frontend):

| Archivo | Descripción exacta del cambio |
|---|---|
| [packages/db/src/types/database.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/types/database.ts) | Añadidos contratos canónicos SQL (`SQL_PAYMENT_METHODS`, `SqlPaymentMethod`, `SQL_PAYMENT_CURRENCIES`, `SqlPaymentCurrency`, `SQL_PAYMENT_METHOD_CURRENCY`, `SQL_EXCHANGE_RATE_CODES`, `SqlExchangeRateCode`). |
| [packages/db/src/queries/tenants.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts) | Eliminados el wrapper sin uso `getTenantEffectiveEntitlements()` y el tipo `TenantEntitlements`. |
| [packages/db/src/queries/sales.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/sales.ts) | Tipados `DeliveryNotePaymentInput` y `RegisterDeliveryNoteRefundInput` con `SqlPaymentMethod` y `SqlPaymentCurrency`. |
| [packages/db/src/queries/rates.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/rates.ts) | Tipado `currencyCode` de `registerExchangeRate` como `SqlExchangeRateCode`. |
| [packages/db/test/services.test.mjs](file:///J:/Mis%20proyectos/kora/packages/db/test/services.test.mjs) | Retirada la prueba del wrapper eliminado y alineados los casos de prueba a `'bcv_usd'` y `'cash_usd'`. |
| [packages/domain/src/cash-closure.ts](file:///J:/Mis%20proyectos/kora/packages/domain/src/cash-closure.ts) | Tratamiento equivalente 1:1 para `USD` y `USDT` en `calculateCashClosure`, coherente con `close_cash_register`. |
| [apps/web/src/lib/tenant/context.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/tenant/context.ts) | Añadida opción `TenantContextOptions { allowInactiveSubscription?: boolean }` a `resolveTenantContext` (por defecto `false`). |
| [apps/web/src/lib/permissions/authorize.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/permissions/authorize.ts) | Propagada `TenantContextOptions` en `requireTenantMember` y `requireTenantRole`. |
| [apps/web/src/app/actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts) | Aplicado contrato SQL real de métodos/monedas y pares válidos en emisión y devolución; tasa obligatoria en `BS`; `ivaRate` `0..100`; UUIDs y motivos ≥ 3 caracteres; roles `['owner', 'admin']` y `allowInactiveSubscription: true` en `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction`. |
| [apps/web/src/app/actions/cash-register.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/cash-register.ts) | Habilitado `allowInactiveSubscription: true` únicamente en `closeCashRegisterAction` y validación UUID de `session_id`. |
| [apps/web/src/app/actions/rates.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/rates.ts) | Corregida autorización a `requireTenantRole(['owner', 'admin', 'cajero'])`, uso de `TENANT_COOKIE_NAME` y validación estricta `bcv_usd \| euro \| usdt`. |
| [apps/web/src/app/actions/inventory.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/inventory.ts) | Rango `quantity_decimals` corregido a `0..4`, soporte a `qty` negativo no nulo en `'adjustment'` y validación estricta de `is_active` (`'true' \| 'false'`). |
| [apps/web/src/app/actions/members.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/members.ts) | Normalización de errores vía `toBackendError` en `resolveManagementContext` y bloqueo de auto-edición de rol en `updateTenantMemberRoleAction`. |
| [apps/web/src/app/actions/platform.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/platform.ts), [billing-options/route.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/platform/billing-options/route.ts), [plans/route.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/platform/plans/route.ts), [subscriptions/route.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/platform/subscriptions/route.ts) | Alineación de esquemas Zod con los `CHECK` reales de PostgreSQL (`billingPeriod`, `currencyCode`, `newStatus`, `plan.code`). |

---

## 10. Tests ejecutados y resultados reales

Scripts verificados en los `package.json`: raíz (`build`, `dev`, `lint`, `check-types`, `clean`), `apps/web` (`dev`, `build`, `start`, `lint`, `check-types` — **no existe script `test`**), `packages/db` (`check-types`, `test`), `packages/domain` (`check-types`, `test`).

| Verificación | Comando ejecutado | Resultado real | Clasificación |
|---|---|---|---|
| **Tests `@kora/db`** | `pnpm --filter @kora/db test` | **PASS — 19 / 19** (`0` fallos, 233 ms) | Verificado (mocks de cliente Supabase, no SQL real) |
| **Tests `@kora/domain`** | `pnpm --filter @kora/domain test` | **PASS — 7 / 7** (`0` fallos, 11 ms) | Verificado *(limitación preexistente: `run-tests.mjs` duplica la función en vez de importar `src/`)*. |
| **TypeScript monorepo** | `pnpm -r run check-types` (`tsc --noEmit` en `@kora/domain`, `@kora/db` y `web`) | **PASS — 3 / 3 paquetes** (`exit 0`, 0 errores) | Verificado (`pnpm check-types` vía `turbo` falla en sandbox por lectura de `AppData\Roaming\turborepo\config.json` — limitación del entorno sandbox, no del código). |
| **Build producción Next.js** | `pnpm --filter web build` | **PASS (`exit 0`)** — compilado en 11.2 s, tipado OK, `26/26` rutas + Middleware `95.8 kB` | Verificado en compilación y build de producción Next.js 15.5.29 |
| **Lint Next.js** | `pnpm --filter web lint` | **FAIL (`exit 1`)** — `next lint` solicita configuración interactiva inicial de ESLint | **Preexistente** (ESLint no está configurado ni instalado en `apps/web`; no causado por cambios de esta fase). |
| **Tests `apps/web`** | *(No existe script `test` en `apps/web/package.json`)* | **NO EXISTE** | Limitación preexistente del repositorio (no existen pruebas unitarias/integración de Server Actions o API Routes). |
| **Validación estática SQL `00001`–`00008`** | `validate_migrations_00002_00008.mjs` | **PASS — 23 / 23** (`0` fallos) | Validación estática (no sustituye ejecución en PG 17). |

---

## 11. Problemas pendientes de staging (PostgreSQL 17.12)

1. **Verificación previa a `00001`:** consultar `list_extensions` y `list_tables` en `supabase-staging` (`cnezjenbqwmljvnndjhx`) para confirmar `public` vacío y presencia de `plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements` y `supabase_vault`.
2. **Aplicación y verificación de `00001`–`00008` en motor PG 17.12 real:** validar creación de `auth.users.on_auth_user_created`, paridad de catálogos post-`00001`, prueba transaccional `ROLLBACK` de `00002`, matriz efectiva de privilegios (`00003`–`00005`), comportamiento real de `00006` y `00007`, conteo de `75` índices (`00008`) y `get_advisors`.
3. **Aprobación y creación de migración `00009` (`tenants_select_platform_admin`):** indispensable para que `platform_admin` pueda listar negocios en staging/producción sin ser miembro de cada tenant.
4. **Pruebas integradas end-to-end contra staging:** cierre de caja y anulaciones/devoluciones con suscripción vencida/suspendida vs negocio inactivo, aislamiento cross-tenant real y flujos completos de `/platform`.

---

## 12. Riesgos conocidos

1. **RLS de `public.tenants` para `platform_admin` (BLOQUEANTE para el panel global):** hasta aplicar la política `tenants_select_platform_admin` (`00009`), el listado global de negocios devolverá solo aquellos donde el admin tenga membresía.
2. **Desfase temporal con los formularios placeholder existentes (`DeliveryNoteForm.tsx` y `RateForm.tsx`):** al no modificarse componentes visuales en esta fase, `DeliveryNoteForm.tsx` aún envía `CASH_USD`/`CASH_VES`/`TRANSFER_VES`/`USDT_BINANCE` y `RateForm.tsx` envía `USD_BCV`/`EUR_BCV`/`USDT_BINANCE`/`PARALLEL`. El backend ya rechaza esos valores inválidos y exige el contrato SQL real; ambos formularios deberán actualizarse al iniciar el frontend.
3. **Divergencia potencial en vista previa de cierre de caja (`getCashRegisterSessionSummary`):** filtra `!payment.is_voided` mientras `close_cash_register` SQL conserva pagos originales y resta reembolsos aparte.
4. **Backlog de concurrencia preexistente en `create_delivery_note`:** el bucle de `p_items` no ordena por `product_id`, por lo que persiste riesgo de deadlock multi-producto bajo ventas concurrentes con productos compartidos en orden inverso.
5. **Ausencia de ESLint configurado y de tests de Server Actions/API Routes en `apps/web`.**

---

## 13. Clasificación de pendientes por prioridad

- **BLOQUEANTE:**
  1. **Política RLS faltante en `public.tenants` para `platform_admin`:** aprobar y añadir migración dedicada `00009_allow_platform_admin_select_tenants.sql` (`CREATE POLICY tenants_select_platform_admin ON public.tenants FOR SELECT TO authenticated USING (public.is_platform_admin());`).
  2. **Ejecución y validación real de `00001`–`00008` (+ `00009`) en staging (`cnezjenbqwmljvnndjhx`):** obligatoria antes de pruebas integradas o carga de datos.
- **IMPORTANTE (no impide iniciar maquetación/integración de pantallas, pero debe resolverse antes de lanzamiento):**
  1. Alinear `getCashRegisterSessionSummary` (`packages/db/src/queries/cash-register.ts:115`) con el criterio contable exacto de `close_cash_register` SQL.
  2. Alinear los valores de envío en los formularios actuales (`DeliveryNoteForm.tsx`, `RateForm.tsx`) durante el desarrollo del frontend para usar el contrato SQL real (`cash_usd|cash_bs|pago_movil|transfer_bs|usdt`, `USD|BS|USDT` y `bcv_usd|euro|usdt`).
  3. Configurar ESLint en `apps/web` para que `pnpm lint` ejecute en modo no interactivo y añadir pruebas de integración para Server Actions y API Routes.
  4. Manejo de JSON malformado (`400 VALIDATION_ERROR` en vez de `500`) en rutas API `POST`/`PUT`/`PATCH` (`request.json()`).
- **MENOR:**
  1. Refactorizar `packages/domain/test/run-tests.mjs` para importar directamente `packages/domain/src/mixed-payments.ts` y `cash-closure.ts`.
  2. Retirar aliases de compatibilidad sin uso (`getInventoryItems`, `getSales`) y unificar `SupabaseClient<Database>` → `AppSupabaseClient` en `audit-logs.ts` y `cash-closures.ts`.
  3. Cualificar `public.jsonb_object_length` en `close_cash_register` (ADV-08) si se edita esa función en el futuro.
  4. Evaluar retirar la variable sin uso `SUPABASE_SERVICE_ROLE_KEY` de `.env` y `apps/web/.env.local`.
- **BACKLOG (fuera del alcance del MVP actual):**
  1. Ordenar `ORDER BY (elem ->> 'product_id')::uuid` en `create_delivery_note` para eliminar el riesgo preexistente de deadlock multi-producto.
  2. Sincronización de cambios de email en `auth.users` (`AFTER UPDATE` hacia `profiles`, ADV-09).
  3. Módulo de créditos/abonos de clientes (`register_customer_payment` permanece revocada).

---

## 14. Veredicto: ¿está el backend preparado para iniciar el frontend?

### **PREPARADO CON 2 CONDICIONES PREVIAS (APTO PARA INICIAR EL FRONTEND DE MÓDULOS DE NEGOCIO; REQUIERE `00009` + APLICACIÓN EN STAGING PARA CERRAR EL PANEL GLOBAL Y PRUEBAS INTEGRADAS)**

La capa de servicios, Server Actions, API Routes, contratos SQL/TypeScript y controles de autorización/multi-tenancy quedó estabilizada, compilando limpia en TypeScript y con pruebas unitarias en verde. No existen errores críticos pendientes en los módulos operativos del negocio (`ventas`, `caja`, `inventario`, `clientes`, `proveedores`, `tasas`, `equipo`, `bitácora`). Sin embargo, antes de probar el sistema end-to-end contra Supabase y antes de dar por cerrado el panel `/platform`, se debe: **(1)** aprobar e incorporar la migración `00009` para otorgar `SELECT` en `public.tenants` a `platform_admin`, y **(2)** aplicar y validar `00001`–`00009` en staging PostgreSQL 17.12.

### Tabla resumen por bloque

| Bloque | Estado | ¿Bloquea el inicio del frontend? |
|---|---|---|
| Migraciones `00001`–`00008` (definición y validación estática) | **Listas (23/23 PASS)** | **No** para maquetar/integrar; **Sí** aplicarlas en staging antes de pruebas E2E |
| Privilegios `00002`–`00003` y compatibilidad de `authenticated` | **Verificado (0 escrituras directas)** | **No** |
| RLS multi-tenant (módulos de negocio) | **Listo (`00004` → 21 políticas)** | **No** |
| RLS `public.tenants` para `platform_admin` | **Defecto detectado (requiere `00009`)** | **SÍ (para panel global `/platform`)** |
| Autenticación, sesiones y contexto de tenant | **Estabilizado (incluye operaciones correctivas)** | **No** |
| Ventas, notas de entrega y devoluciones | **Corregido (contrato SQL real + roles)** | **No** *(actualizar valores en `DeliveryNoteForm.tsx` al tocar frontend)* |
| Caja (apertura, cierre y suscripción vencida) | **Corregido (`allowInactiveSubscription` en cierre)** | **No** *(revisar preview `!is_voided` antes de lanzamiento)* |
| Productos, inventario, clientes y proveedores | **Corregido (`decimals 0..4`, `adjustment` con signo)** | **No** |
| Tasas de cambio y monedas | **Corregido (rol `almacen` bloqueado + `bcv_usd/euro/usdt`)** | **No** *(actualizar presets en `RateForm.tsx` al tocar frontend)* |
| Equipo y miembros (`00007` + `actions/members.ts`) | **Estabilizado** | **No** |
| Tipado, build y tests locales | **`check-types` PASS · `build` PASS · `db` 19/19 · `domain` 7/7 · `lint` sin configurar** | **No** *(ESLint y tests web son Importante pre-lanzamiento)* |
