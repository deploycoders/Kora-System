# Kora POS — Diagnóstico para Cierre de Base de Datos y Backend del MVP (Fase A)

**Fecha:** `2026-12-01`  
**Repositorio:** `J:\Mis proyectos\kora` (rama `master`, HEAD `060f79c Ready For Staging`)  
**Stack:** Next.js `15.5.29` · TypeScript · Supabase / PostgreSQL `17.12` · Supabase Auth · pnpm + Turborepo (`apps/web`, `packages/db`, `packages/domain`)  
**Entorno inspeccionado (exclusivamente solo lectura):** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) · Producción (`fbcbdbsmvufgucptdmna`): **0 conexiones**  
**Alcance evaluado:** MVP comercial e inventario no fiscal (sin facturación fiscal, sin integración tributaria, sin contabilidad formal, sin nómina ni ERP).

---

## 1. Resumen ejecutivo

El núcleo arquitectónico de Kora POS —esquema PostgreSQL `00001`–`00009` aplicado en staging, endurecimiento de privilegios y RLS, bootstrap verificado del primer `platform_admin`, correcciones `DEF-01` y `DEF-02`, tipado estricto y pruebas unitarias/HTTP locales— se encuentra **técnicamente estable y sin bloqueos de infraestructura** para iniciar la validación funcional real en `kora-pos-staging`.

Sin embargo, el contraste directo del código y el esquema actual contra el **alcance comercial definitivo del MVP** revela que **la base de datos y el backend todavía NO están cerrados**:

1. **Brechas funcionales `HIGH` en BD/backend respecto al MVP:**
   - **Categorías de productos:** inexistentes en `public.products` y en todo el backend.
   - **Reportes comerciales básicos del negocio:** inexistentes en BD (vistas/RPC) y en backend (`packages/db` / `apps/web`).
   - **Configuración del negocio (`update_tenant_settings`):** existe el RPC en PostgreSQL, pero no tiene wrapper en `packages/db`, ni Server Action, ni API Route en `apps/web`.
   - **Incorporación de usuarios al equipo:** `add_tenant_member` exige un `user_id` UUID de una cuenta ya registrada y confirmada en Auth; no existe flujo de alta, invitación ni resolución segura por correo (depende de intervención manual).
   - **Pagos múltiples (mixtos) en ventas:** soportados en PostgreSQL (`create_delivery_note`) y `packages/db`, pero `createDeliveryNoteAction` solo procesa un único pago desde `FormData`.
   - **Divergencia contable en vista previa de cierre de caja:** `getCashRegisterSessionSummary` filtra `!payment.is_voided`, mientras `close_cash_register` SQL incluye los pagos originales (`sale_payment`) y descuenta aparte los reembolsos de `delivery_note_refunds`.
2. **Validación viva en staging aún pendiente:** tras resolverse `BLK-01`, `BLK-02`, `DEF-01` y `DEF-02`, **todavía no se ha ejecutado ninguna prueba funcional ni de seguridad autenticada en vivo (Fases B–F de la Fase 3.11)** contra `kora-pos-staging`.

### Veredicto: **`READY FOR FUNCTIONAL VALIDATION`**

*(No apto aún para cierre definitivo del MVP; listo para ejecutar validación funcional/multi-tenant en vivo en staging y cerrar las brechas `HIGH` documentadas.)*

---

## 2. Estado del repositorio (solo lectura)

Verificado mediante `git branch`, `git log`, `git status --short` y `git diff --stat` sin realizar modificaciones Git:

- **Rama actual:** `master`
- **Últimos commits:** `060f79c Ready For Staging` · `a63929f initial Kora POS baseline`
- **Archivos rastreados modificados sin commit (15 archivos, `+235 / -111` líneas):**
  - Actualización CLI Supabase `3.4.0`: `package.json`, `pnpm-lock.yaml`.
  - Remediación `DEF-01` y `DEF-02` + script de tests web: `apps/web/package.json`, `apps/web/src/lib/tenant/context.ts`, `apps/web/src/app/(dashboard)/layout.tsx`, `apps/web/src/app/(dashboard)/ventas/page.tsx`, `apps/web/src/app/select-tenant/page.tsx`, `apps/web/src/app/select-tenant/_components/AutoSelectForm.tsx`, `apps/web/src/app/actions/auth.ts`, `apps/web/src/app/api/select-tenant/route.ts`, `apps/web/src/app/api/tenant-context/route.ts`, `apps/web/src/app/api/platform/plans/route.ts`, `apps/web/src/app/api/platform/tenants/route.ts`, `apps/web/src/app/api/platform/billing-options/route.ts`, `apps/web/src/app/api/platform/subscriptions/route.ts`.
- **Archivos nuevos sin seguimiento (`??`):**
  - Código y pruebas de remediación: `apps/web/src/lib/http/parse-json.ts`, `apps/web/src/lib/tenant/selection.ts`, `apps/web/test/_harness.mjs`, `apps/web/test/def01-tenant-context.test.mjs`, `apps/web/test/def02-api-auth-order.test.mjs`.
  - Informes de auditoría: `docs/audits/supabase-cli-access-diagnosis.md`, `docs/audits/staging-migration-application-report.md`, `docs/audits/staging-post-migration-audit.md`, `docs/audits/staging-integral-validation-report.md`, `docs/audits/defect-remediation-report.md`, `docs/audits/platform-admin-bootstrap-review.md`.

---

## 3. Estado real de la base de datos (`kora-pos-staging`)

Verificado en modo estrictamente de solo lectura contra `cnezjenbqwmljvnndjhx` (`PostgreSQL 17.12`) y contrastado con `supabase/migrations/00001`–`00009` y `docs/audits/staging-post-migration-audit.md`:

### 3.1 Inventario estructural verificado
- **Migraciones aplicadas y registradas:** exactamente `9` (`00001`–`00009`), sin deriva respecto al repositorio local. CLI vinculada a `cnezjenbqwmljvnndjhx`.
- **Objetos en `public`:** `21` tablas (`223` columnas), `6` vistas normales (todas `security_invoker=true`), `49` funciones (`48 SECURITY DEFINER` con `search_path = pg_catalog, public` + `1 SECURITY INVOKER` `jsonb_object_length`), `8` triggers habilitados (`7` en `public` + `auth.users.on_auth_user_created`), `155` constraints (`21 PK`, `8 UNIQUE`, `80 CHECK`, `46 FK`), `75` índices (`0` duplicados), `5` extensiones en sus esquemas esperados.
- **RLS y privilegios:** RLS activado en `21/21` tablas; `22` políticas `PERMISSIVE FOR SELECT TO authenticated`; `platform_admins` en deny-all (`0` políticas, `0` grants cliente); `PUBLIC`, `anon` y `service_role` con `0` grants en `public`; `authenticated` con solo `SELECT` en 20 tablas + 6 vistas y `EXECUTE` en 36 funciones autorizadas (`13` privadas/revocadas protegidas, incluida `register_customer_payment`); `pg_default_acl` de `postgres` endurecido (`00002`).
- **Estado actual de datos en staging (verificado `2026-12-01`):**
  - `auth.users = 1`, `public.profiles = 1`, `public.platform_admins = 1`, `public.platform_audit_logs = 1` (`qa-platform-admin@kora-staging.example.com`, `user_id = fc95d7ca-f8ae-47d4-9372-c59958bfe37b`, `email_confirmed = true`, `has_profile = true`, `bootstrap_audit_count = 1`).
  - `plans = 0`, `plan_billing_options = 0`, `tenants = 0`, `tenant_subscriptions = 0`, `products = 0`, `delivery_notes = 0`, `cash_register_sessions = 0`.

