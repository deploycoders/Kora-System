# Kora POS — Fase 3.11: Informe de Validación Integral de Staging

## 1. Identidad del proyecto y alcance

| Campo | Valor verificado |
|---|---|
| **Fase** | Fase 3.11 — Validación integral de staging (Auth + Seguridad + Multi-tenant + Funcionalidad) |
| **Fecha de ejecución** | `2026-12-01` |
| **Proyecto objetivo** | `kora-pos-staging` |
| **Project ref** | `cnezjenbqwmljvnndjhx` |
| **URL de proyecto** | `https://cnezjenbqwmljvnndjhx.supabase.co` |
| **PostgreSQL** | `17.12` (esquema `00001`–`00009` aplicado y auditado en Fase 3.10) |
| **Repositorio local** | `J:\Mis proyectos\kora` |
| **Producción (`fbcbdbsmvufgucptdmna`)** | **0 conexiones / 0 operaciones** (estrictamente aislada) |
| **Cambios DDL / Migraciones / Git** | **Ninguno** |

---

## 2. Estado inicial del repositorio (solo lectura)

Verificado mediante `git branch --show-current` y `git status --short` (sin modificar el estado Git):

- **Rama activa:** `master`
- **Modificaciones preexistentes en working tree:**
  - `M package.json`
  - `M pnpm-lock.yaml`
  - `?? docs/audits/staging-migration-application-report.md`
  - `?? docs/audits/staging-post-migration-audit.md`
  - `?? docs/audits/supabase-cli-access-diagnosis.md`

---

## 3. Configuración de entorno validada (sin secretos)

### 3.1 Archivos de entorno activos y precedencia

| Fuente | Variables presentes (sin valores) | Project ref derivado / destino | Estado |
|---|---|---|---|
| `.env` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`sb_publishable`, len 46), `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret`, len 41), `NEXT_PUBLIC_APP_URL` | `cnezjenbqwmljvnndjhx` (`STAGING`) + app local | **`PASS`** (re-verificado `2026-12-01`: `HTTP 200` en `/auth/v1/settings`) |
| `apps/web/.env.local` | Idénticas a `.env` (mismos nombres y longitudes) | `cnezjenbqwmljvnndjhx` (`STAGING`) + app local | **`PASS`** (re-verificado `2026-12-01`: `HTTP 200` en `/auth/v1/settings`) |
| Entorno del proceso (`os.environ`) | Sin variables `SUPABASE*` ni `NEXT_PUBLIC*` | N/A (sin sobrescritura) | `PASS` |
| Supabase CLI (`supabase/.temp/project-ref`) | `cnezjenbqwmljvnndjhx` | `STAGING` | `PASS` |
| `apps/web/next.config.ts` | Solo `transpilePackages: ['@kora/db', '@kora/domain']` | Sin sobrescritura de `env` | `PASS` |
| `packages/db/src/client/server.ts` | Lee `process.env.NEXT_PUBLIC_SUPABASE_URL` y `process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY` directamente | Sin valores embebidos | `PASS` |

> **Nota sobre `SUPABASE_SERVICE_ROLE_KEY`:** sigue definida en `.env` y `apps/web/.env.local`, aunque el código de Kora POS no la utiliza (confirmado en la auditoría previa). Se recomienda retirarla del entorno local de desarrollo/staging una vez corregida la clave publishable.

### 3.2 Verificación de Supabase Auth en staging (`BLK-01` — RESUELTO)

- **Hallazgo inicial:** En la primera ejecución, `GET https://cnezjenbqwmljvnndjhx.supabase.co/auth/v1/settings` devolvió `HTTP 401 Invalid API key`.
- **Re-verificación (`2026-12-01`) — `PASS`:** Tras la actualización local de las claves, tanto `.env` como `apps/web/.env.local` contienen la misma URL (`cnezjenbqwmljvnndjhx`) y la misma `NEXT_PUBLIC_SUPABASE_ANON_KEY`, sin variables de entorno del proceso sobrescribiendo (`PROCESS_ENV_OVERRIDES = []`). Ambos archivos obtuvieron respuesta exitosa contra staging:

```text
GET https://cnezjenbqwmljvnndjhx.supabase.co/auth/v1/settings
.env                -> HTTP 200 (disable_signup=False, mailer_autoconfirm=False, email_enabled=True)
apps/web/.env.local -> HTTP 200 (disable_signup=False, mailer_autoconfirm=False, email_enabled=True)
```

> Nota operativa para pruebas de Auth: `mailer_autoconfirm` está en `false` en staging, por lo que los usuarios creados mediante signup público requerirán confirmación de correo salvo confirmación controlada en staging.

---

## 4. Resumen de pruebas ejecutadas por fase

Clasificación estricta: `PASS` | `FAIL` | `BLOCKED` | `NOT TESTED`.

