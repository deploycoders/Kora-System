# Kora POS — Revisión y Cierre del Alta de Negocios con Propietario Nuevo o Existente

**Fecha:** 2026-12-01  
**Alcance:** Revisión técnica, correcciones finales de seguridad e idempotencia distribuida, pruebas ampliadas y verificación de tipos/build. Sin SQL remoto, sin aplicación de migraciones en staging ni producción, sin cambios en variables de entorno ni operaciones Git.

---

## 1. Diagnóstico de la implementación

### Causa raíz original
En `public.platform_create_tenant` (`supabase/migrations/00001_baseline_production_schema.sql`, líneas 3168–3177), la validación `IF v_owner_count <> 1` lanzaba `P0001: El correo no identifica una única cuenta de Kora.` tanto cuando el correo no existía en `auth.users` (`0`) como cuando existían cuentas duplicadas (`> 1`). El alta desde `/platform/tenants` invocaba directamente ese RPC sin resolver ni aprovisionar previamente la identidad en Supabase Auth Admin.

### Arquitectura de cierre evaluada
- **Orquestador único:** `provisionPlatformTenantService` (`apps/web/src/lib/platform/tenant-provisioning-service.ts`), consumido por `createPlatformTenantAction` (`apps/web/src/app/actions/platform.ts`) y `POST /api/platform/tenants` (`apps/web/src/app/api/platform/tenants/route.ts`).
- **Separación estricta de clientes:**
  - **Contexto autenticado del `platform_admin` (`createClient()` con cookies de sesión):** ejecuta todas las consultas `SELECT` (`plan_billing_options`, `plans`, `tenants`, `tenant_memberships`, `platform_audit_logs`) y los RPC `is_platform_admin()`, `platform_create_tenant(...)` y `create_tenant_invitation(..., 'owner')`, preservando `auth.uid()` y `is_platform_admin()`.
  - **Cliente Auth Admin server-only (`apps/web/src/lib/supabase/auth-admin.ts` con `import 'next/headers'` + `assertServerOnly()`):** utiliza `SUPABASE_SERVICE_ROLE_KEY` **exclusivamente** contra GoTrue Admin API (`auth.admin.listUsers`, `auth.admin.createUser`, `auth.admin.getUserById`, `auth.admin.updateUserById`, `auth.admin.deleteUser`), sin tocar jamás tablas ni RPCs de `public.*` (donde `service_role` tiene 0 privilegios).
- **Reutilización completa de GAP-04:** los propietarios nuevos (`Caso 1`) reciben un código CSPRNG de 160 bits almacenado como hash SHA-256 en `public.tenant_invitations` (`role = 'owner'`) y establecen su nombre y contraseña personal en `/activar-acceso`, con el mismo rate limiting distribuido, expiración y consumo de un solo uso. Los propietarios existentes (`Caso 2`) reutilizan su `auth.users.id` sin generar activaciones innecesarias ni tocar sus credenciales.

---

## 2. Correcciones aplicadas (ronda inicial + cierre final de seguridad e idempotencia)