### 3.2 Brechas estructurales de BD frente al MVP
1. **Sin soporte de categorías de productos (`HIGH`):** `public.products` no tiene tabla `product_categories` ni columna `category` / `category_id`; `create_product` y `update_product` solo reciben `name`, `unit`, `sku`, `cost_usd`, `price_usd`, `min_stock_alert` y `quantity_decimals`.
2. **Sin vistas ni RPCs de reportes comerciales del negocio (`HIGH`):** las 6 vistas actuales cubren únicamente tasas recientes (`current_exchange_rates`, `v_latest_exchange_rates`), alertas de stock (`product_stock_alerts`) y 3 vistas de compras por cliente (`customer_purchase_summary`, `customer_purchase_history`, `customer_product_purchase_summary`). No hay vistas/RPCs de ventas agregadas por período, resumen por método/moneda, productos más vendidos del negocio ni resultados comerciales.
3. **Sin RPC administrativo para desactivar/reactivar un negocio (`MEDIUM`):** existe `tenants.is_active`, pero ninguno de los 10 RPC `platform_*` permite cambiar `tenants.is_active` (solo se gestiona `tenant_subscriptions.status`).
4. **Orden de bloqueo en `create_delivery_note` (`LOW`):** el bucle sobre `p_items` bloquea `products FOR UPDATE` en el orden del JSON recibido sin `ORDER BY product_id` (riesgo menor de deadlock bajo ventas concurrentes con productos superpuestos en orden inverso).
5. **Vistas redundantes de tasas (`INFO`):** coexisten `current_exchange_rates` y `v_latest_exchange_rates` (solo `v_latest_exchange_rates` se consulta en `packages/db`, y además `current_exchange_rates` tiene mejor desempate `ORDER BY created_at DESC, id DESC`).
6. **Prueba transaccional `ROLLBACK` de `00002` aún no ejecutada (`INFO`):** los defaults están confirmados en `pg_default_acl`, pero la verificación dinámica `CREATE ...; ROLLBACK;` se difirió por alcance de solo lectura.

---

## 4. Estado real del backend por módulo

Distinción explícita entre **Capa de datos (`packages/db` / `packages/domain`)**, **Capa de entrada (`API Routes` / `Server Actions`)** y **Flujo funcional completo**:

| Módulo | Estado | Servicio (`@kora/db` / `@kora/domain`) | API / Server Actions (`apps/web`) | Pruebas aprobadas | Defectos conocidos / Dependencias pendientes |
|---|---|---|---|---|---|
| **1. Autenticación y sesiones** | **Parcialmente implementado** | `getCurrentProfile`, `isPlatformAdmin` | `middleware.ts`, `lib/auth/session.ts`, `actions/auth.ts` (`login`, `logout`, `selectTenant`), `GET /api/auth/me` | HTTP en vivo sin sesión (`13/13` rutas `307 /login`, `GET /api/auth/me` `401`); `BLK-01` (`HTTP 200` en `/auth/v1/settings`) | Sin flujo de registro (`/signup`), recuperación de contraseña ni invitación. `mailer_autoconfirm = false` en staging. Sin pruebas vivas de login/logout/recarga/expiración. `LOW`: `/login` redirige `platform_admin` logueado a `/select-tenant`. |
| **2. Contexto y selección de tenant** | **Implementado (sin pruebas E2E en staging)** | `getUserActiveTenants`, `getUserMembershipInTenant`, `getTenantCurrentSubscription` | `lib/tenant/context.ts`, `lib/tenant/selection.ts`, `GET /api/tenants`, `GET/PUT /api/tenant-context`, `POST /api/select-tenant`, `selectTenantAction` | `DEF-01` (`7/7` tests web), `DEF-02` (`PUT /api/tenant-context` + HTTP en vivo `401` / `307`) | `DEF-01` y `DEF-02` resueltos y probados localmente; pendiente validación E2E real con sesiones en staging. |
| **3. Negocios y configuración** | **Parcialmente implementado** | `getTenantById` (falta wrapper `updateTenantSettings` pese a existir el RPC `update_tenant_settings`) | Sin Server Action ni API Route de configuración del negocio | Ninguna para edición de configuración | **`HIGH`:** `update_tenant_settings` existe en PostgreSQL con `EXECUTE` para `authenticated`, pero tiene `0` consumidores en `packages/db` y `apps/web`. Falta también `platform_set_tenant_active` en BD/backend. |
| **4. Membresías, roles y equipo** | **Implementado, con dependencia manual** | `getTenantMembers`, `addTenantMember`, `updateTenantMemberRole`, `setTenantMemberActive`, `transferTenantOwnership` | `actions/members.ts` (5 acciones); sin API Route ni página `/equipo` | `@kora/db` tests de contrato (mocks) | **`HIGH`:** `add_tenant_member` exige `p_user_id` UUID de un usuario ya creado en Auth + `profiles` (sin búsqueda por correo ni invitación). Sin pruebas en vivo de límites `max_users` ni jerarquía de roles (`owner`/`admin`/`cajero`/`almacen`). |
| **5. Panel `platform_admin`** | **Implementado (sin pruebas vivas en staging)** | `platform.ts` (planes, billing options, tenants, suscripciones, auditoría global) | `/platform/*`, `actions/platform.ts` (10 acciones), `/api/platform/*` (5 rutas, 10 handlers) | `@kora/db` tests de contrato; `DEF-02` (`15/15` tests web + HTTP en vivo anónimo `401`) | `00009` aplicado y `platform_admin` bootstrappeado; pendiente ejecución viva completa en staging (Fase D). Sin RPC para activar/desactivar `tenants.is_active`. |
| **6. Planes y facturación de suscripciones** | **Implementado (sin pruebas vivas en staging)** | Wrappers para los 10 RPC `platform_*` (`monthly`, `quarterly`, `semiannual`, `annual`) | `actions/platform.ts`, `/api/platform/plans`, `/api/platform/billing-options`, `/api/platform/subscriptions` | `@kora/db` contrato; `DEF-02` tests web | Pendiente validación viva en staging de períodos, snapshots, reemplazos y transiciones `active`/`suspended`/`cancelled`/`expired`. |
| **7. Entitlements y límites comerciales** | **Parcialmente implementado** | `checkTenantFeature` (`tenant_has_feature`); `isSubscriptionBlocked` en `context.ts` | `resolveTenantContext` verifica `tenant_subscriptions` (solo visible por RLS a `owner`/`admin`); `checkTenantFeature` tiene **`0` usos** en `apps/web` | Tests unitarios `DEF-01` para `isSubscriptionBlocked` y `requireTenantRole` | **`MEDIUM`:** para `cajero`/`almacen`, RLS oculta `tenant_subscriptions` y el bloqueo recae únicamente en PostgreSQL (`assert_tenant_feature_access`); además las Server Actions ocultan los códigos `K0001`/`K0002`/`K0003`/`check_violation` tras mensajes genéricos. Sin pruebas vivas en staging. |
| **8. Productos** | **Parcialmente implementado** | `getProducts`, `getProductById`, `createProduct`, `updateProduct`, `setProductActive` | `actions/inventory.ts` (3 acciones), `/inventario` | `@kora/db` tests de contrato | **`HIGH`:** faltan **categorías de productos** en BD y backend. Sin pruebas vivas de SKU duplicado, `quantity_decimals` ni aislamiento multi-tenant. |
| **9. Inventario y alertas** | **Implementado (sin pruebas vivas en staging)** | `getProductStockAlerts`, `getInventoryMovements`, `registerInventoryMovement` (`purchase_in`, `internal_use`, `waste`, `adjustment`) | `registerInventoryMovementAction`, `/inventario` | `@kora/db` tests de contrato | Stock inicial siempre nace en `0` en `create_product` (requiere movimiento `purchase_in`/`adjustment` posterior — comportamiento válido, pero sin flujo atómico opcional si el MVP lo exige). Sin pruebas vivas en staging. |
| **10. Clientes e historial** | **Implementado (sin UI ni pruebas vivas)** | `getCustomers`, `getCustomerById`, `createCustomer`, `updateCustomer`, `setCustomerActive` + 3 vistas de historial/resumen | `actions/customers.ts` (3 acciones); sin API Route; `/clientes` es *placeholder* | `@kora/db` tests de contrato | Backend completo en `@kora/db` y `actions/customers.ts`, pero sin UI conectada ni pruebas vivas. Crédito de clientes (`register_customer_payment`) fuera de uso y revocado (`00005`). |
| **11. Proveedores** | **Implementado (sin UI ni pruebas vivas)** | `getSuppliers`, `getSupplierById`, `createSupplier`, `updateSupplier`, `setSupplierActive`, `getSupplierInventoryHistory` | `actions/suppliers.ts` (3 acciones); sin API Route ni ruta `/proveedores` | `@kora/db` tests de contrato | Sin UI conectada ni pruebas vivas. |
| **12. Ventas y notas de entrega** | **Parcialmente implementado** | `getDeliveryNotes`, `getDeliveryNoteById`, `getDeliveryNoteItems`, `createDeliveryNote`, `voidDeliveryNote` | `actions/sales.ts` (`createDeliveryNoteAction`, `voidDeliveryNoteAction`), `/ventas` | `@kora/db` tests de contrato; `@kora/domain` (`7/7` en lógica duplicada) | **`HIGH`:** `createDeliveryNoteAction` solo admite **1 pago** (no pagos mixtos múltiples). `DeliveryNoteForm.tsx` envía métodos obsoletos rechazados por el backend. `create_delivery_note` sin `ORDER BY product_id`. Sin comprobante/ticket interno no fiscal renderizado. Sin pruebas vivas. |
| **13. Pagos y reembolsos** | **Parcialmente implementado** | `getDeliveryNotePayments`, `getDeliveryNoteRefunds`, `registerDeliveryNoteRefund`; `@kora/domain/mixed-payments.ts` | `registerDeliveryNoteRefundAction` en `actions/sales.ts` (sin formulario UI); pago único en `createDeliveryNoteAction` | `@kora/db` contrato; `@kora/domain` `7/7` | **`HIGH`:** pagos múltiples no conectados en `createDeliveryNoteAction`. `MEDIUM`/`LOW`: `@kora/domain/mixed-payments.ts` usa enums legacy (`CASH_VES`, `USDT_BINANCE`, `TRANSFER_VES`) distintos del contrato SQL canónico. Sin pruebas vivas. |
| **14. Tasas de cambio y conversiones** | **Implementado (con desfase en UI y sin pruebas vivas)** | `getLatestExchangeRates`, `getExchangeRatesHistory`, `registerExchangeRate`; `@kora/domain/money.ts` | `createExchangeRateAction`, `/tasas`, `QuickRateCalculator.tsx` | `@kora/db` contrato | `RateForm.tsx` sigue ofreciendo presets inválidos (`USD_BCV`, `EUR_BCV`, `PARALLEL`) que el backend ya rechaza. Sin pruebas vivas en staging. |
| **15. Caja (apertura, movimientos y cierre)** | **Parcialmente implementado** | `cash-register.ts` (apertura, cierre, historial, resumen), `cash-closures.ts`, `@kora/domain/cash-closure.ts` | `openCashRegisterAction`, `closeCashRegisterAction`; `/caja` es *placeholder* | `@kora/db` contrato; `DEF-01` tests de permisos con suscripción vencida | **`HIGH`:** `getCashRegisterSessionSummary` (`cash-register.ts:115`) filtra `!payment.is_voided`, divergiendo del cálculo real de `close_cash_register` SQL (que conserva pagos originales y resta `delivery_note_refunds`). Sin pruebas vivas en staging. |
| **16. Historial y auditoría** | **Parcialmente implementado** | `getAuditLogs` (`audit-logs.ts`, sin paginación/filtros y tipado `SupabaseClient<Database>`) y `getPlatformAuditLogs` | `GET /api/platform/audit-logs` (global) sí existe; auditoría de tenant sin API Route/Action y `/bitacora` es *placeholder* | `@kora/db` contrato para `platform_audit_logs` | Auditoría de negocio (`audit_logs`) se escribe correctamente desde RPCs, pero su consulta en backend es mínima (sin filtros ni límite) y no está conectada en `apps/web`. |
| **17. Reportes comerciales básicos** | **No implementado** | Inexistente en `@kora/db` y `@kora/domain` (solo vistas por cliente individual y cierres de caja) | Inexistente en `apps/web` (`/` home es *placeholder*) | Ninguna | **`HIGH`:** brecha directa frente al alcance definitivo del MVP (*"Reportes comerciales básicos"* y *"Consultar resultados comerciales"*). |