| Fase | Comprobación | Resultado | Motivo / Evidencia resumida |
|---|---|---|---|
| **Fase A** | Rama y estado Git (solo lectura) | `PASS` | `master`, estado documentado sin cambios Git. |
| **Fase A** | Verificación URLs `.env` y `apps/web/.env.local` → solo staging | `PASS` | Ambos apuntan exclusivamente a `cnezjenbqwmljvnndjhx`; CLI vinculada a `cnezjenbqwmljvnndjhx`; `next.config.ts` sin overrides. |
| **Fase A** | Conectividad de `NEXT_PUBLIC_SUPABASE_ANON_KEY` contra `staging /auth/v1/settings` | `PASS` | Re-verificado `2026-12-01`: **`HTTP 200`** con `.env` y `apps/web/.env.local` (`BLK-01` resuelto). |
| **Fase A** | Revisión de middleware, Auth, Server Actions, API Routes e informes previos | `PASS` | Revisión completa; detectados defectos `DEF-01` (`HIGH`), `DEF-02` (`MEDIUM`) y hallazgos `LOW`. |
| **Fase B** | Protección de rutas privadas sin sesión (HTTP en vivo `next start`) | `PASS` | `GET /login` → `200`; `13 / 13` rutas privadas (`/`, `/ventas`, `/caja`, `/inventario`, `/clientes`, `/tasas`, `/bitacora`, `/select-tenant`, `/platform`, `/platform/tenants`, `/platform/plans`, `/platform/subscriptions`, `/platform/audit`) → `307 /login`. |
| **Fase B** | Protección de endpoints `GET /api/*` y `POST /api/select-tenant` sin sesión (HTTP en vivo) | `PASS` | `8 / 8` endpoints `GET` → `401 UNAUTHENTICATED`; `POST /api/select-tenant` → `307 /login`. |
| **Fase B** | Orden de autenticación antes de validación en endpoints mutadores (`POST`/`PUT`) | `FAIL` | Reproducido en vivo: `POST /api/platform/plans` (`{}` → `400`, `{bad` → `500`) y `PUT /api/tenant-context` (`{}` → `400`) en vez de `401` (`DEF-02`). |
| **Fase B** | Registro, login, logout, persistencia/recarga de sesión, expiración, errores Auth y trigger `handle_new_user` en vivo | `BLOCKED` | Bloqueado por **Bloqueo #1** (`401 Invalid API key` en staging). Además, no existe página `/signup` en `apps/web`. Definición SQL de `handle_new_user` verificada por catálogo. |
| **Fase B** | Separación `platform_admin` vs. roles de tenant en vivo | `BLOCKED` | Bloqueado por **Bloqueo #1** y **Bloqueo #2** (`0` filas en `platform_admins` y `auth.users`). |
| **Fase C** | Aislamiento multi-tenant (Tenant A vs. Tenant B) y matriz RBAC en vivo vía UI/API/RPC | `BLOCKED` | Bloqueado por **Bloqueo #1** y **Bloqueo #2** (no pueden crearse tenants vía flujo normal sin `platform_admin` bootstrappeado). |
| **Fase D** | Flujos completos de `/platform` (planes, billing options, tenants, suscripciones, auditoría) en vivo | `BLOCKED` | Bloqueado por **Bloqueo #1** y **Bloqueo #2** (`platform_admins = 0`; bootstrap pospuesto por instrucción hasta diseñar y aprobar procedimiento). |
| **Fase E** | Operaciones POS en vivo (productos, inventario, clientes, proveedores, ventas, pagos, devoluciones, caja) | `BLOCKED` | Bloqueado por **Bloqueo #1** y **Bloqueo #2** (requiere tenants activos con suscripción y usuarios autenticados). |
| **Fase F** | Inspección de definiciones SQL, `search_path`, permisos `EXECUTE` y guardias internas de los RPC críticos en staging | `PASS` | Verificados vía `pg_get_functiondef` en `supabase-staging`: todos los RPC críticos validan `auth.uid()`, rol/membresía, estado activo y `search_path = pg_catalog, public`. Detectado riesgo menor de lock order en `create_delivery_note` (`LOW-01`). |
| **Fase F** | Pruebas vivas de invocación autenticada, manipulación de parámetros y concurrencia sobre RPCs | `BLOCKED` | Bloqueado por **Bloqueo #1** y **Bloqueo #2**. |
| **Fase G** | `pnpm -r run check-types` | `PASS` | `3 / 3` paquetes (`@kora/domain`, `@kora/db`, `web`) sin errores TypeScript. |
| **Fase G** | `pnpm --filter @kora/db test` | `PASS` | `19 / 19` tests aprobados (`0` fallos). |
| **Fase G** | `pnpm --filter @kora/domain test` | `PASS` | `7 / 7` tests aprobados (`0` fallos). |
| **Fase G** | `pnpm --filter web build` | `PASS` | Compilación Next.js `15.5.29` exitosa (`26/26` rutas, `Middleware 95.8 kB`). |
| **Fase G** | `pnpm --filter web lint` | `FAIL` | Preexistente: ESLint no está configurado en `apps/web` (`next lint` abre asistente interactivo y termina con código `1`). No se modificó configuración. |

---

## 5. Evidencia técnica detallada

### 5.1 Pruebas HTTP reales sobre `apps/web` compilado (`next start -H 127.0.0.1 -p 3199`)

Servidor iniciado y sondeado sin cookies de sesión (y detenido inmediatamente al finalizar):