### Ronda 1 — Endurecimiento inicial del orquestador y UI
| # | Severidad | Archivo(s) | Defecto encontrado | Corrección aplicada |
| :-: | :---: | :--- | :--- | :--- |
| **1** | **Alta** | `auth-admin.ts`, `tenant-provisioning-service.ts` | Si faltaba `SUPABASE_SERVICE_ROLE_KEY` o ocurría una excepción de red en GoTrue Admin, las llamadas lanzaban excepción no capturada en lugar de devolver error estructurado. | `tryCreateAuthAdminClient()` y `try/catch` en cada operación de `auth.admin.*`, devolviendo `503 AUTH_ADMIN_ERROR` sin exponer claves ni detalles internos. |
| **2** | **Alta** | `auth-admin.ts` | `listAuthUsersMatchingEmail` paginaba hasta `MAX_AUTH_LIST_PAGES` y podía devolver resultado truncado sin marcar error. | Control explícito `reachedEnd`: si la última página sigue llena, falla de forma segura (`ok: false`, log `[auth-admin] listUsers_truncated`). |
| **3** | **Alta** | `tenant-provisioning-service.ts`, `packages/db/src/queries/platform.ts` | Recuperación basada en `getPlatformTenants(..., { search: name })` fallaba con comas/paréntesis en la razón social (`.ilike`). | Eliminado `.ilike`; recuperación exacta por ID (`getPlatformTenantById`) y clave de idempotencia (`getPlatformTenantByProvisioningKey`). |
| **4** | **Media-Alta** | `ActivateAccessClient.tsx` | Cuando `isOwnerActivation === true`, el render bloqueaba el cambio a `"Ya tengo cuenta"` ante recuperación tras corte de red. | Se habilita `"Ya tengo cuenta"` cuando `suggestExistingAccountLogin === true` y el render respeta `mode === 'new'`. |
| **5** | **Media** | `00016`, `tenant-provisioning-service.ts`, `PlatformForms.tsx` | Cast booleano potencialmente inseguro (`22P02`) en `raw_user_meta_data`, `startsAt` sin normalizar a ISO UTC y botón sin etiqueta de reintento. | Comparación JSONB estricta `raw_user_meta_data -> 'kora_owner_activation_pending' = 'true'::jsonb`, normalización a ISO UTC y botón `"Reintentar emisión de código"`. |

### Ronda 2 — Correcciones finales de seguridad e idempotencia distribuida
| # | Área | Archivo(s) | Problema resuelto | Decisión técnica y corrección aplicada |
| :-: | :--- | :--- | :--- | :--- |
| **6** | **Verificación directa de negocios asociados** | `00016`, `packages/db/src/queries/platform.ts`, `tenant-provisioning-service.ts` | `inspectOwnerCreatedTenants` dependía de los últimos 100 registros globales de `platform_audit_logs` para deducir si un propietario tenía negocios asociados; además `tenant_memberships` carecía de política `SELECT` para `platform_admin`. | Se añadió la política RLS `memberships_select_platform_admin` en `00016` (espejo de `00009` sobre `tenants`, cero grants nuevos) y el helper `getPlatformUserMemberships(client, userId)`. `inspectOwnerMembershipAndProvisioningState` consulta directamente `public.tenant_memberships` por `user_id` y `public.tenants` por `provisioning_idempotency_key`. Cualquier error de consulta devuelve `503 UNCERTAIN_STATE` y **nunca** ejecuta `deleteUser`; la compensación solo corre si `createdNewAuthUser === true` y `tenant_memberships` confirma exactamente 0 filas. |
| **7** | **Idempotencia distribuida en PostgreSQL (sin `Set` en memoria)** | `00016`, `database.types.generated.ts`, `packages/db/src/queries/platform.ts`, `tenant-provisioning-service.ts`, `actions/platform.ts`, `api/platform/tenants/route.ts`, `PlatformForms.tsx`, `backend-error.ts` | Un `Set` en memoria por instancia Node/serverless no protege entre múltiples instancias ni serializa concurrencia real en PostgreSQL. | Se eliminó el `Set` en memoria. Se añadió la columna nullable `public.tenants.provisioning_idempotency_key` + índice único parcial `uq_tenants_provisioning_idempotency_key` (cero tablas nuevas). Se eliminó la firma antigua de 7 argumentos de `platform_create_tenant` (`DROP FUNCTION IF EXISTS`) y se incorporó `p_idempotency_key text DEFAULT NULL` con bloqueo transaccional `pg_advisory_xact_lock(hashtextextended(v_idempotency_key, 0))` y retorno idempotente del `tenant_id` existente para el mismo propietario (o `23505` si pertenece a otro propietario). El formulario genera un UUID por operación (`crypto.randomUUID()`), lo conserva en reintentos/errores y lo renueva únicamente tras éxito completo; la API acepta `body.idempotencyKey` o cabecera `Idempotency-Key` (con respaldo determinista `auto:<sha256>`). Dos altas intencionales distintas para el mismo propietario nunca se bloquean mutuamente. |
| **8** | **Protección estricta de `user_metadata` en `auth-admin.ts`** | `apps/web/src/lib/supabase/auth-admin.ts` | `getUserById` sin validar `{ data, error }` podía hacer fallback silencioso a `{}` y sobrescribir metadatos existentes del usuario en `updateUserById`. | Tanto `completePendingOwnerActivation` como `revertPendingOwnerActivation` validan explícitamente `const { data: currentUserData, error: getUserError } = await client.auth.admin.getUserById(...)`, abortan inmediatamente sin invocar `updateUserById` si hay error, `user` es nulo o `user_metadata` no es un objeto plano, re-verifican `kora_owner_activation_pending === true` sobre la lectura fresca (cerrando ventana TOCTOU) y preservan íntegramente las claves existentes de `user_metadata`. Se exportó `createAuthAdminGatewayWithClient` para pruebas unitarias directas del módulo real. |
| **9** | **Verificación completa del flujo de activación y recuperación ante desconexión** | `00016`, `activation-service.ts`, `ActivateAccessClient.tsx` | Si se perdía la conexión entre `completePendingOwnerActivation` (paso 2) y `accept_tenant_invitation` (paso 3), al recuperarse por `"Ya tengo cuenta"` (`existing_account`), `p_full_name` no se enviaba en el segundo intento y `profiles.full_name` podía quedar vacío. | `accept_tenant_invitation` (`role = 'owner'`) ahora usa `COALESCE(v_full_name, NULLIF(btrim(COALESCE(u.raw_user_meta_data ->> 'full_name', '')), ''))` para sincronizar `public.profiles.full_name` incluso en recuperaciones vía `"Ya tengo cuenta"`. Se mantiene intacto el orden seguro: validar código → actualizar contraseña/nombre (solo si `kora_owner_activation_pending === true`) → iniciar sesión → consumir código atómicamente → revertir bandera (jamás borrar cuenta) si se confirma que no se consumió, o devolver `503 uncertainState + suggestExistingAccountLogin` si la verificación falla por red. |

