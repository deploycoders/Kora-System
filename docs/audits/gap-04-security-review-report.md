# Kora POS — Informe de Auditoría de Seguridad del Onboarding sin Correo (Fase 3.19)

**Fecha:** `2026-12-01`  
**Fase:** `3.19` — Auditoría de seguridad focalizada de `GAP-04` (implementación de Fase 3.18)  
**Repositorio:** `J:\Mis proyectos\kora` (rama `master`)  
**Alcance:** Exclusivamente repositorio local (`00014`, `00015`, `packages/db`, `apps/web`).  
**Restricciones respetadas:** **0 consultas o escrituras SQL remotas**, **0 migraciones aplicadas en staging/producción**, **0 cambios en `00001`–`00013`**, **0 ediciones a `.env`**, **0 operaciones Git**.

---

## 1. Resumen ejecutivo y estado por apartado

La auditoría adversarial de la implementación de la Fase 3.18 identificó **6 hallazgos concretos** (**1 `CRITICAL`**, **2 `HIGH`**, **2 `MEDIUM`**, **1 `LOW`**). Todos los defectos locales fueron remediados y cubiertos por pruebas automatizadas (`59/59` `web`, `21/21` `@kora/db`, `7/7` `@kora/domain`, `3/3` `check-types`, `web build` `34/34` rutas).

| Apartado auditado | Estado local | Validación viva en staging | Resumen |
| --- | --- | --- | --- |
| **1. Entropía y generación del código** | **`PASS`** | **`PENDING`** (`VAL-01`) | Corregida discrepancia (`SEC-01`): `extensions.gen_random_bytes(20)` empaquetados biyectivamente en 32 símbolos Base32 sin ambigüedad = **160 bits efectivos íntegros** (`0` bits descartados). |
| **2. Secreto fuera de la URL** | **`PASS`** | **`PENDING`** (`VAL-01`) | Corregido (`SEC-02`): eliminado el secreto de todos los enlaces y query params; el enlace es estrictamente `/activar-acceso` y cualquier `?code`/`?token`/`?tenant` se purga con redirección limpia. |
| **3. Rate limiting distribuido** | **`PASS`** | **`PENDING`** (`VAL-01`) | Corregido (`SEC-03`): sustituido el `Map` en memoria por tabla PostgreSQL `public.activation_rate_limits` (deny-all) + `_consume_activation_rate_limit` atómico con limpieza acotada de ventanas expiradas. |
| **4. Transacción, idempotencia y compensación** | **`PASS`** | **`PENDING`** (`VAL-01`) | Corregido (`SEC-04`): verificación previa vía `get_my_invitation_activation_status` antes de compensar, recuperación sin borrado tras error de red post-commit, no-borrado en estado indeterminado e idempotencia en `accept_tenant_invitation`. |
| **5. Validaciones transaccionales de invitaciones** | **`PASS`** | **`PENDING`** (`VAL-01`) | Verificadas y reforzadas (`SEC-05`): bloqueos `tenants FOR UPDATE -> tenant_invitations FOR UPDATE`, `max_users` bajo bloqueo, rate limiting en `accept_tenant_invitation` y orden consistente en `reject_tenant_invitation`. |
| **6. Seguridad de Supabase Auth Admin** | **`PASS`** *(con nota `server-only`)* | **`PENDING`** (`VAL-01`) | Reforzado (`SEC-06`): `import 'next/headers'` (límite RSC en compilación) + `assertServerOnly()` al cargar módulo + escaneo estático de componentes cliente (`0` referencias a `SUPABASE_SERVICE_ROLE_KEY`). Nota: el paquete npm `server-only` no está instalado en `apps/web/package.json`. |
| **7. Perfil y cambio de contraseña** | **`PASS`** | **`PENDING`** (`VAL-01`) | Verificado sin hallazgos bloqueantes en `00015_add_update_my_profile_rpc.sql` y `apps/web/src/app/actions/profile.ts`. |

---

## 2. Hallazgos identificados y remediados

### `SEC-04` — **`CRITICAL`** — Compensación destructiva ante pérdida de respuesta de red post-commit
- **Archivos y líneas afectadas (pre-remediación):**
  - [`apps/web/src/lib/invitations/activation-service.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-service.ts) (líneas `218-246` de Fase 3.18)
  - [`supabase/migrations/00014_add_tenant_invitations.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00014_add_tenant_invitations.sql) (`accept_tenant_invitation`, líneas `490-615` de Fase 3.18)