```text
SERVER_READY: True
GET /login                    -> 200 loc=
GET /                         -> 307 loc=http://localhost:3199/login
GET /ventas                   -> 307 loc=http://localhost:3199/login
GET /caja                     -> 307 loc=http://localhost:3199/login
GET /inventario               -> 307 loc=http://localhost:3199/login
GET /clientes                 -> 307 loc=http://localhost:3199/login
GET /tasas                    -> 307 loc=http://localhost:3199/login
GET /bitacora                 -> 307 loc=http://localhost:3199/login
GET /select-tenant            -> 307 loc=http://localhost:3199/login
GET /platform                 -> 307 loc=http://localhost:3199/login
GET /platform/tenants         -> 307 loc=http://localhost:3199/login
GET /platform/plans           -> 307 loc=http://localhost:3199/login
GET /platform/subscriptions   -> 307 loc=http://localhost:3199/login
GET /platform/audit           -> 307 loc=http://localhost:3199/login

GET /api/auth/me                           -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
GET /api/tenants                           -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
GET /api/tenant-context                    -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
GET /api/platform/tenants                  -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
GET /api/platform/plans                    -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
GET /api/platform/billing-options          -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
GET /api/platform/subscriptions?tenantId=… -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
GET /api/platform/audit-logs               -> 401 {"error":{"code":"UNAUTHENTICATED","message":"Debes iniciar sesión para continuar."}}
POST /api/select-tenant                    -> 307 loc=http://localhost:3199/login

# Evidencia reproducible de DEF-02 (validación/JSON antes de autenticación):
POST /api/platform/plans (body: "{}")      -> 400 {"error":{"code":"VALIDATION_ERROR","message":"Los datos enviados no son válidos."}}
POST /api/platform/plans (body: "{bad")    -> 500 {"error":{"code":"INTERNAL_ERROR","message":"Ocurrió un error inesperado."}}
PUT  /api/tenant-context (body: "{}")      -> 400 {"error":{"code":"VALIDATION_ERROR","message":"Los datos enviados no son válidos."}}
```

### 5.2 Suite de calidad de aplicación (Fase G)

- `pnpm -r run check-types`: `0` errores en `packages/domain`, `packages/db`, `apps/web`.
- `pnpm --filter @kora/db test`: `19/19` tests en `252.9 ms` (`0` fallos).
- `pnpm --filter @kora/domain test`: `7/7` tests de pagos mixtos y redondeo en `10.6 ms` (`0` fallos).
- `pnpm --filter web build`: `Next.js 15.5.29`, compilación limpia en `6.6 s`, `26/26` páginas generadas (`○ /login`, `○ /_not-found`, resto dinámicas `ƒ`).
- `pnpm --filter web lint`: fallo preexistente por ausencia de configuración ESLint en `apps/web` (no alterado).

### 5.3 Inspección SQL en vivo en `kora-pos-staging` (solo lectura)

Verificadas definiciones completas mediante `pg_get_functiondef` en `supabase-staging`:

- **Auth / Perfiles:** `handle_new_user()` inserta en `public.profiles (id, full_name, email)` con `ON CONFLICT (id) DO NOTHING`, `SECURITY DEFINER`, `search_path = pg_catalog, public`, sin `EXECUTE` para roles cliente.
- **Plataforma:** `platform_create_tenant`, `platform_create_plan`, `platform_assign_subscription`, `platform_replace_subscription`, `platform_set_subscription_status` validan `v_admin_id IS NULL OR NOT public.is_platform_admin()` con `ERRCODE = '42501'`, registran auditoría en `platform_audit_logs` y `audit_logs`, y `platform_create_tenant` exige correo único en `auth.users` con `email_confirmed_at IS NOT NULL` y fila en `public.profiles`.
- **Entitlements y membresías:** `_get_tenant_effective_entitlements`, `assert_tenant_feature_access`, `tenant_has_feature`, `has_tenant_role`, `is_tenant_member`, `add_tenant_member`, `set_tenant_member_active`, `update_tenant_member_role`, `transfer_tenant_ownership` verifican `auth.uid()`, membresía activa, rol y `tenants.is_active = true` (con `00007` confirmado).
- **POS y caja:** `create_delivery_note`, `void_delivery_note`, `register_delivery_note_refund`, `open_cash_register`, `close_cash_register`, `register_inventory_movement` imponen validación de rol, pertenencia de `product_id`/`customer_id`/`supplier_id` al `p_tenant_id` y consistencia transaccional (`00006` confirmado).
- **RPC revocado (`00005`):** `register_customer_payment` mantiene `EXECUTE = false` para `PUBLIC`, `anon`, `authenticated` y `service_role`.

---

## 6. Matriz de roles y permisos