---

## 5. Auditoría de procesos comerciales del MVP (Actividad D)

| Proceso comercial del MVP | ¿Backend + BD lo permiten hoy? | Diagnóstico operativo |
|---|---|---|
| **1. Crear un negocio** | **Parcial (depende de cuenta previa)** | `platform_create_tenant` crea negocio + `owner` + suscripción + auditoría atómicamente, pero **requiere que el correo del `owner` ya exista en `auth.users` confirmado y con perfil** (hoy depende de alta previa manual en Auth Dashboard por estar `mailer_autoconfirm = false` y no haber `/signup`). |
| **2. Incorporar usuarios y asignar roles** | **Incompleto / intervención manual** | `add_tenant_member` y `addTenantMemberAction` exigen conocer el `user_id` UUID de un usuario ya creado en Auth + `profiles`. No existe flujo de invitación, alta de usuario ni búsqueda segura por correo. Cambio de rol, activación/desactivación y transferencia de propiedad sí existen en backend. |
| **3. Crear productos** | **Parcial** | Funciona vía `createProductAction` → `create_product` (`name`, `sku`, `unit`, `cost_usd`, `price_usd`, `min_stock_alert`, `quantity_decimals`), pero **sin categorías** (requeridas en el alcance MVP). |
| **4. Registrar inventario inicial** | **Sí (en dos pasos)** | `create_product` inicia `stock_qty = 0`; luego `registerInventoryMovementAction` (`purchase_in` o `adjustment`) registra el stock inicial con trazabilidad en `inventory_movements`. |
| **5. Registrar entradas y salidas** | **Sí (en backend)** | `registerInventoryMovementAction` → `register_inventory_movement` soporta `purchase_in`, `internal_use`, `waste` y `adjustment` (positivo/negativo) con bloqueo `FOR UPDATE` y control de stock negativo. |
| **6. Consultar existencias y alertas** | **Sí** | `getProducts` (`products.stock_qty`) y `getProductStockAlerts` (`product_stock_alerts`) funcionan y están conectados en `/inventario`. |
| **7. Registrar una venta** | **Parcial** | `create_delivery_note` y `createDeliveryNoteAction` funcionan en backend (correlativo, totales, IVA, descuento de stock, auditoría), pero `DeliveryNoteForm.tsx` envía métodos legacy inválidos y no hay documento/ticket interno no fiscal renderizado. |
| **8. Registrar uno o varios pagos** | **Incompleto en backend (`apps/web`)** | PostgreSQL (`create_delivery_note`) y `packages/db` soportan múltiples pagos mixtos con validación de efectivo vs. electrónico y cálculo de vuelto, pero **`createDeliveryNoteAction` solo lee 1 pago único**. |
| **9. Actualizar inventario de forma consistente** | **Sí (con observación `LOW`)** | Ventas (`sale_out`), anulaciones (`sale_void_in`) y movimientos manuales actualizan `products.stock_qty` e `inventory_movements` atómicamente dentro de transacciones `SECURITY DEFINER`. Observación menor: falta `ORDER BY product_id` en `create_delivery_note`. |
| **10. Consultar historial comercial** | **Parcial** | Existen `getDeliveryNotes`, `getDeliveryNoteById`, `getInventoryMovements`, vistas de compras por cliente y `getAuditLogs`, pero faltan filtros por rango de fechas en ventas/movimientos/auditoría y conectar clientes/bitácora en `apps/web`. |
| **11. Registrar devoluciones y reembolsos** | **Sí en backend (sin UI ni pruebas vivas)** | `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` (roles `owner`/`admin`, `allowInactiveSubscription: true`) están alineados con `00006`; falta formulario de reembolso en `/ventas` y validación viva en staging. |
| **12. Gestionar clientes y proveedores** | **Sí en backend (sin UI ni pruebas vivas)** | CRUD, activación/desactivación e historial existen en `packages/db` y `actions/customers.ts` / `actions/suppliers.ts`; falta conectar UI (`/clientes` placeholder, `/proveedores` ausente) y probar en vivo. |
| **13. Abrir y cerrar caja** | **Parcial (inconsistencia en resumen)** | `openCashRegisterAction` y `closeCashRegisterAction` funcionan contra los RPCs y respetan el cierre con suscripción vencida (`DEF-01`), pero `getCashRegisterSessionSummary` diverge de `close_cash_register` ante ventas anuladas (`!payment.is_voided`), y `/caja` es placeholder UI. |
| **14. Consultar resultados comerciales** | **No implementado** | No existen consultas, vistas ni endpoints de reportes comerciales del negocio (totales por período, ventas netas vs. reembolsos, resumen por canal de pago, productos más vendidos). |

---

## 6. Matriz de cobertura del MVP (Actividad G)

*(Exclusivamente dentro del alcance comercial no fiscal acordado; sin inventar porcentajes.)*