---

## 3. Compatibilidad verificada entre SQL (`00016`) y TypeScript

| Contrato / Flujo | SQL (`00016`) | TypeScript (`@kora/db` + `apps/web`) | Estado |
| :--- | :--- | :--- | :---: |
| **`tenants.provisioning_idempotency_key`** | Columna `text` nullable + índice único parcial `uq_tenants_provisioning_idempotency_key WHERE provisioning_idempotency_key IS NOT NULL`. | `database.types.generated.ts`, `getPlatformTenantByProvisioningKey` y `getPlatformTenantById` en `packages/db/src/queries/platform.ts`. `TenantContext.tenant` tipado con `NonNullable<TenantMembershipWithTenant['tenants']>` sin exponer la clave interna al dashboard operativo. | **Compatible** |
| **`memberships_select_platform_admin`** | Política RLS `FOR SELECT TO authenticated USING (public.is_platform_admin())` sobre `public.tenant_memberships`. Cero grants nuevos. | `getPlatformUserMemberships(client, userId)` en `packages/db/src/queries/platform.ts`, ejecutado con sesión autenticada del `platform_admin`. | **Compatible** |
| **`platform_create_tenant`** | `DROP FUNCTION IF EXISTS` de la firma de 7 argumentos + firma única de 8 argumentos `(..., p_idempotency_key text DEFAULT NULL) RETURNS uuid`. Serializa con `pg_advisory_xact_lock(hashtextextended(v_idempotency_key, 0))` y `GRANT EXECUTE TO authenticated`. | `createPlatformTenant` pasa `p_idempotency_key`; `provisionPlatformTenantService` envía `op:<key>` o `auto:<sha256>`. | **Compatible** |
| **`create_tenant_invitation` (`role = 'owner'`)** | Firma exacta de 5 argumentos. Exige `is_platform_admin()`, suscripción `active`/`pending` no vencida, membresía `owner` activa y `raw_user_meta_data -> 'kora_owner_activation_pending' = 'true'::jsonb`. | `createTenantInvitation` (`InvitationRole = AppRole`) invocado con sesión del `platform_admin`. | **Compatible** |
| **`inspect_tenant_invitation`** | Firma exacta de 3 argumentos (`GRANT EXECUTE TO anon, authenticated`). Cero consultas a `auth.users`. Soporta planes `max_users = 1` para `role = 'owner'`. | `inspectActivationCodeService` + `ActivateAccessClient.tsx`. | **Compatible** |
| **`accept_tenant_invitation`** | Firma exacta de 4 argumentos (`GRANT EXECUTE TO authenticated`). Para `role = 'owner'` verifica membresía `owner` activa, sincroniza `profiles.full_name` (con fallback a `raw_user_meta_data ->> 'full_name'`) y consume el código atómicamente. | `activateNewUserWithCodeService` y recuperación vía `activateExistingUserWithCodeService`. | **Compatible** |
| **Privilegios y superficie mínima** | Cero tablas nuevas, cero funciones nuevas, cero sobrecargas, cero permisos nuevos para `anon`, `authenticated`, `PUBLIC` ni `service_role`. Cero `INSERT INTO auth.users`. | Validado mediante prueba estática en `platform-tenant-creation.test.mjs`. | **Compatible** |