| Capacidad / Operación | `anon` | `platform_admin` (sin membresía tenant) | `owner` | `admin` | `cajero` | `almacen` | Verificación código/SQL | Ejecución viva staging |
|---|---|---|---|---|---|---|---|---|
| Acceso a rutas privadas UI | Redirige `/login` | `/platform` permitido | Dashboard permitido | Dashboard permitido | Dashboard permitido | Dashboard permitido | `PASS` | `PASS` (solo `anon`) / `BLOCKED` (autenticados) |
| Lectura global `tenants` / `plans` / `platform_audit_logs` | Denegado (`0` grants) | Permitido (`00009` + RLS) | Solo su tenant | Solo su tenant | Solo su tenant | Solo su tenant | `PASS` | `BLOCKED` |
| Escritura directa en tablas `public.*` | Denegado | Denegado (solo vía RPCs `platform_*`) | Denegado (solo vía RPCs) | Denegado | Denegado | Denegado | `PASS` (Fase 3.10) | `BLOCKED` |
| Operaciones operativas POS de un tenant ajeno | Denegado | Denegado (`has_tenant_role` = false) | Denegado (aislado por tenant) | Denegado | Denegado | Denegado | `PASS` | `BLOCKED` |
| Crear/actualizar productos e inventario | Denegado | Denegado | Permitido | Permitido | Denegado | Permitido | `PASS` | `BLOCKED` |
| Crear/actualizar proveedores | Denegado | Denegado | Permitido | Permitido | Denegado | Permitido | `PASS` | `BLOCKED` |
| Crear/actualizar clientes | Denegado | Denegado | Permitido | Permitido | Permitido | Denegado | `PASS` | `BLOCKED` |
| Registrar tasas de cambio | Denegado | Denegado | Permitido | Permitido | Permitido | Denegado | `PASS` | `BLOCKED` |
| Crear notas de entrega / abrir y cerrar caja | Denegado | Denegado | Permitido | Permitido | Permitido | Denegado | `PASS` | `BLOCKED` |
| Anular notas de entrega / registrar reembolsos | Denegado | Denegado | Permitido | Permitido | Denegado | Denegado | `PASS` | `BLOCKED` |
| Gestionar equipo (`add`/`update`/`set_active`) | Denegado | Denegado | Permitido (todos menos sí mismo/`owner`) | Solo `cajero`/`almacen` (no `owner` ni otros `admin`) | Denegado | Denegado | `PASS` | `BLOCKED` |
| Transferir propiedad (`transfer_tenant_ownership`) | Denegado | Denegado | Permitido (solo `owner` actual) | Denegado | Denegado | Denegado | `PASS` | `BLOCKED` |

---

## 7. Matriz de aislamiento entre tenants

| Vector de aislamiento | Mecanismo en PostgreSQL + Backend | Verificación código/SQL | Ejecución viva staging |
|---|---|---|---|
| Lectura `SELECT` de tablas/vistas operativas entre Tenant A y Tenant B | RLS habilitado en `21/21` tablas + 6 vistas `security_invoker=true` + políticas `is_tenant_member(tenant_id)` para `authenticated` | `PASS` (Fase 3.10) | `BLOCKED` |
| Escritura directa (`INSERT`/`UPDATE`/`DELETE`) sobre cualquier tabla | `authenticated` solo posee `SELECT`; `anon`/`PUBLIC`/`service_role` poseen `0` privilegios | `PASS` (Fase 3.10) | `BLOCKED` |
| Invocación directa de RPC pasando `p_tenant_id` ajeno | Todos los RPC operativos exigen `has_tenant_role(p_tenant_id, ...)` y/o `assert_tenant_feature_access(p_tenant_id, ...)` con `auth.uid()` | `PASS` | `BLOCKED` |
| Manipulación de `product_id` / `customer_id` / `supplier_id` de otro tenant dentro de RPC | Verificado en SQL: `WHERE id = ... AND tenant_id = p_tenant_id` en `create_delivery_note`, `register_inventory_movement`, etc. | `PASS` | `BLOCKED` |
| Manipulación de cookie `kora_tenant_id` o `PUT /api/tenant-context` con UUID ajeno | `resolveTenantContext` consulta `getUserMembershipInTenant(client, user.id, tenantId)` y devuelve `403 FORBIDDEN` si no hay membresía activa | `PASS` | `BLOCKED` |
| Acceso de `platform_admin` a datos operativos de tenants | `platform_admin` solo puede leer `tenants`, `plans`, `plan_billing_options`, `tenant_subscriptions`, `platform_audit_logs`; no tiene bypass sobre tablas operativas ni RPCs de POS | `PASS` | `BLOCKED` |

---

## 8. Estado de flujos funcionales y cobertura UI actual

Al auditar `apps/web/src/app/`, se constató el estado real de cada superficie funcional frente al plan de pruebas:

- **Implementados con formularios/acciones conectados:** `/login`, `/select-tenant`, `/platform` (`/plans`, `/tenants`, `/subscriptions`, `/audit`), `/inventario` (productos y movimientos), `/tasas`, `/ventas` (emisión de nota con pago único y anulación).
- **Actualmente en estado *placeholder* UI (backend/actions existen, UI aún pendiente):**
  - `/caja` (`apps/web/src/app/(dashboard)/caja/page.tsx`): botón deshabilitado; sin formulario conectado a `openCashRegisterAction` / `closeCashRegisterAction`.
  - `/clientes` (`apps/web/src/app/(dashboard)/clientes/page.tsx`): botón deshabilitado; sin formulario conectado a `customers.ts`.
  - `/bitacora` (`apps/web/src/app/(dashboard)/bitacora/page.tsx`): vista estática sin tabla conectada.
  - `/` (`apps/web/src/app/(dashboard)/page.tsx`): tarjetas *placeholder* (`Placeholder Bs.`, `$0.00`, `Abierta`).