| Módulo del alcance MVP | Cobertura en BD | Cobertura en Backend | Cobertura de Pruebas | Defectos pendientes | Estado general |
|---|---|---|---|---|---|
| **Negocios y configuración** | Completa (`tenants`, `update_tenant_settings`; falta `platform_set_tenant_active`) | Incompleta (falta wrapper y action/API de `update_tenant_settings`) | Solo `tenant-context` / `select-tenant` (mocks + HTTP anónimo) | `GAP-03` (`HIGH`), `GAP-07` (`MEDIUM`) | **Incompleto** |
| **Usuarios, equipo, roles y permisos** | Completa (`tenant_memberships`, 5 RPCs, `00007`) | Parcial (falta alta/invitación/búsqueda por correo; exige UUID manual) | Contratos `@kora/db` (mocks); `0` pruebas vivas staging | `GAP-04` (`HIGH`) | **Incompleto** |
| **Productos, categorías, precios y códigos** | Incompleta (faltan **categorías**; SKU/precios/decimales sí existen) | Incompleta (sin categorías; CRUD base sí existe) | Contratos `@kora/db` (mocks); `0` pruebas vivas staging | `GAP-01` (`HIGH`) | **Incompleto** |
| **Inventario, entradas, salidas, ajustes y alertas** | Completa (`products`, `inventory_movements`, `product_stock_alerts`, triggers precisión) | Completa (`inventory.ts`, `actions/inventory.ts`) | Contratos `@kora/db` (mocks); `0` pruebas vivas staging | Sin pruebas vivas en staging | **Listo para validar en staging** |
| **Ventas (registros comerciales internos no fiscales)** | Completa (`delivery_notes`, `delivery_note_items`, `create_delivery_note`, `void_delivery_note`) | Parcial (`createDeliveryNoteAction` con pago único; sin endpoint/vista de ticket no fiscal) | Contratos `@kora/db` (mocks); `0` pruebas vivas staging | `GAP-05` (`HIGH`), `DEF-03` (`LOW`), `LOW-01` | **Parcial** |
| **Pagos y métodos de cobro** | Completa (`payments`, `delivery_note_refunds`, 5 métodos + 3 monedas) | Parcial (multi-pago no conectado en `createDeliveryNoteAction`; `@kora/domain` con enums legacy) | `@kora/domain` `7/7` (función duplicada); `@kora/db` contrato; `0` vivas | `GAP-05` (`HIGH`), `LOW-02` | **Parcial** |
| **Caja (apertura, movimientos y cierre)** | Completa (`cash_register_sessions`, `cash_closures`, triggers sesión, `open`/`close_cash_register`) | Parcial (`getCashRegisterSessionSummary` diverge en ventas anuladas) | `DEF-01` permisos cierre con suscripción vencida; `@kora/db` contrato; `0` vivas | `GAP-06` (`HIGH`) | **Parcial** |
| **Clientes e historial** | Completa (`customers` + 3 vistas de compras) | Completa en servicios/actions (sin UI conectada) | Contratos `@kora/db` (mocks); `0` pruebas vivas staging | Sin pruebas vivas en staging | **Listo para validar en staging** |
| **Proveedores** | Completa (`suppliers` + FK en `inventory_movements`) | Completa en servicios/actions (sin UI conectada) | Contratos `@kora/db` (mocks); `0` pruebas vivas staging | Sin pruebas vivas en staging | **Listo para validar en staging** |
| **Tasas de cambio y conversiones** | Completa (`exchange_rates`, `v_latest_exchange_rates`, `register_exchange_rate`) | Completa en backend (`RateForm.tsx` desfasado) | Contratos `@kora/db` (mocks); `0` pruebas vivas staging | `DEF-03` (`LOW` en formulario placeholder) | **Listo para validar en staging** |
| **Historial y auditoría** | Completa (`audit_logs`, `platform_audit_logs`) | Parcial (`platform_audit_logs` completa; `audit_logs` sin filtros/paginación ni API/Action) | Contratos `@kora/db` (`platform_audit_logs`); `0` vivas staging | `GAP-08` (`MEDIUM`) | **Parcial** |
| **Reportes comerciales básicos** | Inexistente (solo vistas de cliente individual y cierres) | Inexistente | Ninguna | `GAP-02` (`HIGH`) | **No implementado** |
| **Planes, suscripciones y límites del SaaS** | Completa (`plans`, `plan_billing_options`, `tenant_subscriptions`, entitlements SQL) | Parcial (CRUD/gestión completa; `checkTenantFeature` sin uso y errores `K0001`–`K0003` no mapeados en actions) | `DEF-01`/`DEF-02` tests web + HTTP anónimo; `@kora/db` contrato; `0` vivas | `GAP-09` (`MEDIUM`) | **Parcial / Listo para validar** |
| **Panel global `platform_admin`** | Completa (`platform_admins` deny-all, `00009`, 10 RPCs `platform_*`, bootstrap verificado) | Completa (`/platform/*`, `actions/platform.ts`, `/api/platform/*`) | `DEF-02` (`15/15` tests web + HTTP en vivo `401`); `0` vivas autenticadas | `GAP-07` (`MEDIUM`), sin pruebas vivas Fase D | **Listo para validar en staging** |

---

## 7. Estado de seguridad, RLS y aislamiento multi-tenant (Actividad E)

### 7.1 Fortalezas verificadas en código y PostgreSQL
- **Cero escrituras directas a tablas:** todas las mutaciones en BD pasan exclusivamente por 36 funciones `SECURITY DEFINER` con `SET search_path TO 'pg_catalog', 'public'` y validación interna de `auth.uid()`, membresía activa, rol y estado activo del tenant (`00006`–`00007`).
- **RLS y privilegios endurecidos (`00002`–`00005`, `00009`):** `21/21` tablas con RLS; `22` políticas `FOR SELECT TO authenticated`; `platform_admins` en deny-all; `service_role`, `anon` y `PUBLIC` con `0` privilegios en `public`; `register_customer_payment` revocada (`00005`).
- **Remediaciones `DEF-01` y `DEF-02` verificadas:**
  - `DEF-01`: `resolveTenantNavigationContext` evita el bucle infinito con suscripción vencida preservando `tenants.is_active = true`, membresía activa y el bloqueo comercial en `resolveTenantContext` / `requireTenantRole` y PostgreSQL (`assert_tenant_feature_access`).
  - `DEF-02`: todos los 6 endpoints mutadores (`POST /api/platform/plans`, `tenants`, `billing-options`, `subscriptions`, `PATCH /api/platform/subscriptions`, `PUT /api/tenant-context`) más `POST /api/select-tenant` validan sesión (`401` / `307`) y rol (`403`) **antes** de leer o validar el cuerpo (`parseJsonBody` → `400 VALIDATION_ERROR`).
- **Bootstrap de `platform_admin`:** ejecutado de forma auditable y fuera de banda (`platform_admins = 1`, `platform_audit_logs = 1`, sin RPC público ni políticas RLS sobre `platform_admins`).

### 7.2 Contraste de matriz de roles (Código vs. Base de datos)