- **Riesgo concreto:** Supabase Auth y PostgreSQL no comparten transacción ACID. Si `accept_tenant_invitation` confirmaba en PostgreSQL (creando `tenant_memberships` y marcando la invitación como `accepted`), pero la respuesta HTTP se perdía por timeout/error de red, la aplicación ejecutaba `auth.admin.deleteUser(newlyCreatedUserId)`. Por la cascada `auth.users -> profiles -> tenant_memberships`, se eliminaba una membresía válida ya creada dejando la invitación permanentemente en estado `accepted` (`accepted_by = NULL`) e inutilizable.
- **Corrección realizada:**
  1. En `00014`, `public.accept_tenant_invitation` ahora es **idempotente** cuando `status = 'accepted' AND accepted_by = auth.uid()` y existe membresía activa.
  2. En `00014`, se creó `public.get_my_invitation_activation_status(p_token, p_tenant_id)` (`STABLE SECURITY DEFINER`, `GRANT EXECUTE TO authenticated` exclusivamente) para verificar el estado autoritativo real en PostgreSQL.
  3. En `activation-service.ts`, ante cualquier error tras invocar `acceptTenantInvitation`:
     - Si `getMyInvitationActivationStatus` confirma `has_membership || accepted_by_me`, **NO borra al usuario** y recupera la operación devolviendo `{ ok: true, recoveredAfterNetworkError: true }`.
     - Si `getMyInvitationActivationStatus` falla por caída total de red (estado indeterminado), **NO ejecuta `deleteUser` destructivo** y devuelve `503` guiando a reintentar de forma idempotente desde *"Ya tengo cuenta"*.
     - Solo ejecuta `deleteAuthUserForCompensation(newlyCreatedUserId)` cuando PostgreSQL confirma expresamente `has_membership = false && accepted_by_me = false` (o si falló `signInWithPassword` antes de invocar `acceptTenantInvitation`).
     - Nunca elimina cuentas preexistentes (`newlyCreatedUserId` solo existe si `createConfirmedAuthUser` creó la cuenta en la solicitud actual).

### `SEC-02` — **`HIGH`** — Secreto de activación expuesto en parámetros de consulta de URL
- **Archivos y líneas afectadas (pre-remediación):**
  - [`apps/web/src/app/(dashboard)/equipo/_components/TeamManagementPanel.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/equipo/_components/TeamManagementPanel.tsx) (líneas `74-76`, `134-150`)
  - [`apps/web/src/lib/invitations/activation-code.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-code.ts) (líneas `27-33`)
  - [`apps/web/src/app/activar-acceso/page.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/activar-acceso/page.tsx) (líneas `5-10`)
  - [`apps/web/src/app/invitations/accept/page.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/invitations/accept/page.tsx) (líneas `3-18`)
- **Riesgo concreto:** Incluir `?tenant=...&code=<secreto>` en la URL expone el código de un solo uso en logs HTTP de proxies/balanceadores, historial del navegador, cabeceras `Referer`, analítica y capturas de barra de dirección.
- **Corrección realizada:**
  - `buildActivationPath()` devuelve estrictamente `'/activar-acceso'`.
  - `TeamManagementPanel.tsx` muestra el enlace limpio `/activar-acceso` y el código por separado (con copia de un solo uso).
  - `/activar-acceso/page.tsx` redirige inmediatamente a `/activar-acceso` si recibe `code`, `token` o `tenant` en `searchParams`, y `ActivateAccessClient.tsx` requiere introducir el código manualmente mostrando después correo (no editable), negocio y rol.
  - `/invitations/accept/page.tsx` redirige siempre a `/activar-acceso` descartando cualquier query param.