- **Sin ruta UI actualmente:** `/signup` (registro), `/equipo` (acciones en `actions/members.ts`), `/proveedores` (acciones en `actions/suppliers.ts`), reembolsos en `/ventas` (acción `registerDeliveryNoteRefundAction` existe, pero `ventas/page.tsx` no renderiza formulario de reembolso) y pagos mixtos múltiples en `createDeliveryNoteAction` (solo lee una entrada de pago desde `FormData`, aunque `create_delivery_note` SQL y `@kora/db` soportan múltiples pagos).

---

## 9. Errores, bloqueos y hallazgos con causa raíz

### Bloqueos operativos (impiden pruebas vivas autenticadas)

| ID | Severidad | Tipo | Descripción y causa raíz |
|---|---|---|---|
| `BLK-01` | `CRITICAL` → **RESUELTO (`PASS`)** | Configuración | Inicialmente `NEXT_PUBLIC_SUPABASE_ANON_KEY` devolvía `HTTP 401 Invalid API key`. **Re-verificado `2026-12-01` (`PASS`):** tanto `.env` como `apps/web/.env.local` apuntan a `cnezjenbqwmljvnndjhx`, sin overrides de proceso, y responden **`HTTP 200`** en `/auth/v1/settings` (`disable_signup=False`, `mailer_autoconfirm=False`, `email_enabled=True`). |
| `BLK-02` | `HIGH` | Datos / Bootstrap | `kora-pos-staging` tiene `0` filas en `auth.users` y `0` filas en `public.platform_admins`. Como `platform_admins` es deny-all y ningún RPC público puede crear el primer administrador ni crear tenants sin ser `platform_admin`, Fases C, D, E y F vivas quedan bloqueadas hasta aprobar y ejecutar el procedimiento de bootstrap. |

### Defectos y hallazgos de código identificados

| ID | Severidad | Categoría | Ubicación | Descripción y causa raíz |
|---|---|---|---|---|
| `DEF-01` | `HIGH` | Lógica de contexto / UX | `apps/web/src/app/(dashboard)/layout.tsx:44`, `apps/web/src/app/api/select-tenant/route.ts:29`, `apps/web/src/app/actions/auth.ts:54`, `apps/web/src/app/select-tenant/page.tsx:33` | **Bucle infinito y bloqueo de cierre de caja con suscripción vencida:** Aunque `closeCashRegisterAction`, `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` pasan `{ allowInactiveSubscription: true }` para permitir operaciones correctivas cuando la suscripción expira (si `tenants.is_active = true`), `DashboardLayout`, `/api/select-tenant` y `selectTenantAction` llaman a `resolveTenantContext` **sin** esa opción. Cuando un usuario con 1 tenant tiene suscripción expirada/suspendida: `DashboardLayout` redirige a `/select-tenant`, que renderiza `AutoSelectForm`, que hace `POST /api/select-tenant`, que falla por `SUBSCRIPTION_INACTIVE` y vuelve a redirigir a `/select-tenant` indefinidamente, impidiendo entrar a `/caja` o `/ventas`. |
| `DEF-02` | `MEDIUM` | Seguridad HTTP (reproducido en vivo) | `apps/web/src/app/api/platform/plans/route.ts:56`, `tenants/route.ts:37`, `billing-options/route.ts:41`, `subscriptions/route.ts:48,70`, `tenant-context/route.ts:53` | **Parseo y validación del body antes de autenticar:** Los 6 handlers `POST`/`PUT`/`PATCH` ejecutan `await request.json()` y validación Zod antes de llamar a `requirePlatformAdmin` / `requireAuthenticatedUser`. En pruebas HTTP en vivo, peticiones anónimas devolvieron `400 VALIDATION_ERROR` (exponiendo validación de esquema sin sesión) y `500 INTERNAL_ERROR` (ante JSON malformado) en lugar de `401 UNAUTHENTICATED`. |
| `LOW-01` | `LOW` | Concurrencia SQL | `public.create_delivery_note` (baseline `00001`) | El bucle que bloquea `public.products FOR UPDATE` recorre `p_items` en el orden JSON de entrada sin `ORDER BY product_id`, a diferencia de `void_delivery_note` (corregido en `00006`). Bajo ventas concurrentes con múltiples productos en orden inverso existe riesgo menor de deadlock. |
| `LOW-02` | `LOW` | UX Auth | `apps/web/src/middleware.ts:58-63` | Si un `platform_admin` autenticado sin cookie `kora_tenant_id` navega a `/login`, el middleware lo redirige a `/select-tenant` en lugar de `/platform` (el usuario puede entrar luego vía el botón de `/select-tenant`, pero es un paso extra). |
| `LOW-03` | `LOW` | Alcance UI / Action | `apps/web/src/app/actions/sales.ts:106-143`, páginas `/caja`, `/clientes`, `/bitacora`, `/` | `createDeliveryNoteAction` solo acepta un pago único desde `FormData` (no pagos mixtos múltiples pese a que el dominio y la BD los soportan), y los módulos `/caja`, `/clientes`, `/bitacora`, `/equipo`, `/proveedores` y `/signup` aún no tienen formularios UI completos. |
| `LOW-04` | `LOW` | Tooling (preexistente) | `apps/web/package.json` | `pnpm --filter web lint` falla con código `1` porque ESLint no está configurado y `next lint` (deprecado para Next.js 16) intenta lanzar el asistente interactivo. |