| Operación | Roles en `apps/web` (Server Actions / API) | Roles en PostgreSQL (RPC / RLS) | Coherencia |
|---|---|---|---|
| Panel y APIs `/platform/*` | `requirePlatformAdmin` (`is_platform_admin()`) | `is_platform_admin()` (`42501`) | **Exacta** |
| Productos e inventario (`create`/`update`/`set_active`/`movement`) | `owner`, `admin`, `almacen` | `owner`, `admin`, `almacen` | **Exacta** |
| Proveedores (`create`/`update`/`set_active`) | `owner`, `admin`, `almacen` | `owner`, `admin`, `almacen` | **Exacta** |
| Clientes (`create`/`update`/`set_active`) | `owner`, `admin`, `cajero` | `owner`, `admin`, `cajero` | **Exacta** |
| Tasas de cambio (`register_exchange_rate`) | `owner`, `admin`, `cajero` | `owner`, `admin`, `cajero` | **Exacta** |
| Emisión de ventas (`create_delivery_note`) | `owner`, `admin`, `cajero` | `owner`, `admin`, `cajero` | **Exacta** |
| Anulación y reembolso (`void`/`refund`) | `owner`, `admin` (`allowInactiveSubscription: true`) | `owner`, `admin` (sin bloqueo por entitlements, `tenants.is_active = true`) | **Exacta** |
| Apertura de caja (`open_cash_register`) | `owner`, `admin`, `cajero` (suscripción activa) | `owner`, `admin`, `cajero` (`assert_tenant_feature_access`) | **Exacta** |
| Cierre de caja (`close_cash_register`) | `owner`, `admin`, `cajero` (`allowInactiveSubscription: true`) | `owner`/`admin`, o `cajero` que abrió la sesión (`tenants.is_active = true`) | **Exacta** |
| Gestión de equipo (`add`/`update`/`set_active`) | `owner` (todos menos `owner`/sí mismo); `admin` (solo `cajero`/`almacen`) | Misma jerarquía + límite `max_users` + `tenants.is_active = true` | **Exacta** |
| Transferir propiedad (`transfer_tenant_ownership`) | Solo `owner` | Solo `owner` | **Exacta** |
| Configuración de negocio (`update_tenant_settings`) | **No expuesto en `apps/web`** | `owner`, `admin` (`assert_tenant_feature_access(NULL)`) | **Brecha de cobertura (`GAP-03`)** |

### 7.3 Riesgos de seguridad pendientes de validación viva
- Ningún control de aislamiento multi-tenant (Tenant A vs. Tenant B) ni de elevación de privilegios por rol ha sido probado todavía mediante JWTs reales autenticados contra `kora-pos-staging`.
- En `apps/web/src/app/actions/platform.ts`, la validación Zod de `FormData` ocurre antes de `resolvePlatformAdminContext()` (menor relevancia que los endpoints HTTP ya corregidos en `DEF-02`, pues no ejecuta RPCs sin autorización, pero conviene alinear el mismo patrón defensivo en futuras mejoras).

---

## 8. Matriz de pruebas (Actividad F)

### 8.1 Clasificación de pruebas existentes

| Categoría | Suite / Comando | Estado actual | Evidencia real |
|---|---|---|---|
| **Validación estática** | `pnpm -r run check-types` | **`PASS`** | `3/3` paquetes (`@kora/domain`, `@kora/db`, `web`) sin errores. |
| **Validación estática (build)** | `pnpm --filter web build` | **`PASS`** | Next.js `15.5.29`, `26/26` rutas compiladas (`Middleware 95.8 kB`). |
| **Validación estática (lint)** | `pnpm --filter web lint` | **`FAIL`** | Preexistente: ESLint no configurado (`next lint` interactivo, exit `1`). |
| **Unitarias (`@kora/db`)** | `pnpm --filter @kora/db test` | **`PASS`** | `19/19` tests con mocks de cliente Supabase (no ejecutan PostgreSQL real). |
| **Unitarias (`@kora/domain`)** | `pnpm --filter @kora/domain test` | **`PASS`** | `7/7` tests *(nota: `run-tests.mjs` duplica `calculatePaymentBreakdown` en lugar de importar `src/`)*. |
| **Unitarias / Handlers (`apps/web`)** | `pnpm --filter web test` | **`PASS`** | `23/23` tests (`7` `DEF-01` + `16` `DEF-02`) ejecutando handlers/módulos reales con mocks de Supabase/cookies. |
| **HTTP / API (sin sesión)** | Sondeo local contra `next start` | **`PASS`** | `13/13` rutas privadas → `307 /login`; `8/8` `GET /api/*` → `401`; `12/12` `DEF-02` mutadores (`{}` y `{bad`) → `401`; `POST /api/select-tenant` → `307 /login`. |
| **Verificación de entorno staging** | `GET /auth/v1/settings` + catálogos `supabase-staging` | **`PASS`** | `BLK-01` (`HTTP 200`), esquema `00001`–`00009` (`PASS WITH FINDINGS`), bootstrap `platform_admin` verificado. |
| **Integración contra BD real / E2E** | Fases B–F de Fase 3.11 en `kora-pos-staging` | **`PENDIENTE`** | **0 pruebas autenticadas ejecutadas en vivo** en staging. |

### 8.2 Estado de las Fases B–F de la Fase 3.11 (qué se hizo, qué falta y qué repetir)

| Fase 3.11 | Ejecutado hasta hoy | Qué falta / qué debe repetirse ahora que `BLK-01` y `BLK-02` están resueltos |
|---|---|---|
| **Fase B (Auth y sesiones)** | Solo protección sin sesión (`next start`) y verificación `HTTP 200` en `/auth/v1/settings`. | **Ejecutar completo en vivo:** login/logout real de `qa-platform-admin@kora-staging.example.com`, persistencia/recarga, expiración, errores Auth, verificación de `handle_new_user` en usuarios de prueba adicionales, y separación `platform_admin` vs. roles tenant. |
| **Fase C (Aislamiento multi-tenant y RBAC)** | Solo inspección de código/SQL y mocks locales. | **Ejecutar completo en vivo:** aprovisionar Tenant A y Tenant B + usuarios `owner`/`admin`/`cajero`/`almacen` y probar aislamiento cross-tenant y bloqueos RBAC tanto por UI/API como por llamadas directas a PostgREST y RPC. |
| **Fase D (Plataforma global y comercial)** | Solo `DEF-02` anónimo en vivo + mocks locales. | **Ejecutar completo en vivo:** acceso a `/platform`, creación/edición/desactivación de planes, opciones `monthly`/`quarterly`/`semiannual`/`annual`, creación de tenants, asignación/sustitución/suspensión/cancelación de suscripciones, `max_users`, entitlements y `platform_audit_logs`. |
| **Fase E (Operaciones POS)** | Solo contratos `@kora/db` (mocks) y `@kora/domain`. | **Ejecutar completo en vivo:** productos, precisión decimal, entradas/salidas/alertas, clientes, proveedores, ventas, pagos simples y mixtos, anulaciones, devoluciones, apertura/cierre de caja (incluyendo cierre con suscripción vencida vs. tenant inactivo). |
| **Fase F (Seguridad RPC y PostgreSQL)** | Inspección de definiciones SQL y privilegios en catálogo (`PASS`). | **Ejecutar completo en vivo:** pruebas autenticadas de los 8 RPC críticos, manipulación de `p_tenant_id`/IDs ajenos, concurrencia, y prueba transaccional `ROLLBACK` de `00002`. |

---

## 9. Defectos y brechas conocidos clasificados por severidad

*(Escala obligatoria: `BLOCKER` · `CRITICAL` · `HIGH` · `MEDIUM` · `LOW` · `INFO`)*

