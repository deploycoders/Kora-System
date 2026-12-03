# Kora POS — Informe de Diseño e Implementación de GAP-04 (Alta y Activación de Usuarios sin Correo)

**Fecha:** `2026-12-01`  
**Fases cubiertas:** `3.18` (rediseño funcional sin correo) + `3.19` (auditoría de seguridad y endurecimiento final — referencia autoritativa en [`docs/audits/gap-04-security-review-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-04-security-review-report.md))  
**Repositorio:** `J:\Mis proyectos\kora` (rama `master`)  
**Estado de entornos:** **0 escrituras en staging (`cnezjenbqwmljvnndjhx`)**, **0 migraciones aplicadas remotamente (`00014` y `00015` son exclusivamente locales)**, **0 conexiones a producción (`fbcbdbsmvufgucptdmna`)**, **0 cambios en `00001`–`00013`**, **0 ediciones a `.env`**, **0 operaciones Git**.

---

## 1. Flujo definitivo (consolidado a Fase 3.19)

### A. Alta de empleados desde `/equipo`
1. Un `owner` o `admin` autenticado del negocio (con suscripción vigente y cupo `max_users` disponible) ingresa únicamente el **correo electrónico**, el **rol permitido** (`cajero` o `almacen`; `admin` solo si el actor es `owner`; nunca `owner`) y la **vigencia** (`1`–`30` días).
2. No se solicita contraseña al administrador y no se envía ningún correo electrónico.
3. El RPC `public.create_tenant_invitation` genera un código criptográfico de un solo uso de **160 bits efectivos íntegros** (`KORA-XXXX-...`), persiste exclusivamente su hash SHA-256 en `public.tenant_invitations` con `delivery_channel = 'manual_code'` y audita `member.invited`.
4. La interfaz en [`TeamManagementPanel.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/equipo/_components/TeamManagementPanel.tsx) muestra **una sola vez** el código de activación (con botón de copia) y, **por separado**, la dirección limpia **`/activar-acceso`** sin parámetros de consulta ni secretos en la URL, acompañada de un aviso explícito de entrega personal por canal privado externo sin publicación.

### B. Activación personal del empleado en `/activar-acceso`
- La ruta [`/activar-acceso`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/activar-acceso/page.tsx) es accesible tanto sin sesión como con sesión activa sin cookie de negocio (`middleware.ts`). Si recibe `code`, `token` o `tenant` en parámetros de consulta, redirige inmediatamente a `/activar-acceso` para purgar la URL. La ruta heredada [`/invitations/accept`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/invitations/accept/page.tsx) redirige siempre a `/activar-acceso` descartando cualquier parámetro de consulta.
- **Paso 1 — Validación del código (`inspectActivationCodeAction` → `inspect_tenant_invitation(p_code, p_tenant_id, p_client_key)`):** aplica rate limiting distribuido en PostgreSQL, valida el formato canónico exacto (`^[A-HJ-NP-Z2-9]{32}$` tras normalización), existencia por hash SHA-256, correspondencia con `tenant_id` (si se aporta), estado `pending`, no expiración, no revocación, no consumo previo, negocio activo, suscripción vigente y cupo `max_users`. Nunca consulta `auth.users` ni revela a visitantes no autenticados si existe cuenta previa.
- **Paso 2A — Usuario nuevo (`activateNewUserAction`):** tras validar el código, muestra correo (no editable), negocio y rol; solicita nombre completo, contraseña y confirmación; crea la cuenta Auth confirmada exclusivamente desde servidor (`auth.admin.createUser` con `email_confirm: true`), inicia sesión real (`signInWithPassword`), ejecuta `accept_tenant_invitation` bajo el rol PostgreSQL `authenticated`, consume el código atómicamente (`activation_mode = 'new_account'`), fija `kora_tenant_id` y deja la sesión activa.
- **Paso 2B — Usuario con cuenta Auth existente (`activateExistingUserAction`):** exige autenticación de esa cuenta (sesión activa coincidente o `signInWithPassword` con su contraseña actual), comprueba coincidencia exacta del correo, muestra negocio y rol, vincula la membresía y consume el código (`activation_mode = 'existing_account'`) sin duplicar cuenta ni alterar su contraseña. Si el mismo usuario reintenta tras una aceptación ya confirmada, el flujo responde de forma idempotente.

### C. Perfil personal en `/perfil`
- Disponible en [`/perfil`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/perfil/page.tsx) desde el menú lateral ([`layout.tsx`](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/layout.tsx)).
- Permite consultar datos propios (correo, negocio y rol), actualizar el nombre propio mediante `public.update_my_profile(p_full_name text)` (`00015`) + sincronización best-effort de metadatos Auth, y cambiar la propia contraseña verificando primero la contraseña actual (`signInWithPassword` + `auth.updateUser({ password })`).
- Ningún administrador puede consultar ni modificar contraseñas ajenas.

---

## 2. Decisiones de arquitectura

1. **Cero privilegios adicionales para `service_role` en PostgreSQL:** `service_role` conserva **0 grants en `public`**. [`auth-admin.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/supabase/auth-admin.ts) encapsula exclusivamente `auth.admin.createUser` y `auth.admin.deleteUser` (GoTrue Admin API) en servidor, protegido mediante `import 'next/headers'` (límite RSC en compilación) y `assertServerOnly()` al cargar el módulo.
2. **Vinculación siempre como `authenticated`:** tras crear la cuenta Auth confirmada, el servidor inicia sesión con las credenciales elegidas por el empleado usando el cliente SSR estándar y ejecuta `public.accept_tenant_invitation` bajo un JWT `authenticated` real.
3. **Separación lista para Kora Local:** identidad global (`auth.users` + `public.profiles`), membresías por negocio (`public.tenant_memberships`) y mecanismo de entrega (`public.tenant_invitations.delivery_channel` ∈ `manual_code | local_handoff | email` + [`activation-code.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-code.ts) + [`activation-service.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-service.ts)) permanecen desacoplados sin implementar aún infraestructura offline.
4. **Cero oráculo de existencia de cuentas:** `public.inspect_tenant_invitation` **nunca consulta `auth.users`**. Para visitantes no autenticados, `/activar-acceso` presenta de forma neutra *"Soy nuevo en Kora"* y *"Ya tengo cuenta"*.
5. **Autorización de `email_confirm: true`:** es intencional en este modelo sin correo; la confianza operativa recae en que el `owner`/`admin` verifique la identidad real del empleado antes de entregarle personalmente el código de un solo uso.

---

## 3. Migraciones locales nuevas y modificadas

Las migraciones `00001`–`00013` **no fueron modificadas** y ninguna migración (`00011`–`00015`) se aplicó remotamente.

| Migración | Tipo | Motivo y contenido consolidado (Fase 3.19) |
| --- | --- | --- |
| [`supabase/migrations/00014_add_tenant_invitations.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00014_add_tenant_invitations.sql) | **Migración local** (no aplicada en ningún entorno) | Crea `public.tenant_invitations` (`delivery_channel`, `activation_mode`, `token_hash` excluido de `GRANT SELECT`), `public.activation_rate_limits` (RLS activado, `0` políticas, `REVOKE ALL` a todos los roles cliente), helpers privados `_normalize_activation_code` y `_consume_activation_rate_limit` (sin `GRANT` a clientes), y 6 RPCs `SECURITY DEFINER`: `create_tenant_invitation(uuid, text, text, integer, text)`, `inspect_tenant_invitation(text, uuid, text)` (único RPC concedido a `anon, authenticated`, sin leer `auth.users`), `get_my_invitation_activation_status(text, uuid)` (`STABLE`, solo `authenticated`), `revoke_tenant_invitation(uuid, uuid)`, `accept_tenant_invitation(text, uuid, text, text)` (atómico, idempotente para el mismo usuario, con rate limiting `K0004`) y `reject_tenant_invitation(uuid)` (orden de bloqueos `tenants -> tenant_invitations`). |
| [`supabase/migrations/00015_add_update_my_profile_rpc.sql`](file:///J:/Mis%20proyectos/kora/supabase/migrations/00015_add_update_my_profile_rpc.sql) | **Migración local** (no aplicada en ningún entorno) | Necesaria porque `00003` y `00004` restringen `public.profiles` a `SELECT` para `authenticated`. Crea `public.update_my_profile(p_full_name text)` (`SECURITY DEFINER`, `search_path = 'pg_catalog', 'public'`, `GRANT EXECUTE TO authenticated` exclusivamente, sin parámetro `user_id`). |

---

## 4. Seguridad de códigos de activación

- **Entropía efectiva exacta (160 bits íntegros):** `extensions.gen_random_bytes(20)` genera **20 bytes** (`160` bits) empaquetados biyectivamente en 4 bloques de 5 bytes → 8 símbolos Base32 sin ambigüedad (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, `0/O/1/I` excluidos) = **32 caracteres exactos** (`0` bits truncados/descartados, $2^{160} \approx 1.46 \times 10^{48}$ combinaciones), formateados como `KORA-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX`. Nunca se utiliza `Math.random`.
- **Secreto fuera de URLs:** `buildActivationPath()` retorna estrictamente `'/activar-acceso'`; ningún flujo ni redirección coloca el código en query params ni fragmentos.
- **Almacenamiento exclusivo de hash:** solo se persiste `token_hash` (SHA-256 del código normalizado), excluido de `GRANT SELECT` sobre `tenant_invitations`.
- **Rate limiting distribuido en PostgreSQL:** `public.activation_rate_limits` + `public._consume_activation_rate_limit` con `INSERT ... ON CONFLICT DO UPDATE` atómico y limpieza acotada (`LIMIT 100`) de ventanas expiradas. [`rate-limit.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/security/rate-limit.ts) no usa `Map` en memoria; únicamente calcula `hashClientIpKey(ip)` (SHA-256) para `p_client_key`. Aplica límites por cliente/usuario (`15 / 15 min`, con bucket aislado `inspect_direct:anon` si falta `p_client_key`) y por código únicamente sobre `token_hash` existentes (`10 / 15 min`), evitando bloat de tabla y bloqueos indiscriminados de terceros.
- **Uso único, concurrencia y auditoría:** orden de bloqueos determinista `tenants FOR UPDATE -> tenant_invitations FOR UPDATE -> tenant_memberships`, validación de `max_users` bajo bloqueo transaccional, y auditoría de `member.invited`, `member.invitation_revoked`, `member.invitation_accepted` y `member.invitation_rejected` sin registrar jamás códigos en claro ni contraseñas.

---

## 5. Tratamiento de usuarios nuevos y existentes

- **Visitante no autenticado:** `inspectActivationCodeService` no consulta `auth.users` ni devuelve indicadores de cuenta preexistente (`sessionEmail = null`, `emailMatchesSession = null`).
- **Usuario nuevo:** `createConfirmedAuthUser` crea la cuenta con `email_confirm: true` y `user_metadata: { full_name }`, inicia sesión, ejecuta `accept_tenant_invitation(..., 'new_account', fullName)` y asigna `kora_tenant_id`.
- **Usuario existente:**
  - Si ya está autenticado con el correo invitado, vincula directamente sin pedir ni alterar contraseña.
  - Si ya está autenticado con otro correo, se rechaza (`403`) y se solicita cerrar sesión.
  - Si no está autenticado, inicia sesión con `signInWithPassword` sobre el correo invitado; si intenta por error la pestaña de usuario nuevo, GoTrue devuelve `email_exists`, no se modifica ni elimina su cuenta, no se consume el código y se le guía de forma neutra a *"Ya tengo cuenta"*.

---

## 6. Recuperación, idempotencia y compensación segura de fallos parciales

Como Supabase Auth y PostgreSQL no comparten una misma transacción ACID, el servidor aplica el siguiente protocolo en [`activation-service.ts`](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/invitations/activation-service.ts):

1. **Fallo antes de `accept_tenant_invitation`** (p. ej. fallo en `signInWithPassword` tras crear un usuario nuevo): al no haberse invocado aún la vinculación en PostgreSQL, se cierra sesión y se compensa eliminando exclusivamente `newlyCreatedUserId` (`auth.admin.deleteUser`).
2. **Error durante o tras `accept_tenant_invitation` (p. ej. pérdida de respuesta de red o timeout):** **nunca** se ejecuta `deleteUser` a ciegas. El servidor consulta primero `public.get_my_invitation_activation_status(p_token, p_tenant_id)`:
   - Si PostgreSQL confirma `has_membership = true` o `accepted_by_me = true`: **no se borra el usuario**; la operación se recupera limpiamente (`recoveredAfterNetworkError: true`).
   - Si la verificación también falla por caída total de red (estado indeterminado): **no se borra el usuario** (`503`, `uncertainState: true`, alerta estructurada `[activation-uncertain-state]`); el empleado puede reintentar desde *"Ya tengo cuenta"* de forma idempotente.
   - Solo si PostgreSQL confirma con certeza `has_membership = false && accepted_by_me = false` se ejecuta `signOut()` + `auth.admin.deleteUser(newlyCreatedUserId)` (y si `deleteUser` falla, se registra `[activation-compensation-failed]` sin secretos).
3. **Reintento idempotente:** `accept_tenant_invitation` y `activateExistingUserWithCodeService` devuelven éxito si el mismo usuario autenticado reintenta con un código que él mismo ya consumió con membresía activa, mientras cualquier tercero es rechazado.
4. **Cuentas preexistentes protegidas:** `newlyCreatedUserId` solo existe cuando `createConfirmedAuthUser` creó la cuenta en esa misma solicitud; una cuenta preexistente nunca puede ser eliminada.

---

## 7. Pruebas y resultados consolidados (Fase 3.19)

### Distinción de alcance de pruebas
- **Pruebas unitarias, con mocks y auditoría estática SQL/código (ejecutadas en Fase 3.19):** cubren los escenarios funcionales y de seguridad de `GAP-04` en [`gap04-no-email-activation.test.mjs`](file:///J:/Mis%20proyectos/kora/apps/web/test/gap04-no-email-activation.test.mjs) (entropía 160-bit, código inválido/expirado/revocado/consumido, usuario nuevo/existente, correo diferente, duplicado, `max_users`, RBAC, concurrencia misma invitación y última plaza, error de red post-commit, estado indeterminado, reintento idempotente, fallo Auth y SignIn, rate limiting distribuido entre 2 instancias simuladas sin bloquear terceros, ausencia de secreto en URL, ausencia de `SUPABASE_SERVICE_ROLE_KEY` en código cliente, perfil seguro y auditoría estática de `00014`/`00015`).
- **Pruebas reales de integración E2E en staging (`VAL-01`):** **NO ejecutadas todavía** (pendientes de revisión y aplicación autorizada de `00011`–`00015` en `kora-pos-staging`).

### Resultados exactos más recientes (ejecución de Fase 3.19)

| Comando | Resultado | Evidencia |
| --- | --- | --- |
| `pnpm --filter @kora/domain test` | **`PASS`** (exit `0`) | `7 / 7` pruebas aprobadas, `0` fallos. |
| `pnpm --filter @kora/db test` | **`PASS`** (exit `0`) | `21 / 21` pruebas aprobadas, `0` fallos. |
| `pnpm --filter web test` | **`PASS`** (exit `0`) | `59 / 59` pruebas aprobadas, `0` fallos *(nota: ejecuciones anteriores de Fase 3.18 reportaron `61 / 61`; ambos valores corresponden a ejecuciones de fases distintas)*. |
| `pnpm -r run check-types` | **`PASS`** (exit `0`) | `3 / 3` paquetes sin errores (`@kora/domain`, `@kora/db`, `web`). |
| `pnpm --filter web build` | **`PASS`** (exit `0`) | Next.js `15.5.29`, `34 / 34` rutas generadas (`14.9s`, `Middleware 95.9 kB`). |

---

## 8. Limitaciones pendientes

1. **Aplicación y validación viva en staging (`VAL-01`):** `00011`–`00015` existen solo en local; resta revisarlas, autorizar su aplicación en `kora-pos-staging` (`cnezjenbqwmljvnndjhx`), ejecutar pruebas E2E reales contra GoTrue y PostgreSQL `17.12` y revisar `Supabase Security Advisors`.
2. **Paquete npm `server-only`:** no está instalado en `apps/web/package.json`; actualmente el límite en compilación se aplica mediante `import 'next/headers'` + `assertServerOnly()` + test estático de escaneo de componentes cliente.
3. **Casos de fallo parcial no resolubles automáticamente:** caída simultánea de red durante aceptación y verificación de estado (`uncertainState: true`, requiere reintento posterior) o fallo de `auth.admin.deleteUser` durante una compensación confirmada (`[activation-compensation-failed]`).
4. **Recuperación de contraseña sin correo:** fuera del alcance de `GAP-04`; requerirá un flujo futuro independiente y controlado con verificación de identidad.