---

## 10. Propuesta de procedimiento de bootstrap del primer `platform_admin` (diseño previo a ejecución)

Conforme a la restricción adicional (*"No crear todavía el primer `platform_admin` sin diseñar y presentar previamente el procedimiento de bootstrap"*), **no se creó ningún registro**. Se propone el siguiente procedimiento controlado y auditable para staging (y reutilizable como runbook de producción):

1. **Prerrequisitos:**
   - Corregir `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env` y `apps/web/.env.local` con la clave publishable real de `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) y verificar `GET /auth/v1/settings` → `HTTP 200`.
   - Verificar en el Dashboard de Auth de `kora-pos-staging` la configuración de **Email Confirmation** (para cuentas de prueba sin correo real, usar confirmación controlada en staging o cuentas de prueba bajo dominio controlado del equipo, sin enviar correos a terceros).
2. **Paso 1 — Crear la cuenta Auth del administrador inicial (flujo estándar de Auth):**
   - Crear el usuario designado (p. ej. `qa-platform-admin@kora-staging.local` en staging, o el correo corporativo real en producción) mediante Supabase Auth Dashboard (`Authentication → Users → Add user`, marcando *Auto Confirm User* en staging para evitar correos reales).
3. **Paso 2 — Verificar creación automática de perfil por `handle_new_user`:**
   - Confirmar en modo lectura que el trigger `on_auth_user_created` generó exactamente 1 fila en `public.profiles` con el mismo `id` y `email`, y que `auth.users.email_confirmed_at IS NOT NULL`.
4. **Paso 3 — Promoción controlada e idempotente a `platform_admins` (única escritura privilegiada de bootstrap):**
   - Ejecutar exclusivamente desde el canal administrativo autorizado (`postgres` vía SQL Editor o MCP staging previa autorización expresa) una sentencia parametrizada e idempotente que:
     1. Verifique que el correo identifica exactamente 1 usuario confirmado en `auth.users` con perfil en `public.profiles`.
     2. Inserte únicamente `(user_id)` en `public.platform_admins` con `ON CONFLICT (user_id) DO NOTHING`.
     3. Registre un evento explícito en `public.platform_audit_logs` (`action = 'platform_admin.bootstrapped'`, `entity_type = 'platform_admin'`, `entity_id = user_id`) para trazabilidad completa.
   - **No** abrir políticas RLS ni crear RPCs públicos de autopromoción (preservar `platform_admins` en modo deny-all).
5. **Paso 4 — Verificación post-bootstrap:**
   - Iniciar sesión con la cuenta bootstrappeada en `apps/web`, confirmar `GET /api/auth/me` → `isPlatformAdmin: true`, redirección automática a `/platform`, y acceso a `/api/platform/tenants` (`200 OK`).
6. **Paso 5 — Aprovisionamiento de cuentas y tenants de prueba (Fases B–F):**
   - Crear cuentas de prueba adicionales confirmadas en Auth para `owner-a`, `admin-a`, `cajero-a`, `almacen-a` y `owner-b`.
   - Usar exclusivamente los flujos normales de `/platform` (RPCs `platform_create_plan`, `platform_create_billing_option`, `platform_create_tenant`) para crear Plan de prueba, Tenant A y Tenant B con prefijo identificable (`[QA-3.11]`).

---

## 11. Archivos modificados y datos de prueba creados

- **Archivos de código, configuración o migraciones modificados:** **Ninguno (0)**.
- **Archivo creado:** únicamente este informe `docs/audits/staging-integral-validation-report.md`.
- **Datos de prueba creados en `kora-pos-staging`:** **Ninguno (0 filas)**. Verificado al cierre mediante `SELECT` en `supabase-staging`:
  - `auth_users = 0`, `profiles = 0`, `platform_admins = 0`, `tenants = 0`, `plans = 0`, `delivery_notes = 0`, `cash_sessions = 0`.

---

## 12. Riesgos pendientes y recomendaciones priorizadas

1. ~~**[P0 — Bloqueante inmediato]**~~ **RESUELTO (`2026-12-01`):** `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env` y `apps/web/.env.local` confirmada con `HTTP 200` en `https://cnezjenbqwmljvnndjhx.supabase.co/auth/v1/settings` (`BLK-01` cerrado; opcionalmente retirar `SUPABASE_SERVICE_ROLE_KEY` si no se requiere).
2. **[P0 — Bloqueante de Fases C–F]** Aprobar el procedimiento de bootstrap de la Sección 10 para crear el primer `platform_admin` de pruebas en staging y así desbloquear la ejecución real de Fases B, C, D, E y F.
3. **[P1 — Alto (`DEF-01`)]** Corregir la incoherencia de `allowInactiveSubscription` entre `DashboardLayout` / `/api/select-tenant` / `selectTenantAction` / `AutoSelectForm` y las acciones correctivas (`closeCashRegisterAction`, `voidDeliveryNoteAction`, `registerDeliveryNoteRefundAction`), evitando bucles de redirección y permitiendo un modo restringido de cierre de caja/correcciones cuando la suscripción haya vencido pero `tenants.is_active = true`.
4. **[P2 — Medio (`DEF-02`)]** Mover `requirePlatformAdmin(supabase)` / `requireAuthenticatedUser(supabase)` **antes** de `await request.json()` y la validación Zod en los 6 endpoints mutadores (`POST/PATCH /api/platform/*` y `PUT /api/tenant-context`), además de capturar `SyntaxError` de `request.json()` como `400 VALIDATION_ERROR`.
5. **[P3 — Bajo (`LOW-01` a `LOW-04`)]**
   - Añadir `ORDER BY product_id` al bloqueo de productos en `create_delivery_note` en una futura migración de mantenimiento.
   - Soportar múltiples pagos en `createDeliveryNoteAction` y completar las pantallas UI aún en estado *placeholder* (`/caja`, `/clientes`, `/bitacora`, `/equipo`, `/proveedores`).
   - Configurar ESLint CLI en `apps/web` para migrar desde `next lint`.