| ID | Severidad | Tipo | Descripción |
|---|---|---|---|
| — | `BLOCKER` | — | Ninguno para iniciar la validación funcional en staging (`00009`, `BLK-01`, `BLK-02`, `DEF-01` y `DEF-02` ya están resueltos). |
| — | `CRITICAL` | — | Ninguno abierto en seguridad o integridad estructural de BD. |
| `GAP-01` | `HIGH` | Brecha MVP (BD + Backend) | **Faltan categorías de productos:** `public.products` y los RPC `create_product`/`update_product` no tienen categoría (el alcance definitivo del MVP incluye *"Productos, categorías, precios y códigos"*). |
| `GAP-02` | `HIGH` | Brecha MVP (BD + Backend) | **Faltan reportes comerciales básicos:** no existen vistas, RPCs ni servicios backend para resultados comerciales agregados del negocio (ventas por período, totales netos vs. reembolsos, resumen por método/moneda, productos más vendidos). |
| `GAP-03` | `HIGH` | Brecha MVP (Backend) | **`update_tenant_settings` sin exponer en backend:** el RPC existe en PostgreSQL (`owner`/`admin`), pero no tiene wrapper en `packages/db` ni Server Action/API Route en `apps/web`. |
| `GAP-04` | `HIGH` | Brecha MVP (Proceso comercial) | **Incorporación de miembros depende de intervención manual:** `add_tenant_member` y `addTenantMemberAction` exigen un `user_id` UUID de una cuenta ya registrada y confirmada en Auth; no hay flujo de alta, invitación ni resolución segura por correo. |
| `GAP-05` | `HIGH` | Defecto funcional (Backend) | **`createDeliveryNoteAction` limitado a un único pago:** no permite enviar múltiples pagos mixtos desde `FormData`, pese a que PostgreSQL (`create_delivery_note`) y `packages/db` sí los soportan. |
| `GAP-06` | `HIGH` | Defecto funcional (Backend) | **Divergencia en vista previa de cierre de caja:** `getCashRegisterSessionSummary` (`packages/db/src/queries/cash-register.ts:115`) excluye pagos con `is_voided`, mientras `close_cash_register` SQL incluye los pagos originales (`sale_payment`) y descuenta los reembolsos de `delivery_note_refunds`. |
| `VAL-01` | `HIGH` | Pruebas pendientes | **0 pruebas E2E autenticadas ejecutadas en staging** para Fases B–F de la Fase 3.11 (auth real, aislamiento Tenant A vs. B, `/platform`, POS y concurrencia de RPCs). |
| `GAP-07` | `MEDIUM` | Operación SaaS (BD + Backend) | **Sin RPC `platform_set_tenant_active`:** un `platform_admin` no puede desactivar ni reactivar `tenants.is_active` sin SQL manual (bloquea probar en flujo normal el cierre de caja con tenant inactivo). |
| `GAP-08` | `MEDIUM` | Brecha MVP (Backend) | **Auditoría del negocio (`audit_logs`) sin filtros/paginación ni capa `apps/web`:** `getAuditLogs` no acepta límite ni filtros de fecha/acción/entidad y no tiene API/Action. |
| `GAP-09` | `MEDIUM` | Backend / UX de errores | **Errores de negocio PostgreSQL (`K0001`, `K0002`, `K0003`, `check_violation` de `max_users`) y entitlements:** las Server Actions los colapsan en mensajes genéricos, y `checkTenantFeature` no se consume en `apps/web` (para `cajero`/`almacen` la suscripción no es legible por RLS). |
| `LOW-01` | `LOW` | Concurrencia SQL | `create_delivery_note` bloquea `products FOR UPDATE` sin `ORDER BY product_id` (riesgo menor de deadlock en ventas concurrentes multi-producto). |
| `LOW-02` | `LOW` | Deuda de dominio/tests | `packages/domain/src/mixed-payments.ts` usa enums legacy (`CASH_VES`, `USDT_BINANCE`, `TRANSFER_VES`) distintos del contrato SQL canónico, y `packages/domain/test/run-tests.mjs` duplica la función en vez de importar `src/`. |
| `LOW-03` | `LOW` | Desfase UI placeholder | `DeliveryNoteForm.tsx` y `RateForm.tsx` aún envían códigos/métodos legacy rechazados por el backend; `/caja`, `/clientes`, `/bitacora` y `/` son placeholders; sin páginas `/equipo`, `/proveedores` ni comprobante interno no fiscal. |
| `LOW-04` | `LOW` | UX / Tooling | `/login` redirige a `platform_admin` autenticado a `/select-tenant` en lugar de `/platform`; ESLint sin configurar (`pnpm --filter web lint` falla con exit `1`); `actions/platform.ts` valida Zod antes de `resolvePlatformAdminContext()`. |
| `INFO-01` | `INFO` | Higiene / Advisors / Git | Performance Advisors preexistentes/intencionales (`auth_rls_initplan` en 2 políticas, `multiple_permissive_policies` en 2 tablas); vista duplicada `current_exchange_rates` vs `v_latest_exchange_rates`; `SUPABASE_SERVICE_ROLE_KEY` sin uso presente en `.env`/`.env.local`; prueba `ROLLBACK` de `00002` diferida; 15 archivos modificados + nuevos sin commit en `master`. |

---

## 10. Diferencias entre documentación existente y el estado real

| Documento existente | Qué indicaba el documento | Estado real verificado hoy (`2026-12-01`) |
|---|---|---|
| `docs/audits/backend-db-closure-review.md` (versión anterior del `2026-11-30`) | `00009` pendiente de crear; `00001`–`00008` sin aplicar en staging; sin script `test` en `apps/web`; módulos operativos calificados como «Estables» sin listar categorías, reportes, `update_tenant_settings` ni multi-pago. | **Actualizado en este informe:** `00001`–`00009` ya aplicados y auditados en staging; `apps/web` ya tiene `23/23` tests; `DEF-01` y `DEF-02` resueltos; se documentan las brechas reales `GAP-01`–`GAP-09` frente al alcance MVP. |
| `docs/audits/staging-integral-validation-report.md` | Mantiene `BLK-02` abierto (`platform_admins = 0`) y `DEF-01`/`DEF-02` abiertos en la tabla de la Sección 9 (con nota de actualización solo en Sección 13 y `BLK-01`). | `BLK-01`, `BLK-02`, `DEF-01` y `DEF-02` **ya están resueltos**. `qa-platform-admin@kora-staging.example.com` existe, confirmado y auditado en `kora-pos-staging`. |
| `docs/audits/defect-remediation-report.md` | Menciona en riesgos residuales que `BLK-01` y `BLK-02` siguen pendientes. | Ambos bloqueos ya quedaron resueltos en staging. |
| `docs/audits/platform-admin-bootstrap-review.md` | Encabezado indica «NO EJECUTADO». | El bootstrap ya fue ejecutado y verificado en `kora-pos-staging` (`1` admin + `1` evento `platform_admin.bootstrapped`). |