### `SEC-03` — **`HIGH`** — Rate limiting en `Map` de memoria local ineficaz en despliegues multi-instancia
- **Archivos y líneas afectadas (pre-remediación):**
  - [`apps/web/src/lib/security/rate-limit.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/security/rate-limit.ts) (líneas `1-67`)
  - [`apps/web/src/lib/invitations/activation-service.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-service.ts) (líneas `71`, `149`, `297`)
  - [`supabase/migrations/00014_add_tenant_invitations.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00014_add_tenant_invitations.sql) (`inspect_tenant_invitation`, `accept_tenant_invitation`)
- **Riesgo concreto:** Un `Map` en memoria de proceso se reinicia en cold starts/reinicios, no se comparte entre múltiples réplicas de aplicación y no cubre llamadas directas a PostgREST `/rest/v1/rpc/inspect_tenant_invitation`.
- **Corrección realizada:**
  - En `00014`, se añadió `public.activation_rate_limits` (RLS activado, `0` políticas, `REVOKE ALL FROM PUBLIC, anon, authenticated, service_role`) y la función privada `public._consume_activation_rate_limit(bucket_key, scope, max_attempts, window_seconds)` (cero `GRANT` a clientes) con `INSERT ... ON CONFLICT DO UPDATE` atómico y limpieza acotada (`LIMIT 100`) de ventanas expiradas.
  - `inspect_tenant_invitation(p_code, p_tenant_id, p_client_key)` aplica límites distribuidos por huella SHA-256 de cliente (`15 / 15 min`, o bucket separado `inspect_direct:anon` si se omite `p_client_key`, evitando DoS sobre usuarios legítimos de Next.js) y por código **únicamente cuando el `token_hash` existe** (`10 / 15 min`), impidiendo bloat por códigos aleatorios y bloqueos indiscriminados de terceros.
  - `accept_tenant_invitation` aplica límites distribuidos por usuario autenticado (`15 / 15 min`) y por código (`10 / 15 min`), elevando `K0004` mapeado a HTTP `429` (`RATE_LIMITED`) en [`backend-error.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/errors/backend-error.ts).
  - `rate-limit.ts` elimina el `Map` en memoria y provee únicamente `hashClientIpKey(ip)` (SHA-256 sin guardar IPs en claro).

### `SEC-05` — **`MEDIUM`** — Orden de bloqueos inconsistente en `reject_tenant_invitation` y ausencia de rate limiting en `accept_tenant_invitation`
- **Archivos y líneas afectadas (pre-remediación):**
  - [`supabase/migrations/00014_add_tenant_invitations.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00014_add_tenant_invitations.sql) (`accept_tenant_invitation` líneas `460-480`, `reject_tenant_invitation` líneas `645-660`)
- **Riesgo concreto:** `reject_tenant_invitation` bloqueaba `tenant_invitations FOR UPDATE` sin bloquear `tenants FOR UPDATE` primero (orden distinto a `revoke_tenant_invitation` y `accept_tenant_invitation`), y `accept_tenant_invitation` carecía de límite de intentos por usuario en PostgreSQL.
- **Corrección realizada:**
  - `reject_tenant_invitation` adquiere `tenants FOR UPDATE` antes de `tenant_invitations FOR UPDATE`, unificando el orden `tenants -> tenant_invitations -> tenant_memberships` en toda la migración.
  - `accept_tenant_invitation` aplica `_consume_activation_rate_limit` por `auth.uid()` y por `token_hash`, verificando siempre en servidor rol/tenant activo/suscripción/`max_users` bajo `tenants FOR UPDATE`.

### `SEC-06` — **`MEDIUM`** — Protección de límite servidor en tiempo de compilación para `auth-admin.ts`
- **Archivos y líneas afectadas (pre-remediación):**
  - [`apps/web/src/lib/supabase/auth-admin.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/supabase/auth-admin.ts) (líneas `1-25`)
- **Riesgo concreto:** `auth-admin.ts` dependía únicamente de un chequeo en ejecución (`typeof window !== 'undefined'`) dentro de las funciones sin guard en carga de módulo ni límite en tiempo de compilación contra imports accidentales desde componentes `'use client'`.
- **Corrección realizada:**
  - El paquete npm `server-only` no está instalado en `apps/web/package.json` (y no se agregaron dependencias externas bajo las restricciones de esta fase). Se añadió `import 'next/headers'` (que activa el error nativo en tiempo de compilación de Next.js App Router si un módulo cliente intenta importarlo directa o transitivamente), se ejecuta `assertServerOnly()` al nivel superior del módulo y se incorporó una prueba automatizada que escanea todos los archivos `'use client'` de `apps/web/src` confirmando `0` referencias a `auth-admin`, `activation-service`, `SUPABASE_SERVICE_ROLE_KEY` o `NEXT_PUBLIC_.*SERVICE_ROLE`.

