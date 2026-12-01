# Kora POS — Informe de Remediación de DEF-01 y DEF-02

**Fecha:** `2026-12-01`  
**Alcance:** Solo código de aplicación (`apps/web`). Sin cambios en base de datos, migraciones, políticas RLS, funciones PostgreSQL, archivos `.env` ni operaciones Git.  
**Referencia:** `docs/audits/staging-integral-validation-report.md`

---

## 1. Resumen ejecutivo

Se corrigieron y verificaron con pruebas automatizadas y HTTP en vivo los dos defectos de aplicación priorizados:

| ID | Severidad | Estado | Verificación |
|---|---|---|---|
| **DEF-01** | `HIGH` | **RESUELTO** | 7 suites de pruebas en `apps/web/test/def01-tenant-context.test.mjs` (`PASS`) + `check-types` + `next build`. |
| **DEF-02** | `MEDIUM` | **RESUELTO** | 16 suites de pruebas en `apps/web/test/def02-api-auth-order.test.mjs` (`PASS`) + 13/13 comprobaciones HTTP en vivo contra `next start` (`PASS`) + `check-types` + `next build`. |

---

## 2. Causa raíz

### DEF-01 — Bucle de redirección y bloqueo de contexto con suscripción inactiva

1. `resolveTenantContext` rechazaba por defecto cualquier suscripción expirada, suspendida, cancelada o en mora con `403 SUBSCRIPTION_INACTIVE`.
2. Aunque las operaciones correctivas autorizadas (`closeCashRegisterAction`, `voidDeliveryNoteAction`, `registerDeliveryNoteRefundAction`) ya pasaban `{ allowInactiveSubscription: true }`, los puntos de navegación y selección de negocio —`apps/web/src/app/(dashboard)/layout.tsx`, `apps/web/src/app/api/select-tenant/route.ts`, `apps/web/src/app/actions/auth.ts` (`selectTenantAction`) y `apps/web/src/app/api/tenant-context/route.ts`— llamaban a `resolveTenantContext` **sin** esa opción.
3. Cuando un usuario tenía un único tenant con `tenants.is_active = true` pero suscripción vencida o suspendida:
   - `DashboardLayout` fallaba por `SUBSCRIPTION_INACTIVE` y redirigía a `/select-tenant`.
   - `/select-tenant` consultaba `getAvailableTenants` (que filtra solo `tenants.is_active = true`), detectaba un único negocio y renderizaba `AutoSelectForm`.
   - `AutoSelectForm` enviaba `POST /api/select-tenant`, que volvía a fallar por `SUBSCRIPTION_INACTIVE` y redirigía nuevamente a `/select-tenant`, generando un **ciclo infinito** e impidiendo acceder a `/caja` o `/ventas` para ejecutar cierre de caja o anulaciones.

### DEF-02 — Lectura y validación del cuerpo HTTP antes de autenticar y autorizar

En los seis endpoints mutadores (`POST /api/platform/plans`, `POST /api/platform/tenants`, `POST /api/platform/billing-options`, `POST /api/platform/subscriptions`, `PATCH /api/platform/subscriptions` y `PUT /api/tenant-context`), los handlers ejecutaban `await request.json()` y la validación Zod **antes** de verificar sesión (`requireAuthenticatedUser`) y permisos (`requirePlatformAdmin`). Como consecuencia:

1. Peticiones anónimas o sin rol `platform_admin` recibían `400 VALIDATION_ERROR` (filtrando validación de esquema sin sesión) en lugar de `401 UNAUTHENTICATED` o `403 FORBIDDEN`.
2. Cuerpos JSON malformados lanzaban `SyntaxError` no capturado por `BackendError`, devolviendo `500 INTERNAL_ERROR` incluso para clientes anónimos o autorizados.
3. De forma similar, `POST /api/select-tenant` leía `await request.formData()` antes de validar la sesión.

---

## 3. Archivos modificados y creados

### Archivos modificados