---

## 4. Resultado de pruebas, tipos y build

### Cobertura ampliada en `apps/web/test/platform-tenant-creation.test.mjs` (22 tests)
Además de los 14 tests previos (propietario nuevo, propietario existente, multi-negocio, correo ambiguo, opción/plan inactivo, fallos en negocio/membresía/suscripción, reintento parcial, credenciales inmutables, fallos de Auth Admin, autorización `platform_admin`, reversión sin eliminación y seguridad estática de `00016`), se incorporaron pruebas dedicadas para los **8 escenarios finales requeridos**:

1. **Dos solicitudes simultáneas de la misma operación (`Test 14`):** `Promise.all` con la misma `idempotencyKey` serializado como `pg_advisory_xact_lock` + índice único parcial → ambas retornan el mismo `tenantId`, creando exactamente 1 usuario Auth, 1 negocio, 1 membresía y 1 suscripción. — **PASS**
2. **Dos altas intencionales distintas para un mismo propietario (`Test 15`):** dos solicitudes en paralelo con claves de operación distintas para el mismo propietario → se crean 2 `tenantId` distintos sin bloqueo global por propietario. — **PASS**
3. **Más de 100 registros de auditoría (`Test 16`):** 150 eventos `tenant.created` de otros negocios posteriores al registro del propietario (empujando el log fuera de `LIMIT 100`) → la consulta directa a `tenant_memberships` y `provisioning_idempotency_key` detecta correctamente el negocio existente, impide cualquier eliminación de Auth y recupera el alta. — **PASS**
4. **Error al consultar membresías (`Test 17`):** fallo en `getPlatformUserMemberships` → devuelve `503 UNCERTAIN_STATE` y jamás llama a `deleteAuthUserForCompensation`. — **PASS**
5. **Error en `getUserById` y protección de `user_metadata` (`Test 18`):** ejercita el módulo real `auth-admin.ts` vía `createAuthAdminGatewayWithClient`: valida que tanto error de `getUserById`, `{ user: null }`, como cambio concurrente de `kora_owner_activation_pending` (TOCTOU) abortan con 0 llamadas a `updateUserById`, y que el camino feliz preserva `locale`/`custom_tag` en `completePendingOwnerActivation` y `revertPendingOwnerActivation`. — **PASS**
6. **Fallo entre actualización de contraseña y aceptación de invitación (`Tests 13 y 19`):** valida reversión determinista de bandera sin eliminar cuenta (`Test 13`) y pérdida de red con `503 uncertainState + suggestExistingAccountLogin: true` seguida de recuperación limpia vía `activateExistingUserWithCodeService` con la contraseña elegida sin atrapar al propietario (`Test 19`). — **PASS**
7. **Recuperación tras timeout (`Test 20`):** `platform_create_tenant` devuelve timeout tras confirmar el commit con `provisioning_idempotency_key` → detecta el negocio ya creado (`recoveredAfterNetworkError: true`), no borra la cuenta Auth y emite el código GAP-04. — **PASS**
8. **Compensación segura (`Test 21`):** confirma que `deleteAuthUserForCompensation` solo corre si `createdNewAuthUser === true` y `tenant_memberships` devuelve exactamente 0 filas; jamás si existe alguna membresía asociada. — **PASS**