---

## 13. Dictamen final

### **`NOT READY`**

**Justificación:**

- **Base de ingeniería y esquema (`PASS`):** El monorepo compila limpiamente (`check-types` 3/3 `PASS`, `@kora/db` 19/19 `PASS`, `@kora/domain` 7/7 `PASS`, `next build` `PASS`), el esquema `00001`–`00009` en staging mantiene integridad total y la protección HTTP sin sesión de las 13 rutas privadas y los 8 endpoints `GET /api/*` funciona correctamente en vivo.
- **Motivos de `NOT READY`:**
  1. ~~**Bloqueo crítico de entorno (`BLK-01`):**~~ **Resuelto (`PASS`, `2026-12-01`)** — `/auth/v1/settings` en `cnezjenbqwmljvnndjhx` responde `HTTP 200` para `.env` y `apps/web/.env.local`.
  2. ~~**Bloqueo alto de datos/bootstrap (`BLK-02`):**~~ **Resuelto (`PASS`, `2026-12-01`)** — `qa-platform-admin@kora-staging.example.com` creado, confirmado y promovido a `public.platform_admins` con auditoría registrada.
  3. **Defectos de aplicación (`DEF-01` HIGH y `DEF-02` MEDIUM):** Remediados en código y verificados con 23 tests unitarios + 13 pruebas HTTP en vivo en `docs/audits/defect-remediation-report.md`.
  4. ~~**Bloqueo de ejecución autenticada (`BLK-03`, Fase 3.12):**~~ **Resuelto (`PASS`, `2026-12-01`)** — Validación manual autenticada de B + D completada por el usuario y documentada en la Sección 14 junto con la auditoría de Fase C.

---

## 14. Fase 3.12 / 3.13 — Validación autenticada inicial de staging (B + D) y Auditoría Multi-Tenant (Fase C)

**Fecha de actualización:** `2026-12-01`  
**Proyecto verificado (`supabase-staging/get_project_url`):** `https://cnezjenbqwmljvnndjhx.supabase.co` (`cnezjenbqwmljvnndjhx`, `kora-pos-staging`)  
**Alcance:** Cierre documentado de Fase B (Autenticación real) y Fase D (Panel global `/platform` en solo lectura) + Auditoría de aislamiento multi-tenant (Fase C, solo lectura y pruebas unitarias). Sin iniciar Fases E ni F; sin crear tenants/usuarios de prueba; sin escrituras SQL/RPC ni cambios de lógica de producción, `.env` o Git.

### 14.1 Estado de `BLK-03` y verificación de proyecto

| Elemento | Tipo de verificación | Resultado | Detalle |
|---|---|---|---|
| Identidad de staging (`supabase-staging/get_project_url`) | Real contra `supabase-staging` | **`PASS`** | Confirmado `https://cnezjenbqwmljvnndjhx.supabase.co` (`cnezjenbqwmljvnndjhx`). |
| Entorno `.env` y `apps/web/.env.local` | Inspección local (sin valores) | **`PASS`** | Ambos apuntan exclusivamente a `cnezjenbqwmljvnndjhx` (`0` overrides de proceso). |
| Cuenta `qa-platform-admin@kora-staging.example.com` | SQL solo lectura en staging | **`PASS`** | `fc95d7ca-f8ae-47d4-9372-c59958bfe37b`, `email_confirmed = true`, `has_profile = true`, `platform_admins = 1`, `bootstrap_audit_count = 1`. |
| **`BLK-03` (acceso autenticado a `qa-platform-admin`)** | **RESUELTO** (`2026-12-01`) | **`PASS`** | El propietario restableció el acceso y completó la validación manual autenticada de Fase B y Fase D en staging. |

### 14.2 Matriz de pruebas de Fase B y Fase D (diferenciando origen de evidencia)

