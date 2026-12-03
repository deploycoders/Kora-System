# Kora POS — Diagnóstico Consolidado para Cierre de Base de Datos y Backend del MVP

**Fecha de consolidación:** `2026-12-01` (Fases `A`, `3.15`–`3.20`)  
**Documento central de referencia:** [`docs/audits/kora-mvp-current-status.md`](file:///J:/Mis%20proyectos/kora/docs/audits/kora-mvp-current-status.md)  
**Repositorio:** `J:\Mis proyectos\kora` (rama `master`, HEAD `060f79c Ready For Staging` + cambios locales sin commit de Fases 3.11–3.20)  
**Stack:** Next.js `15.5.29` · TypeScript · Supabase / PostgreSQL `17.12` · Supabase Auth · pnpm + Turborepo (`apps/web`, `packages/db`, `packages/domain`)  
**Staging (`kora-pos-staging`):** `cnezjenbqwmljvnndjhx` — **`10` migraciones aplicadas (`00001`–`00010`)**, **`5` migraciones locales pendientes (`00011`–`00015`)**  
**Producción:** `fbcbdbsmvufgucptdmna` — **protegida y sin modificaciones** (`0` conexiones ni cambios; las migraciones de staging no se presentan como aplicadas en producción)  
**Alcance evaluado:** MVP comercial e inventario no fiscal (sin facturación fiscal, sin integración tributaria, sin contabilidad formal, sin nómina ni ERP).

---

## 1. Resumen ejecutivo

El núcleo arquitectónico de Kora POS —esquema PostgreSQL `00001`–`00010` aplicado y verificado en staging (incluyendo `ISO-01` en Fase 3.16), endurecimiento de privilegios y RLS, bootstrap verificado del primer `platform_admin`, correcciones `DEF-01` y `DEF-02`, tipado estricto y pruebas automatizadas locales— se encuentra **técnicamente estable y sin bloqueos de infraestructura**.

Tras ejecutar las **Fases 3.17, 3.18 y 3.19** ([`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md), [`gap-04-no-email-activation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-04-no-email-activation-report.md), [`gap-04-security-review-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-04-security-review-report.md)), **todas las brechas funcionales `GAP-01` a `GAP-09` han sido implementadas y verificadas en código y migraciones locales (`00011`–`00015`)**:

1. **Brechas funcionales `GAP-01`–`GAP-09` resueltas en código y migraciones locales (pendientes de validación viva en staging):**
   - **`GAP-01` (Categorías de productos — migración local `00011`):** tabla `product_categories`, FK compuesta `(tenant_id, category_id) ON DELETE RESTRICT`, RLS, RPCs CRUD, filtro y gestión en `/inventario`.
   - **`GAP-02` (Reportes comerciales básicos — migración local `00012`):** RPC `get_commercial_report`, `@kora/db`, `GET /api/reports/commercial` y `/reportes`.
   - **`GAP-03` (Configuración del negocio — sin migración nueva):** `updateTenantSettings`, `updateTenantSettingsAction` y `/configuracion`.
   - **`GAP-04` (Alta y activación de empleados sin correo + Perfil — migraciones locales `00014`–`00015`, endurecido en Fase 3.19):** generación de códigos criptográficos de **160 bits íntegros** (`gen_random_bytes(20)`) desde `/equipo` sin contraseña ni correo ni secretos en URL (`/activar-acceso` limpio), rate limiting distribuido en PostgreSQL (`activation_rate_limits`), activación en `/activar-acceso` para usuarios nuevos (`auth.admin.createUser` solo servidor con `email_confirm: true` + verificación previa vía `get_my_invitation_activation_status` antes de compensar) y usuarios existentes (autenticación previa e idempotencia), cero grants a `service_role` en `public`, más `/perfil` (`update_my_profile` + cambio propio de contraseña).
   - **`GAP-05` (Pagos mixtos en ventas — sin migración nueva):** resuelto en `createDeliveryNoteAction`, `DeliveryNoteForm.tsx` y `@kora/domain/mixed-payments.ts` ([`gap-05-mixed-payments-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-05-mixed-payments-report.md)).
   - **`GAP-06` (Consistencia de vista previa de cierre de caja — sin migración nueva):** `getCashRegisterSessionSummary` alineado exactamente con `close_cash_register` SQL.
   - **`GAP-07` (`platform_set_tenant_active` — migración local `00013`):** RPC de plataforma, `PATCH /api/platform/tenants` y controles en `/platform/tenants`.
   - **`GAP-08` (Consulta de auditoría del negocio — sin migración nueva):** `getAuditLogs` con filtros/paginación/orden estable, `GET /api/audit-logs` y `/bitacora`.
   - **`GAP-09` (Errores comerciales y entitlements — sin migración nueva):** `mapSupabaseError` (`K0001`–`K0004`, `max_users`, `42501`, `23505`, `23503`, `P0001` seguro) y `requireTenantFeature` preservando operaciones correctivas con suscripción vencida.
2. **Requisitos restantes para declarar el cierre definitivo del MVP:**
   - Revisión final y aplicación autorizada de las 5 migraciones locales `00011`–`00015` en `kora-pos-staging` (`cnezjenbqwmljvnndjhx`).
   - Ejecución y aprobación de la validación integral real en staging (`VAL-01`, Fases C–F completas y re-verificación tras `00011`–`00015`).

### Veredicto: **`READY FOR STAGING MIGRATION & LIVE VALIDATION`**

*(Todas las brechas `GAP-01`–`GAP-09` están implementadas y verificadas localmente; el cierre definitivo del MVP queda condicionado a revisar/aplicar `00011`–`00015` en `kora-pos-staging` y aprobar la validación viva `VAL-01`.)*

---

## 2. Estado del repositorio (nota histórica y estado consolidado)

- **Rama actual:** `master` (últimos commits confirmados en Fase A: `060f79c Ready For Staging` · `a63929f initial Kora POS baseline`).
- **Cambios locales acumulados sin commit:** al inventario inicial de Fase A (`DEF-01`/`DEF-02`, CLI Supabase `3.4.0` y auditorías iniciales) se sumaron los cambios locales de Fases `3.15`–`3.20` (`ISO-01` `00010`, `GAP-01`–`GAP-09`, migraciones locales `00011`–`00015`, pruebas y reportes de cierre). No se ha ejecutado `git status` en Fase 3.20 por restricción de no operar Git; el detalle de archivos de Fases 3.17–3.19 figura en [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md).

---

## 3. Estado real de la base de datos (`kora-pos-staging` vs. local vs. producción)

### 3.1 Entornos y migraciones (reconciliado a Fase 3.16 / 3.20)
- **Producción (`fbcbdbsmvufgucptdmna`):** protegida, `0` conexiones ni cambios. Solo `00001` corresponde al baseline fiel auditado de producción; las migraciones `00002`–`00010` están confirmadas únicamente en staging, no en producción.
- **Staging (`kora-pos-staging`, `cnezjenbqwmljvnndjhx`, PostgreSQL `17.12`):**
  - **Migraciones aplicadas y verificadas remotamente:** exactamente **`10`** (`00001`–`00010`). Las `9` iniciales (`00001`–`00009`) fueron auditadas en `staging-post-migration-audit.md` y la 10.ª (`00010_add_tenant_scope_to_void_delivery_note`, remediación `ISO-01`) fue aplicada por el usuario y verificada en [`iso-01-staging-application-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/iso-01-staging-application-report.md) (`void_delivery_note(uuid, uuid, text)` presente, firma 2-args eliminada, `EXECUTE` exclusivo para `authenticated`, paridad 1:1 en `supabase migration list --remote` antes de crear `00011`–`00015`).
  - **Inventario estructural verificado en staging (`00001`–`00010`):** `21` tablas con RLS habilitado (`22` políticas `FOR SELECT TO authenticated`, `platform_admins` en deny-all), `6` vistas `security_invoker=true`, `49` funciones con `search_path` fijo, `8` triggers habilitados, `155` constraints, `75` índices, `5` extensiones (`pgcrypto` en `extensions`), `0` grants en `public` para `PUBLIC`, `anon` y `service_role`.
  - **Datos verificados en staging (última inspección de lectura `2026-12-01`):** `auth.users = 1`, `profiles = 1`, `platform_admins = 1`, `platform_audit_logs = 1` (`qa-platform-admin@kora-staging.example.com`), y `0` filas en tablas comerciales (`plans`, `tenants`, `products`, `delivery_notes`, `cash_register_sessions`).
- **Migraciones locales pendientes de aplicar en staging:** **`5`** (`00011`–`00015`):
  - `00011_add_product_categories.sql` (`GAP-01`)
  - `00012_add_commercial_reports_rpc.sql` (`GAP-02`)
  - `00013_add_platform_set_tenant_active.sql` (`GAP-07`)
  - `00014_add_tenant_invitations.sql` (`GAP-04`, endurecida en Fase 3.19)
  - `00015_add_update_my_profile_rpc.sql` (`GAP-04` / Perfil)

### 3.2 Brechas estructurales de BD frente al MVP *(actualizado tras Fases 3.17–3.19)*
1. ~~Sin soporte de categorías de productos (`HIGH`)~~ — **SUSTITUIDO / RESUELTO localmente** en `00011_add_product_categories.sql` (pendiente aplicar en staging).
2. ~~Sin vistas ni RPCs de reportes comerciales (`HIGH`)~~ — **SUSTITUIDO / RESUELTO localmente** en `00012_add_commercial_reports_rpc.sql` (pendiente aplicar en staging).
3. ~~Sin RPC para desactivar/reactivar un negocio (`MEDIUM`)~~ — **SUSTITUIDO / RESUELTO localmente** en `00013_add_platform_set_tenant_active.sql` (pendiente aplicar en staging).
4. **Orden de bloqueo en `create_delivery_note` (`LOW-01` — pendiente):** el bucle sobre `p_items` bloquea `products FOR UPDATE` sin `ORDER BY product_id`.
5. **Vistas redundantes de tasas (`INFO-01` — pendiente):** coexisten `current_exchange_rates` y `v_latest_exchange_rates`.
6. **Prueba transaccional `ROLLBACK` de `00002` (`INFO-01` — pendiente):** confirmada en catálogos `pg_default_acl`, pero prueba dinámica diferida hasta validación viva (`VAL-01`).

---

## 4. Estado consolidado del backend por módulo

*(Distinguiendo explícitamente implementación local verificada con pruebas/mocks vs. validación viva en staging `VAL-01`.)*

| Módulo | Estado actual | Capa de datos (`@kora/db` / `@kora/domain`) | Capa `apps/web` (API / Actions / UI) | Pendiente |
|---|---|---|---|---|
| **1. Autenticación, sesiones y perfil** | **Implementado localmente; validación parcial en staging** | `getCurrentProfile`, `updateMyProfile` (`00015`), `isPlatformAdmin` | `middleware.ts`, `actions/auth.ts`, `actions/profile.ts`, `GET /api/auth/me`, `/login`, `/perfil` | Validación viva de `/perfil` tras `00015`; `LOW-04` (`/login` redirige `platform_admin` logueado a `/select-tenant`). Login/recarga/logout de `qa-platform-admin` ya comprobados manualmente en Fase 3.13. |
| **2. Contexto y selección de tenant** | **Implementado localmente (sin E2E multi-tenant en staging)** | `getUserActiveTenants`, `getUserMembershipInTenant`, `getTenantCurrentSubscription` | `lib/tenant/*`, `GET /api/tenants`, `GET/PUT /api/tenant-context`, `POST /api/select-tenant`, `selectTenantAction` | Validación E2E con tenants reales (`VAL-01`). |
| **3. Negocios y configuración** | **Implementado localmente (`GAP-03` y `GAP-07` resueltos)** | `getTenantById`, `updateTenantSettings`, `setPlatformTenantActive` (`00013`) | `actions/tenant-settings.ts`, `/configuracion`, `PATCH /api/platform/tenants`, `/platform/tenants` | Aplicar `00013` y validar en vivo (`VAL-01`). |
| **4. Membresías, roles, equipo y activación sin correo** | **Implementado y auditado localmente (`GAP-04` resuelto en Fases 3.18–3.19)** | `getTenantMembers`, gestión de membresías, `createTenantInvitation`, `inspectTenantInvitation`, `getMyInvitationActivationStatus`, `revoke/accept/rejectTenantInvitation` (`00014`) | `actions/members.ts`, `actions/activation.ts`, `lib/invitations/*`, `lib/supabase/auth-admin.ts`, `/equipo`, `/activar-acceso` | Aplicar `00014`–`00015` y validar flujo real GoTrue + PostgreSQL (`VAL-01`). |
| **5. Panel `platform_admin`** | **Implementado localmente; lectura validada manualmente en staging** | `platform.ts` (incluyendo `setPlatformTenantActive` `00013`) | `/platform/*`, `actions/platform.ts` (auth-first), `/api/platform/*` | Aplicar `00013` y validar mutaciones vivas en staging (`VAL-01`). Lectura de `/platform/*` ya comprobada manualmente en Fase 3.13. |
| **6. Planes y facturación de suscripciones** | **Implementado localmente (sin pruebas vivas de escritura)** | Wrappers de los 10 RPC `platform_*` | `actions/platform.ts`, `/api/platform/plans`, `/billing-options`, `/subscriptions` | Validación viva de mutaciones y snapshots (`VAL-01`). |
| **7. Entitlements y límites comerciales** | **Implementado localmente (`GAP-09` resuelto)** | `checkTenantFeature` (`tenant_has_feature`); `isSubscriptionBlocked` | `requireTenantFeature` en `authorize.ts`, `mapSupabaseError` (`K0001`–`K0004`, `max_users`) en todas las actions | Validación viva con suscripción activa/vencida y `max_users` (`VAL-01`). |
| **8. Productos y categorías** | **Implementado localmente (`GAP-01` resuelto)** | CRUD de categorías + `categoryId` en `getProducts`/`createProduct`/`updateProduct` (`00011`) | `actions/inventory.ts`, `/inventario` (`CategoryManager`, `ProductForm`, filtro) | Aplicar `00011` y validar en vivo (`VAL-01`). |
| **9. Inventario y alertas** | **Implementado localmente (sin pruebas vivas)** | `getProductStockAlerts`, `getInventoryMovements`, `registerInventoryMovement` | `registerInventoryMovementAction`, `/inventario` | Validación viva (`VAL-01`). |
| **10. Clientes e historial** | **Implementado en backend (UI placeholder)** | CRUD + 3 vistas de compras | `actions/customers.ts`; `/clientes` sigue placeholder (`LOW-03`) | UI de `/clientes` (fase frontend) y validación viva (`VAL-01`). |
| **11. Proveedores** | **Implementado en backend (sin página UI)** | CRUD + historial de compras | `actions/suppliers.ts`; `/proveedores` pendiente (`LOW-03`) | UI de `/proveedores` (fase frontend) y validación viva (`VAL-01`). |
| **12. Ventas y notas de entrega** | **Implementado localmente (`GAP-05` e `ISO-01` resueltos)** | `createDeliveryNote`, `voidDeliveryNote(tenantId, noteId, reason)` (`00010` aplicada en staging) | `actions/sales.ts`, `/ventas` (`DeliveryNoteForm.tsx` con métodos canónicos y pagos mixtos) | Validación viva (`VAL-01`); `LOW-01` (`ORDER BY product_id`), comprobante interno no fiscal (`LOW-03`). |
| **13. Pagos y reembolsos** | **Implementado localmente (`GAP-05` resuelto)** | `getDeliveryNotePayments`, `getDeliveryNoteRefunds`, `registerDeliveryNoteRefund`, `reconcileCanonicalPayments` | `createDeliveryNoteAction` (múltiples pagos mixtos), `registerDeliveryNoteRefundAction` | Formulario UI de reembolso (`LOW-03`), `LOW-02` (`run-tests.mjs`), validación viva (`VAL-01`). |
| **14. Tasas de cambio y conversiones** | **Implementado en backend** | `getLatestExchangeRates`, `getExchangeRatesHistory`, `registerExchangeRate` | `createExchangeRateAction`, `/tasas`, `QuickRateCalculator.tsx` | `RateForm.tsx` aún ofrece presets legacy (`LOW-03`); validación viva (`VAL-01`). |
| **15. Caja (apertura, movimientos y cierre)** | **Implementado en backend (`GAP-06` resuelto; UI placeholder)** | `getCashRegisterSessionSummary` alineado con `close_cash_register` SQL | `openCashRegisterAction`, `closeCashRegisterAction`; `/caja` sigue placeholder (`LOW-03`) | UI de `/caja` (fase frontend) y validación viva (`VAL-01`). |
| **16. Historial y auditoría** | **Implementado localmente (`GAP-08` resuelto)** | `getAuditLogs` (filtros, paginación exacta, orden determinista) y `getPlatformAuditLogs` | `GET /api/audit-logs`, `GET /api/platform/audit-logs`, `/bitacora` | Validación viva (`VAL-01`). |
| **17. Reportes comerciales básicos** | **Implementado localmente (`GAP-02` resuelto)** | `getCommercialReport` (`00012`) + `buildCommercialReportFromRows` | `GET /api/reports/commercial`, `/reportes` | Aplicar `00012` y validar en vivo (`VAL-01`). |

---

## 5. Procesos comerciales del MVP *(actualizado tras Fases 3.17–3.19)*

*(Los diagnósticos de Fase A que marcaban brechas en incorporación de equipo, categorías, pagos mixtos, cierre de caja, configuración, bitácora y reportes han quedado **sustituidos** por las implementaciones locales de Fases 3.17–3.19; todos los procesos dependen aún de aplicar `00011`–`00015` y aprobar `VAL-01` en staging.)*

- **Procesos cubiertos en BD + backend + UI conectados localmente:** crear productos con categorías (`00011`), entradas/salidas/alertas de inventario, emitir ventas con uno o varios pagos mixtos (`GAP-05`), anular ventas con aislamiento de tenant (`00010`), configurar negocio (`GAP-03`), consultar bitácora filtrada/paginada (`GAP-08`), consultar reportes comerciales (`00012`), dar de alta y activar empleados sin correo + gestionar perfil y contraseña propia (`00014`–`00015`), y activar/desactivar negocios desde plataforma (`00013`).
- **Procesos cubiertos en BD + backend con pantallas UI todavía pendientes en fase de frontend (`LOW-03`):** pantalla operativa de `/caja`, pantalla de `/clientes`, pantalla de `/proveedores`, formulario UI de reembolsos en `/ventas`, comprobante interno no fiscal y corrección de presets en `RateForm.tsx`.
- **Alta de negocio (`platform_create_tenant`):** sigue requiriendo que el correo del `owner` inicial exista confirmado en Supabase Auth (diseño vigente de plataforma).

---

## 6. Seguridad, RLS y matriz de roles

- **En staging (`00001`–`00010`):** cero escrituras directas a tablas, `21/21` tablas con RLS, `platform_admins` deny-all, `ISO-01` aplicado y verificado en `void_delivery_note(uuid, uuid, text)`, `0` grants en `public` para `PUBLIC`, `anon` y `service_role`.
- **En migraciones locales pendientes (`00011`–`00015`):**
  - `service_role` y `PUBLIC` conservan **`0` grants en `public`**.
  - `anon` conserva **`0` grants en tablas y `0` grants en RPCs de negocio**, con un único `GRANT EXECUTE` controlado en `public.inspect_tenant_invitation(text, uuid, text)` (con rate limiting distribuido y sin consultar `auth.users`).
  - `public.activation_rate_limits` es deny-all para todos los roles cliente; `public.tenant_invitations` excluye `token_hash` del `GRANT SELECT` por columna.
  - `update_tenant_settings` (`GAP-03`), categorías (`GAP-01`), reportes (`GAP-02`), `platform_set_tenant_active` (`GAP-07`), `audit_logs` (`GAP-08`), invitaciones (`GAP-04`) y `update_my_profile` (`00015`) presentan coherencia exacta entre roles de `apps/web` y PostgreSQL.
  - `actions/platform.ts` fue alineado al patrón auth-first en Fase 3.17 (hallazgo menor previo resuelto).

---

## 7. Matriz consolidada de pruebas

### 7.1 Validaciones locales más recientes (Fase 3.19)

| Categoría | Suite / Comando | Estado | Evidencia exacta más reciente |
|---|---|---|---|
| **Validación estática** | `pnpm -r run check-types` | **`PASS`** | `3 / 3` paquetes (`@kora/domain`, `@kora/db`, `web`) sin errores. |
| **Validación estática (build)** | `pnpm --filter web build` | **`PASS`** | Next.js `15.5.29`, `34 / 34` rutas compiladas (`Middleware 95.9 kB`). |
| **Validación estática (lint)** | `pnpm --filter web lint` | **`FAIL`** | Preexistente (`LOW-04`): ESLint CLI no configurado (`next lint` interactivo). |
| **Unitarias (`@kora/domain`)** | `pnpm --filter @kora/domain test` | **`PASS`** | `7 / 7` pruebas aprobadas, `0` fallos. |
| **Unitarias (`@kora/db`)** | `pnpm --filter @kora/db test` | **`PASS`** | `21 / 21` pruebas aprobadas con mocks de cliente Supabase. |
| **Unitarias / Handlers / Seguridad (`apps/web`)** | `pnpm --filter web test` | **`PASS`** | `59 / 59` pruebas aprobadas (`0` fallos) en la ejecución más reciente de Fase 3.19 *(ejecuciones de fases anteriores reportaron `23/23`, `48/48` y `61/61`; corresponden a ejecuciones de fases distintas)*. |
| **Staging — Verificaciones reales ejecutadas hasta hoy** | Catálogos `00001`–`00010` + B/D lectura manual | **`PARCIAL`** | `BLK-01`, `BLK-02`, `BLK-03`, `00001`–`00010` y pruebas manuales de lectura B+D con `qa-platform-admin` confirmadas (`staging-integral-validation-report.md` §14 e `iso-01-staging-application-report.md`). |
| **Staging — Integración E2E completa (`VAL-01`)** | Fases C, D (escritura), E y F + `00011`–`00015` | **`PENDIENTE`** | Pendiente aplicar `00011`–`00015` y ejecutar validación autenticada multi-tenant completa con datos reales en `kora-pos-staging`. |

---

## 8. Registro consolidado de brechas y defectos

| ID | Severidad | Estado actual | Descripción consolidada |
|---|---|---|---|
| `GAP-01` | `HIGH` | **Resuelto localmente (`00011`)** | Categorías de productos en BD (`00011`), `@kora/db`, `actions/inventory.ts` e `/inventario`. Pendiente aplicar `00011` + `VAL-01`. |
| `GAP-02` | `HIGH` | **Resuelto localmente (`00012`)** | Reportes comerciales en BD (`00012`), `@kora/db`, `GET /api/reports/commercial` y `/reportes`. Pendiente aplicar `00012` + `VAL-01`. |
| `GAP-03` | `HIGH` | **Resuelto localmente** | `updateTenantSettings`, `updateTenantSettingsAction` y `/configuracion`. Pendiente `VAL-01`. |
| `GAP-04` | `HIGH` | **Resuelto y auditado localmente (`00014`–`00015`)** | Onboarding sin correo con códigos 160-bit (`gen_random_bytes(20)`), `/activar-acceso` sin secretos en URL, rate limiting distribuido en PostgreSQL, recuperación segura e idempotencia + `/perfil` (`00015`). Pendiente aplicar `00014`–`00015` + `VAL-01`. |
| `GAP-05` | `HIGH` | **Resuelto localmente** | Pagos mixtos en `createDeliveryNoteAction`, `DeliveryNoteForm.tsx` y `@kora/domain`. Pendiente `VAL-01`. |
| `GAP-06` | `HIGH` | **Resuelto localmente** | `getCashRegisterSessionSummary` alineado con `close_cash_register` SQL. Pendiente `VAL-01`. |
| `GAP-07` | `MEDIUM` | **Resuelto localmente (`00013`)** | `platform_set_tenant_active` (`00013`), `PATCH /api/platform/tenants` y `/platform/tenants`. Pendiente aplicar `00013` + `VAL-01`. |
| `GAP-08` | `MEDIUM` | **Resuelto localmente** | `getAuditLogs` con filtros/paginación/orden estable, `GET /api/audit-logs` y `/bitacora`. Pendiente `VAL-01`. |
| `GAP-09` | `MEDIUM` | **Resuelto localmente** | `mapSupabaseError` (`K0001`–`K0004`, `max_users`) y `requireTenantFeature`. Pendiente `VAL-01`. |
| **`VAL-01`** | **`HIGH`** | **PENDIENTE** | **Validación funcional y de seguridad integral en vivo en `kora-pos-staging`** tras aplicar `00011`–`00015`: aislamiento Tenant A vs. Tenant B con JWTs reales, mutaciones `/platform`, POS completo, flujo real `GAP-04` (GoTrue + `activation_rate_limits`), concurrencia de RPCs, `Supabase Security Advisors` y prueba `ROLLBACK` de `00002`. |
| `LOW-01` | `LOW` | Pendiente | `create_delivery_note` bloquea `products FOR UPDATE` sin `ORDER BY product_id`. |
| `LOW-02` | `LOW` | Pendiente | `packages/domain/test/run-tests.mjs` duplica `calculatePaymentBreakdown` en lugar de importar `src/`; enums legacy aún coexisten en `mixed-payments.ts` junto a los canónicos añadidos en Fase 3.17. |
| `LOW-03` | `LOW` | Pendiente (fase frontend) | `RateForm.tsx` aún ofrece presets legacy; `/caja`, `/clientes` y `/` son placeholders; faltan `/proveedores`, formulario UI de reembolsos en `/ventas` y comprobante interno no fiscal. *(Ya resueltos: `DeliveryNoteForm.tsx`, `/bitacora`, `/equipo`, `/reportes`, `/configuracion`, `/activar-acceso`, `/perfil`.)* |
| `LOW-04` | `LOW` | Pendiente | `/login` redirige `platform_admin` autenticado a `/select-tenant` en lugar de `/platform`; ESLint CLI sin configurar (`pnpm --filter web lint` falla con exit `1`). *(Ya resuelto: orden auth-first en `actions/platform.ts`.)* |
| `INFO-01` | `INFO` | Pendiente | Performance Advisors preexistentes; vista duplicada `current_exchange_rates` vs `v_latest_exchange_rates`; paquete npm `server-only` no instalado explícitamente (mitigado con `next/headers` + `assertServerOnly()` + test estático); prueba `ROLLBACK` de `00002` diferida; cambios locales sin commit en `master`. *(Actualizado: `SUPABASE_SERVICE_ROLE_KEY` ya tiene uso controlado exclusivo en `auth-admin.ts`.)* |

---

## 9. Criterios objetivos de cierre y veredicto final

### Criterios de cierre definitivo del MVP
1. **Cobertura funcional (`GAP-01`–`GAP-09`):** cumplida localmente; resta su despliegue y verificación en vivo en staging.
2. **Paridad de migraciones (`00011`–`00015`):** revisión final, aplicación autorizada en `kora-pos-staging` y re-auditoría de catálogo, privilegios y `Supabase Security Advisors`.
3. **Validación viva en staging (`VAL-01`):** ejecución aprobada con `0` hallazgos `BLOCKER`, `CRITICAL` o `HIGH` abiertos.
4. **Calidad técnica y trazabilidad:** mantener las 5 validaciones locales en verde y consolidar commits en Git antes de cualquier planificación hacia producción.

### Veredicto final: **`READY FOR STAGING MIGRATION & LIVE VALIDATION`**