### Resultados exactos de comandos

| Comando | Estado | Resultado exacto |
| :--- | :---: | :--- |
| `pnpm --filter @kora/domain test` | **PASS** | `9 / 9` tests aprobados, `0` fallos |
| `pnpm --filter @kora/db test` | **PASS** | `22 / 22` tests aprobados, `0` fallos |
| `pnpm --filter web test` | **PASS** | `88 / 88` tests aprobados, `0` fallos (`22 / 22` en `platform-tenant-creation.test.mjs`) |
| `pnpm -r run check-types` | **PASS** | Exit code `0` (`@kora/domain`, `@kora/db`, `web`) |
| `pnpm --filter web build` | **PASS** | Exit code `0` (Next.js 15.5.29, `34 / 34` rutas compiladas) |

---

## 5. Estado exacto de la migración `00016`

- **Archivo local:** `supabase/migrations/00016_platform_tenant_owner_onboarding.sql` — **definitivo y validado estáticamente**.
- **Estado en staging (`kora-pos-staging` / `cnezjenbqwmljvnndjhx`):** **PENDIENTE DE AUTORIZACIÓN Y APLICACIÓN** (no se ha ejecutado SQL ni `db push`).
- **Estado en producción (`fbcbdbsmvufgucptdmna`):** **NO APLICADA / INTACTA**.

---

## 6. Pasos manuales para probar en staging tras autorizar `00016`

1. **Verificar prerequisitos de servidor en staging:**
   - Confirmar que `.temp/linked-project.json` apunta exactamente a `cnezjenbqwmljvnndjhx` (`kora-pos-staging`).
   - Confirmar que `SUPABASE_SERVICE_ROLE_KEY` está configurada únicamente en servidor (nunca `NEXT_PUBLIC_`).
2. **Aplicar la migración autorizada en staging:**
   - Ejecutar `pnpm exec supabase migration list --linked` (`00001`–`00015` aplicadas, `00016` pendiente).
   - Ejecutar `pnpm exec supabase db push --linked` tras autorización expresa del propietario.
   - Confirmar en solo lectura `uq_tenants_provisioning_idempotency_key`, la política `memberships_select_platform_admin`, la firma única de 8 argumentos de `platform_create_tenant`, `tenant_invitations_role_check` y los privilegios mínimos de los 4 RPCs.
3. **Pruebas manuales E2E en staging:**
   - **Caso 1 (correo nuevo):** alta en `/platform/tenants`, copia del código `KORA-...`, activación en `/activar-acceso` en ventana privada y acceso inmediato al negocio.
   - **Caso 2 (cuenta existente + múltiples negocios):** crear dos negocios distintos para el mismo propietario y verificar que ambos aparecen en `/select-tenant` con credenciales intactas.
   - **Idempotencia:** reintentar con la misma clave de operación y verificar que no se duplica negocio, membresía ni suscripción.