| Comprobación | Origen de evidencia | Resultado | Detalle |
|---|---|---|---|
| **B.1 — Login con `qa-platform-admin@kora-staging.example.com`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Inicio de sesión real satisfactorio contra `kora-pos-staging`. |
| **B.2 — Persistencia de sesión después de recargar** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Sesión conservada correctamente tras recargar la aplicación. |
| **B.3 — Acceso a `/platform`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Acceso satisfactorio al panel global `platform_admin`. |
| **B.4 — Ausencia de redirección incorrecta a `/select-tenant`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | El `platform_admin` ingresó a `/platform` sin ser redirigido a `/select-tenant`. |
| **B.5 — Protección de rutas privadas sin sesión** | Prueba HTTP automatizada local (`next start`) + manual post-logout | **`PASS`** | `13/13` rutas privadas → `307 /login`; `8/8` `GET /api/*` y `12/12` mutadores `DEF-02` → `401 UNAUTHENTICATED`; `POST /api/select-tenant` → `307 /login`. |
| **B.6 — Cierre de sesión y protección posterior** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Cierre de sesión correcto y protección posterior de rutas privadas verificada. |
| **D.1 — Visualización de `/platform`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Panel principal cargado correctamente en modo solo lectura. |
| **D.2 — Visualización de `/platform/plans`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Vista de planes y opciones de facturación cargada correctamente sin errores. |
| **D.3 — Visualización de `/platform/tenants`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Vista de negocios cargada correctamente (confirma en vivo la política `00009` `tenants_select_platform_admin`). |
| **D.4 — Visualización de `/platform/subscriptions`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Vista de suscripciones cargada correctamente sin errores. |
| **D.5 — Visualización de `/platform/audit`** | Prueba manual autenticada confirmada por el usuario | **`PASS`** | Vista de auditoría global cargada correctamente en modo solo lectura. |
| **D.6 — Bloqueo de usuario autenticado NO `platform_admin`** | Pruebas automatizadas (`pnpm --filter web test`) + inspección de código + SQL solo lectura (`pg_policies`) | **`PASS`** *(automatizado / SQL)* · **`NOT TESTED`** *(sin 2.º usuario real)* | `pnpm --filter web test` (`28/28 PASS`) valida `403 FORBIDDEN` en `GET`/`POST`/`PATCH` de `/api/platform/*` para usuario autenticado no-admin; `PlatformLayout`, `actions/platform.ts` y `pg_policies` en `kora-pos-staging` exigen `is_platform_admin()`. |

*(Nota de rigor: las comprobaciones B.1–B.4, B.6 y D.1–D.5 corresponden a pruebas manuales autenticadas confirmadas por el usuario; no se capturaron ni se inventan trazas HTTP internas ni payloads de respuesta de esa sesión manual.)*

### 14.3 Resumen de Fase C — Auditoría de aislamiento multi-tenant

Informe detallado en `docs/audits/tenant-isolation-validation-report.md`.

- **SQL solo lectura en `kora-pos-staging`:** verificadas `21/21` tablas con RLS habilitado, `22` políticas `SELECT TO authenticated`, `6/6` vistas `security_invoker=true`, `49/49` funciones con `search_path` fijo y `0` grants de escritura para `PUBLIC`/`anon`/`authenticated`/`service_role`.
- **Pruebas automatizadas locales (mocks — no sustituyen dos tenants reales):** `pnpm --filter web test` (`28/28 PASS`, incluidas 5 nuevas pruebas de aislamiento/RBAC en `apps/web/test/tenant-isolation-rbac.test.mjs`), `pnpm --filter @kora/db test` (`19/19 PASS`), `pnpm --filter @kora/domain test` (`7/7 PASS`), `pnpm -r run check-types` (`3/3 PASS`).
- **Hallazgos de Fase C:** `0 CRITICAL`, `0 HIGH`, `1 MEDIUM` (`ISO-01`: `voidDeliveryNoteAction` / `void_delivery_note` no contrasta `delivery_note_id` contra `resolved.tenantId` para usuarios `owner`/`admin` en múltiples tenants), `4 LOW` (`ISO-02` oráculo menor UUID/lock en `void_delivery_note`; `ISO-03` defensa en profundidad en `page.tsx` de `/platform` y `DashboardLayout`; `ISO-04` validación UUID previa en actions; `ISO-05` orden Zod vs. auth en `actions/platform.ts`).
- **Limitación pendiente:** las pruebas cruzadas reales en vivo entre **dos tenants reales (Tenant A vs. Tenant B)** no se ejecutaron aún porque la creación de tenants y usuarios de prueba está fuera del alcance de esta fase.

### 14.4 Veredicto de Fase 3.13

- **Fase B + Fase D (solo lectura):** **`PASS`** (`BLK-03` resuelto; validación autenticada manual confirmada + verificaciones automatizadas y SQL en verde).
- **Fase C (Aislamiento multi-tenant):** **`PASS WITH FINDINGS`** (`0 CRITICAL`, `0 HIGH`, `1 MEDIUM` `ISO-01`, `4 LOW`; pendiente validación cruzada real con dos tenants una vez autorizada la creación de datos de prueba).