- `apps/web/src/lib/tenant/context.ts`
- `apps/web/src/app/(dashboard)/layout.tsx`
- `apps/web/src/app/(dashboard)/ventas/page.tsx`
- `apps/web/src/app/select-tenant/page.tsx`
- `apps/web/src/app/select-tenant/_components/AutoSelectForm.tsx`
- `apps/web/src/app/actions/auth.ts`
- `apps/web/src/app/api/select-tenant/route.ts`
- `apps/web/src/app/api/tenant-context/route.ts`
- `apps/web/src/app/api/platform/plans/route.ts`
- `apps/web/src/app/api/platform/tenants/route.ts`
- `apps/web/src/app/api/platform/billing-options/route.ts`
- `apps/web/src/app/api/platform/subscriptions/route.ts`
- `apps/web/package.json` (script `"test": "node --experimental-transform-types --test test/*.test.mjs"`)

### Archivos creados

- `apps/web/src/lib/tenant/selection.ts`
- `apps/web/src/lib/http/parse-json.ts`
- `apps/web/test/_harness.mjs`
- `apps/web/test/def01-tenant-context.test.mjs`
- `apps/web/test/def02-api-auth-order.test.mjs`
- `docs/audits/defect-remediation-report.md`

---

## 4. Solución aplicada

### DEF-01 — Separación de contexto de navegación vs. contexto comercial y ruptura de ciclos

1. **Contexto de navegación explícito (`apps/web/src/lib/tenant/context.ts`):**
   - Se añadió `subscriptionActive: boolean` a `TenantContext` y se exportó `isSubscriptionBlocked`.
   - Se incorporó `resolveTenantNavigationContext(client, user, requestedTenantId)` (delega en `resolveTenantContext` con `{ allowInactiveSubscription: true }`), manteniendo estrictas las validaciones de **sesión**, **membresía activa** (`403 MEMBERSHIP_INACTIVE` / `403 FORBIDDEN`) y **negocio activo** (`403 TENANT_INACTIVE`).
   - `resolveTenantContext` (por defecto) y `requireTenantRole` **sin** `allowInactiveSubscription` continúan bloqueando operaciones comerciales con `403 SUBSCRIPTION_INACTIVE`; `closeCashRegisterAction`, `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` preservan `{ allowInactiveSubscription: true }` junto con sus roles y verificación de tenant activo.
2. **Navegación y selección (`layout.tsx`, `select-tenant/route.ts`, `auth.ts`, `tenant-context/route.ts`, `ventas/page.tsx`):**
   - `DashboardLayout`, `POST /api/select-tenant`, `selectTenantAction` y `GET`/`PUT /api/tenant-context` utilizan `resolveTenantNavigationContext`.
   - Cuando `!context.subscriptionActive`, `DashboardLayout` muestra un aviso claro de modo restringido y `ventas/page.tsx` oculta `DeliveryNoteForm` (evitando además consultar catálogo/clientes para emisión) mientras preserva el historial y `VoidNoteForm` para anulaciones correctivas. Las páginas `/inventario` y `/tasas` mantienen `resolveTenantContext` estricto.
3. **Prevención defensiva de redirecciones circulares (`selection.ts`, `select-tenant/page.tsx`, `AutoSelectForm.tsx`):**
   - Ante cualquier error no-401 al seleccionar o resolver el contexto (p. ej., tenant desactivado o membresía revocada), `DashboardLayout`, `POST /api/select-tenant` y `selectTenantAction` redirigen a `/select-tenant?error=context` o `/select-tenant?error=selection`.
   - `shouldAutoSelectTenant` desactiva la selección automática cuando existe parámetro de error y `select-tenant/page.tsx` muestra una alerta legible al usuario.
   - `AutoSelectForm` añade una guardia `submittedRef` para garantizar un único envío `requestSubmit()` por montaje.

### DEF-02 — Orden estricto de seguridad en endpoints mutadores y parseo JSON seguro

1. **Helper centralizado (`apps/web/src/lib/http/parse-json.ts`):**
   - `parseJsonBody(request)` encapsula `await request.json()` y convierte cualquier `SyntaxError` o cuerpo inválido en `new BackendError('VALIDATION_ERROR')` (`400`, sin exponer detalles internos).