### `SEC-01` — **`LOW`** — Truncamiento de entropía (`gen_random_bytes(32)` → 160 bits) y validación laxa de alfabeto
- **Archivos y líneas afectadas (pre-remediación):**
  - [`supabase/migrations/00014_add_tenant_invitations.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00014_add_tenant_invitations.sql) (líneas `254-257`, `340`, `475`)
  - [`apps/web/src/lib/invitations/activation-code.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-code.ts) (líneas `16-19`)
- **Riesgo concreto:** `gen_random_bytes(32)` producía 256 bits pero `& 31` descartaba 96 bits (3 bits por byte), generando una discrepancia documental entre 32 bytes pedidos y **160 bits efectivos** (`32 × 5 bits`). Además, el regex `[A-Z0-9]+` aceptaba caracteres ambiguos (`0`, `O`, `1`, `I`) y longitudes variables `>= 32`.
- **Corrección realizada:**
  - Se reemplazó por `extensions.gen_random_bytes(20)` (**20 bytes = 160 bits exactos, 0 bits truncados ni desperdiciados**) con empaquetado biyectivo Base32 (4 bloques de 5 bytes → 8 símbolos de 5 bits = **32 símbolos exactos** sobre `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, entropía efectiva exacta: **$160$ bits** / $2^{160} \approx 1.46 \times 10^{48}$ combinaciones).
  - Tanto `activation-code.ts` como `00014` (`inspect_tenant_invitation`, `accept_tenant_invitation`, `get_my_invitation_activation_status`) exigen estrictamente `^[A-HJ-NP-Z2-9]{32}$` tras normalización.

---

## 3. Verificación explícita de apartados sin defectos abiertos

- **Autorización de `email_confirm: true` (Sección 6):** es intencional en el modelo de onboarding sin correo; la seguridad del alta depende de que el `owner`/`admin` verifique la identidad real del empleado antes de entregar personalmente el código de un solo uso por un canal privado externo.
- **Perfil y cambio de contraseña (Sección 7):** [`00015_add_update_my_profile_rpc.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00015_add_update_my_profile_rpc.sql) y [`apps/web/src/app/actions/profile.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/profile.ts) cumplen todos los controles: `update_my_profile(p_full_name text)` no acepta `user_id`, solo actualiza `WHERE id = auth.uid()`, fija `search_path = 'pg_catalog', 'public'`, otorga `EXECUTE` solo a `authenticated`, `changeMyPasswordAction` exige y verifica la contraseña actual vía `signInWithPassword` antes de `auth.updateUser({ password })`, y no existe ninguna función para que un administrador consulte ni modifique contraseñas ajenas.

---

## 4. Evidencia de pruebas y validaciones locales

Todas las pruebas de esta fase son **pruebas unitarias, con mocks de Supabase/Auth Admin y auditoría estática SQL/código** (las pruebas de integración reales contra PostgreSQL `17.12` y GoTrue en staging siguen en estado `PENDING` hasta autorizar la aplicación de `00011`–`00015`).

### Escenarios cubiertos en [`apps/web/test/gap04-no-email-activation.test.mjs`](file:///J:/Mis%20proyectos/kora/apps/web/test/gap04-no-email-activation.test.mjs)
- Entropía exacta de 160 bits y rechazo de caracteres ambiguos/longitudes inválidas — **`PASS`**
- Código inválido, expirado, revocado y consumido con envío de huella `p_client_key` — **`PASS`**
- Activación de usuario nuevo (Auth confirmado + login + vinculación + cookie) — **`PASS`**
- Fallo durante creación de usuario Auth (cero mutación BD ni borrado espurio) — **`PASS`**
- Fallo durante inicio de sesión (compensación segura antes de `accept_tenant_invitation`) — **`PASS`**
- Error de red post-commit en aceptación (recuperación sin borrar al usuario) y caída total / estado indeterminado (`503`, sin borrado destructivo) — **`PASS`**
- Reintento idempotente del mismo usuario tras aceptación exitosa y bloqueo de reutilización por otro usuario — **`PASS`**
- Cuenta existente (vinculación sin duplicar/alterar contraseña) y bloqueo ante correo autenticado distinto (`403`) — **`PASS`**
- Concurrencia sobre la misma invitación (`409` single-flight) y dos activaciones concurrentes por la última plaza `max_users` (`1` éxito + `1` rechazo `409` compensado) — **`PASS`**
- `admin` intentando otorgar rol `admin` y `owner` intentando otorgar rol `owner` — **`PASS`**
- Rate limiting distribuido entre 2 instancias simuladas compartiendo estado PostgreSQL (`429` sin bloquear a un tercero legítimo) — **`PASS`**
- Ausencia total del secreto en URLs, ausencia de `SUPABASE_SERVICE_ROLE_KEY`/`auth-admin` en componentes cliente, perfil seguro y verificación estática SQL de `00014` y `00015` — **`PASS`**

### Resultados exactos de comandos

| Comando | Resultado | Detalle |
| --- | --- | --- |
| `pnpm --filter @kora/domain test` | **`PASS`** (exit `0`) | `7 / 7` pruebas aprobadas, `0` fallos. |
| `pnpm --filter @kora/db test` | **`PASS`** (exit `0`) | `21 / 21` pruebas aprobadas, `0` fallos (incluye `inspectTenantInvitation(..., clientKey)` y `getMyInvitationActivationStatus`). |
| `pnpm --filter web test` | **`PASS`** (exit `0`) | `59 / 59` pruebas aprobadas, `0` fallos. |
| `pnpm -r run check-types` | **`PASS`** (exit `0`) | `3 / 3` paquetes (`@kora/domain`, `@kora/db`, `web`). |
| `pnpm --filter web build` | **`PASS`** (exit `0`) | Next.js `15.5.29`, `34 / 34` rutas (`14.9s`, `Middleware 95.9 kB`); `/activar-acceso` sin query params, `/invitations/accept` redirección estática limpia. |

---

## 5. Riesgos residuales y limitaciones

1. **Casos de fallo parcial no resolubles automáticamente:**
   - **Caída simultánea de red durante `accept_tenant_invitation` y `get_my_invitation_activation_status`:** la aplicación preserva la cuenta sin borrarla (`uncertainState: true`, alerta estructurada `[activation-uncertain-state]`); el usuario puede recuperarse reintentando en *"Ya tengo cuenta"* (flujo idempotente), pero si la caída persiste requiere reintento posterior.
   - **Fallo de `auth.admin.deleteUser` durante una compensación confirmada:** si PostgreSQL confirmó que no hubo membresía pero GoTrue falla al eliminar el usuario recién creado, se emite `[activation-compensation-failed]` con `userId` e `invitationId` para limpieza manual o posterior intento autenticado del usuario.
2. **Paquete `server-only` no instalado:** la protección en tiempo de compilación actual descansa en `import 'next/headers'` + `assertServerOnly()` + test estático de escaneo cliente. Se recomienda añadir `server-only` explícitamente a `apps/web/package.json` cuando se realice actualización de dependencias.
3. **Spoofing de `x-forwarded-for` detrás de proxies no confiables:** `hashClientIpKey` depende de que el reverse proxy/plataforma de despliegue sobrescriba o sanitice `x-forwarded-for`. Si un atacante llama directamente a PostgREST con `anon` y `p_client_key` arbitrario, el límite por `code` (`10 / 15 min` sobre hashes reales) y la entropía de 160 bits siguen impidiendo fuerza bruta, aunque el bucket `inspect_client` a nivel PostgREST directo solo es estrictamente infalsificable cuando la llamada pasa por el servidor Next.js (mientras `accept_tenant_invitation` usa `auth.uid()`, infalsificable).
4. **Confianza operativa en la entrega del código:** al usar `email_confirm: true` sin correo electrónico, si el administrador entrega un código a la persona equivocada, esa persona podría crear la cuenta con el correo invitado. La mitigación operativa es la entrega presencial/canal privado verificado y la revocación inmediata desde `/equipo`.
5. **Validación viva pendiente en staging (`VAL-01`):** `00011`–`00015` siguen siendo exclusivamente locales; la ejecución real de los bloqueos `FOR UPDATE`, `activation_rate_limits`, `gen_random_bytes(20)`, GoTrue `auth.admin.createUser`/`deleteUser` y `Supabase Security Advisors` queda pendiente hasta tu autorización.