---

## 11. Riesgos y dependencias

1. **Decisiones de alcance pendientes antes de escribir nuevas migraciones:**
   - Definir el diseño mínimo de **categorías de productos** (`GAP-01`: ¿tabla `product_categories` por tenant con FK en `products` o columna `category` simple?) y si **reportes comerciales básicos** (`GAP-02`) se resolverán con vistas/RPCs en PostgreSQL o consultas agregadas en `packages/db`.
   - Definir el mecanismo aceptado para **incorporación de usuarios del equipo** (`GAP-04`) sin romper el principio de no depender de `SUPABASE_SERVICE_ROLE_KEY` si se desea mantener 0 privilegios de `service_role` en `public` (p. ej., alta por el propio usuario + RPC `add_tenant_member_by_email` que resuelva correo confirmado en `auth.users`, análogo a `platform_create_tenant`, o flujo de invitación Auth).
2. **Entorno de staging con `mailer_autoconfirm = false`:** cualquier usuario de prueba adicional para Fases B–F deberá crearse con confirmación controlada en staging (Dashboard `Add user` con `Auto Confirm User`) sin enviar correos reales.
3. **Cambios sin commit en `master`:** conviene que el propietario realice un commit limpio de las correcciones ya probadas (`DEF-01`/`DEF-02` + tests + CLI `3.4.0` + auditorías) antes de introducir nuevas migraciones o cambios de cierre del MVP.

---

## 12. Lista priorizada de tareas pendientes

### Prioridad 1 — Validación funcional viva en staging (desbloqueada hoy)
1. Ejecutar las **Fases B, C, D, E y F** de la validación integral en vivo sobre `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) usando `qa-platform-admin@kora-staging.example.com` y dos tenants de prueba aislados (Tenant A y Tenant B con roles `owner`, `admin`, `cajero`, `almacen`), más la prueba transaccional `ROLLBACK` de `00002`.

### Prioridad 2 — Cierre de brechas `HIGH` de BD y Backend para el MVP
2. **Corregir divergencia de caja (`GAP-06`):** alinear `getCashRegisterSessionSummary` (`packages/db/src/queries/cash-register.ts`) con el criterio exacto de `close_cash_register` SQL y cubrir con test unitario el caso de venta anulada + reembolso.
3. **Habilitar múltiples pagos mixtos en `createDeliveryNoteAction` (`GAP-05`):** leer arrays de pagos en `apps/web/src/app/actions/sales.ts` manteniendo la validación estricta de pares método/moneda y cobertura con tests.
4. **Exponer configuración de negocio (`GAP-03`):** añadir `updateTenantSettings` en `packages/db` + Server Action / API Route en `apps/web` (roles `owner`/`admin`) + tests.
5. **Diseñar e implementar categorías de productos (`GAP-01`) y reportes comerciales básicos (`GAP-02`):** previa aprobación de esquema mínimo (migración `00010` si requiere cambios SQL), servicios en `packages/db` y cobertura de tests.
6. **Resolver flujo de incorporación de usuarios sin UUID manual (`GAP-04`):** definir y construir el mecanismo aprobado (p. ej., resolución segura por correo confirmado o flujo de registro/invitación) + tests.

### Prioridad 3 — Mejoras `MEDIUM` y `LOW` pre-cierre
7. Añadir RPC y flujo de plataforma para activar/desactivar `tenants.is_active` (`GAP-07`).
8. Enriquecer `getAuditLogs` con filtros/paginación y exponer lectura autorizada en `apps/web` (`GAP-08`); mejorar mapeo de errores PostgreSQL (`K0001`–`K0003`, `max_users`) en Server Actions (`GAP-09`).
9. Alinear enums y tests de `@kora/domain` (`LOW-02`), añadir `ORDER BY product_id` en `create_delivery_note` (`LOW-01`), configurar ESLint CLI en `apps/web` (`LOW-04`) y retirar `SUPABASE_SERVICE_ROLE_KEY` si no se requiere (`INFO-01`).
10. Actualizar formularios placeholder (`DeliveryNoteForm.tsx`, `RateForm.tsx`) e implementar pantallas faltantes durante la fase dedicada de frontend (`LOW-03`).

---

## 13. Criterios objetivos de cierre de BD y backend del MVP

La base de datos y el backend podrán declararse **CERRADOS** únicamente cuando se cumplan **todos** los criterios siguientes:

1. **Cobertura completa del alcance MVP:** `GAP-01` (categorías), `GAP-02` (reportes básicos), `GAP-03` (`update_tenant_settings`), `GAP-04` (incorporación de usuarios sin UUID manual), `GAP-05` (pagos múltiples en `createDeliveryNoteAction`) y `GAP-06` (consistencia de resumen de caja) resueltos y probados (o formalmente excluidos del MVP por decisión documentada del propietario).
2. **Validación viva en staging aprobada:** Fases B, C, D, E y F ejecutadas en vivo contra `kora-pos-staging` con `0` hallazgos `BLOCKER`, `CRITICAL` o `HIGH` abiertos (incluyendo aislamiento real Tenant A vs. Tenant B, RBAC por llamadas directas a API/RPC y prueba `ROLLBACK` de `00002`).
3. **Calidad técnica en verde:** `pnpm -r run check-types`, `pnpm --filter @kora/db test`, `pnpm --filter @kora/domain test`, `pnpm --filter web test` y `pnpm --filter web build` en `PASS` tras los últimos cambios, y `Supabase Security Advisors` sin alertas inesperadas.
4. **Paridad de migraciones y trazabilidad:** cualquier nueva migración (`00010+`) aplicada y re-auditada en staging sin deriva estructural, y cambios consolidados en Git por el propietario antes de pasar a producción.

---

## 14. Veredicto final

### **`READY FOR FUNCTIONAL VALIDATION`**

**Motivo:**  
La base de datos (`00001`–`00009` en `kora-pos-staging`), la conectividad de entorno (`BLK-01`), el primer `platform_admin` (`BLK-02`), la arquitectura de seguridad/RLS y las remediaciones `DEF-01` y `DEF-02` están verificados y libres de bloqueos críticos; el sistema está listo para ejecutar ahora mismo la validación funcional y de seguridad en vivo (Fases B–F) sobre staging. No se emite `READY WITH FINDINGS` porque existen **6 brechas funcionales `HIGH`** (`GAP-01` a `GAP-06`) y **0 pruebas autenticadas vivas ejecutadas todavía en staging** (`VAL-01`), requisitos indispensables antes de declarar cerrados la base de datos y el backend del MVP.