2. **Reordenamiento en los 6 endpoints + `POST /api/select-tenant`:**
   - En `POST /api/platform/plans`, `POST /api/platform/tenants`, `POST /api/platform/billing-options`, `POST /api/platform/subscriptions` y `PATCH /api/platform/subscriptions`:
     1. `createClient()` + `await requirePlatformAdmin(supabase)` (`401 UNAUTHENTICATED` sin sesión; `403 FORBIDDEN` sin rol global).
     2. `await parseJsonBody(request)` + validación Zod (`400 VALIDATION_ERROR` únicamente para administradores autorizados).
     3. Invocación del RPC correspondiente de `@kora/db`.
   - En `PUT /api/tenant-context`:
     1. `createClient()` + `await requireAuthenticatedUser(supabase)` (`401 UNAUTHENTICATED` sin sesión).
     2. `await parseJsonBody(request)` + `selectionSchema` (`400 VALIDATION_ERROR`).
     3. `resolveTenantNavigationContext(supabase, user, parsed.data.tenantId)` (`403 FORBIDDEN` / `403 MEMBERSHIP_INACTIVE` / `403 TENANT_INACTIVE`) antes de escribir la cookie `kora_tenant_id`.
   - En `POST /api/select-tenant`:
     1. `requireAuthenticatedUser(supabase)` antes de leer `await request.formData()` (`307 /login` sin sesión).
3. **Revisión de flujos alternativos:**
   - Se auditaron los `GET` de todos los endpoints (`/api/auth/me`, `/api/tenants`, `/api/tenant-context`, `/api/platform/*`) y todas las Server Actions (`apps/web/src/app/actions/*.ts`): ningún flujo alternativo puede ejecutar lecturas o escrituras sin pasar primero por `requireAuthenticatedUser`, `requireTenantRole` o `requirePlatformAdmin`.

---

## 5. Pruebas ejecutadas y resultados

| Comando / Prueba | Resultado | Detalle |
|---|---|---|
| `pnpm --filter web test` | **`PASS`** | **`23 / 23` tests aprobados** (`0` fallos): 7 tests de `DEF-01` (contexto de navegación vs. comercial, roles, tenant/membresía inactivos, ruptura de loop `shouldAutoSelectTenant`, `POST /api/select-tenant`, `GET`/`PUT /api/tenant-context`) y 16 tests de `DEF-02` (anónimo `401` sin leer JSON, autenticado sin permisos `403` sin leer JSON, autorizado con JSON malformado `400`, esquema inválido `400` y payload válido `200`/`201` en los 6 endpoints). |
| `pnpm -r run check-types` | **`PASS`** | `3 / 3` paquetes (`@kora/domain`, `@kora/db`, `web`) sin errores TypeScript. |
| `pnpm --filter @kora/db test` | **`PASS`** | `19 / 19` tests aprobados (`0` fallos). |
| `pnpm --filter @kora/domain test` | **`PASS`** | `7 / 7` tests aprobados (`0` fallos). |
| `pnpm --filter web build` | **`PASS`** | Next.js `15.5.29`, compilación exitosa en `15.9 s`, `26 / 26` rutas generadas (`Middleware 95.8 kB`). |
| Sondeo HTTP en vivo contra `next start` (`127.0.0.1:3199`) | **`PASS`** | **`13 / 13` comprobaciones aprobadas:** todos los 6 endpoints de `DEF-02` devolvieron `401 UNAUTHENTICATED` tanto con `{}` como con `{bad` sin sesión (`0` respuestas `400`/`500`), y `POST /api/select-tenant` devolvió `307 /login`. |

---

## 6. Riesgos residuales

1. **Pruebas E2E autenticadas en staging pendientes:** Las verificaciones automatizadas prueban los handlers y lógica reales con clientes Supabase simulados, y el sondeo HTTP en vivo confirma el comportamiento anónimo real en `next start`. La validación E2E con sesiones reales de staging (incluyendo expiración real de suscripción + cierre de caja y roles `platform_admin` / `owner` / `admin` / `cajero` / `almacen`) permanece pendiente de resolver `BLK-01` (clave publishable de staging) y `BLK-02` (bootstrap aprobado del primer `platform_admin`).
2. **Interfaz de `/caja` aún en placeholder:** El backend y el layout ya permiten llegar a `/caja` con suscripción vencida sin entrar en bucle, pero la página `apps/web/src/app/(dashboard)/caja/page.tsx` todavía no conecta el formulario visual a `closeCashRegisterAction` (alcance del desarrollo frontend).
3. **Observaciones `LOW` no incluidas en este alcance:** Se mantienen documentadas en `docs/audits/staging-integral-validation-report.md` (`LOW-01` ordenamiento de locks en `create_delivery_note`, `LOW-02` redirección de `platform_admin` en `/login`, `LOW-03` pagos mixtos múltiples en `createDeliveryNoteAction` y `LOW-04` configuración de ESLint).
