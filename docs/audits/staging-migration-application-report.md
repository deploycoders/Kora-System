# Kora POS — Fase 3.9: Informe de aplicación de migraciones en staging (`cnezjenbqwmljvnndjhx`)

**Fecha:** 2026-11-30  
**Repositorio:** `J:\Mis proyectos\kora`  
**Proyecto destino autorizado:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`)  
**Estado de ejecución:** **DETENIDO EN FASE B (SIMULACIÓN CLI)** — **0 migraciones aplicadas; 0 escrituras ejecutadas en staging ni en producción.**

---

## 1. Project ref confirmado

Confirmado por ambos mecanismos antes de cualquier intento de simulación:

- **Supabase CLI local (`supabase/.temp/project-ref`):** `cnezjenbqwmljvnndjhx`
- **MCP `supabase-staging` (`get_project_url`):** `https://cnezjenbqwmljvnndjhx.supabase.co` (`cnezjenbqwmljvnndjhx`)
- **Motor PostgreSQL confirmado en staging:** `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` (`current_database = postgres`, `current_user = postgres`)

---

## 2. Preflight (Fase A) y simulación dry-run (Fase B)

### 2.1 Preflight obligatorio (Fase A) — APROBADO

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Directorio raíz | **PASS** | `J:\Mis proyectos\kora` |
| Migraciones `00001`–`00009` exactas | **PASS** | 9 archivos SQL (`00001` 202 465 B, `00002` 4 524 B, `00003` 15 588 B, `00004` 3 155 B, `00005` 1 294 B, `00006` 13 528 B, `00007` 17 243 B, `00008` 1 678 B, `00009` 1 967 B) |
| `git status --short` (solo lectura) | **PASS** | Árbol de trabajo limpio (commit previo del usuario confirmado) |
| Project ref vinculado + MCP staging | **PASS** | Ambos confirman exactamente `cnezjenbqwmljvnndjhx` |
| Versión PostgreSQL en staging | **PASS** | `PostgreSQL 17.12` |
| Esquema `public` vacío | **PASS** | `list_tables (public)` = `[]` |
| Historial remoto vacío | **PASS** | `list_migrations` = `[]` |

### 2.2 Simulación de aplicación (Fase B) — BLOQUEADA (`HTTP 403`)

1. **`pnpm exec supabase migration list --linked`** *(Target: `kora-pos-staging (cnezjenbqwmljvnndjhx)`)*:
   - **Resultado:** `exit code 1`
   - **Error exacto:**
     ```text
     Warning: --linked is deprecated and will be removed in v4. Use --remote instead
     Target: project kora-pos-staging (cnezjenbqwmljvnndjhx) · production
     Initialising login role...
     {"target":{"kind":"linked","project_ref":"cnezjenbqwmljvnndjhx","project_name":"kora-pos-staging","environment":"production"},"_tag":"Error","error":{"code":"DbConfigLoginRoleStatusError","message":"unexpected login role status 403: {\"message\":\"Your account does not have the necessary privileges to access this endpoint. For more details, refer to our documentation https://supabase.com/docs/guides/platform/access-control\"}"}}
     ```
2. **`pnpm exec supabase db push --dry-run`**:
   - **Observación de CLI v3 (`supabase@^3.3.0`):** sin `--remote`, la CLI v3 apunta por defecto al stack local (`127.0.0.1:54322`, no disponible sin Docker) e indica usar `--remote` para `kora-pos-staging (cnezjenbqwmljvnndjhx)`.
3. **`pnpm exec supabase db push --remote --dry-run`** *(Target: `kora-pos-staging (cnezjenbqwmljvnndjhx)`)*:
   - **Resultado:** `exit code 1`
   - **Error exacto:** idéntico `DbConfigLoginRoleStatusError` (`unexpected login role status 403: Your account does not have the necessary privileges to access this endpoint`).

### 2.3 Diagnóstico del bloqueo

- En Supabase CLI v3, al conectar contra un proyecto remoto vinculado sin contraseña directa de base de datos, la CLI solicita un rol temporal de conexión (`Initialising login role...`) mediante el endpoint Management API `/cli/login-role`.
- La sesión/token actualmente autenticada en la CLI de Supabase recibe **HTTP 403** sobre ese endpoint (típicamente porque el token de acceso configurado en la CLI es un token con permisos restringidos/scoped que no incluye privilegios de administración de base de datos / login-role, o corresponde a una cuenta sin rol Owner/Admin en la organización de `kora-pos-staging`).
- Siguiendo estrictamente el protocolo de Fase B y Fase C (*"Si el dry-run no muestra exactamente esas nueve migraciones, detenerse y explicar el motivo"* y *"No utilizar `db reset`, `db pull` ni SQL manual para sustituir el mecanismo de migraciones"*), **se detuvo el procedimiento sin ejecutar `supabase db push` ni utilizar SQL manual ni MCP de escritura**.

---

## 3. Migraciones aplicadas

**Ninguna (`0 / 9`).** No se ejecutó la Fase C.

| Orden | Archivo | Estado |
|---:|---|---|
| 1 | `00001_baseline_production_schema.sql` | **NO APLICADA** *(detenido en Fase B)* |
| 2 | `00002_harden_default_privileges.sql` | **NO APLICADA** |
| 3 | `00003_cleanup_residual_grants_and_rates_view.sql` | **NO APLICADA** |
| 4 | `00004_normalize_rls_policies_to_authenticated.sql` | **NO APLICADA** |
| 5 | `00005_revoke_unused_register_customer_payment.sql` | **NO APLICADA** |
| 6 | `00006_harden_void_refund_and_cash_close_rpcs.sql` | **NO APLICADA** |
| 7 | `00007_harden_tenant_active_state.sql` | **NO APLICADA** |
| 8 | `00008_selective_fk_indexes.sql` | **NO APLICADA** |
| 9 | `00009_allow_platform_admin_select_tenants.sql` | **NO APLICADA** |

---

## 4. Estado del historial remoto

- `supabase-staging/list_migrations`: `[]` (**0 migraciones registradas**, intacto).
- `supabase migration list --linked`: **bloqueado por HTTP 403 (`DbConfigLoginRoleStatusError`)**.

---

## 5. Conteos y comparaciones de catálogos

No ejecutados en Fase D al haberse detenido antes de la Fase C. Staging permanece **100 % vacío en `public`** (`0` tablas, `0` vistas, `0` funciones, `0` triggers, `0` políticas, `0` migraciones), idéntico al preflight de Fase A.

---

## 6. Verificación de grants, defaults y RLS

**Pendiente** hasta resolver el bloqueo de autenticación/privilegios de Supabase CLI y aplicar `00001`–`00009`. Incluye la prueba transaccional `ROLLBACK` documentada en `00002`.

---

## 7. Resultado de advisors

**Pendiente** (sin esquema aplicado en staging todavía).

---

## 8. Errores y advertencias registrados

1. **Error bloqueante (`DbConfigLoginRoleStatusError` — HTTP 403):** tanto `pnpm exec supabase migration list --linked` como `pnpm exec supabase db push --remote --dry-run` fallan en `Initialising login role...` con:
   `unexpected login role status 403: {"message":"Your account does not have the necessary privileges to access this endpoint. For more details, refer to our documentation https://supabase.com/docs/guides/platform/access-control"}`.
2. **Advertencia de sintaxis de Supabase CLI v3 (`^3.3.0`):**
   - `--linked` está deprecado en v3 (se reemplazará en v4 por `--remote`).
   - `supabase db push --dry-run` sin `--remote` apunta por defecto a `127.0.0.1:54322` (stack local Docker). En la próxima ejecución deberá usarse `supabase db push --remote --dry-run` y `supabase db push --remote`.
3. **Advertencia de entorno sandbox:** la CLI de Supabase requiere acceso fuera del sandbox para acceder a `C:\Users\josem\.supabase` y a la red de Supabase.

---

## 9. Pruebas y acciones pendientes

### Acción previa requerida para desbloquear la aplicación en staging
Elegir una de las siguientes vías (sin exponer secretos en el chat):

1. **Vía oficial recomendada (Supabase CLI):**
   - Verificar que la cuenta/token con la que se autenticó `supabase login` tenga rol **Owner** o **Admin** en la organización del proyecto `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) y permisos para crear login roles de CLI (o re-vincular localmente ejecutando `pnpm exec supabase link --project-ref cnezjenbqwmljvnndjhx` con la contraseña de base de datos de staging almacenada en el llavero local).
   - Comprobar en tu terminal que `pnpm exec supabase migration list --remote` y `pnpm exec supabase db push --remote --dry-run` listan exactamente `00001`–`00009` sin error 403.
2. **Vía alternativa (solo si tú la autorizas expresamente en una nueva fase):** aplicar ordenadamente las 9 migraciones usando la herramienta oficial `supabase-staging/apply_migration` del MCP de staging (que sí registra cada migración en `supabase_migrations.schema_migrations` y tiene conectividad verificada sobre `cnezjenbqwmljvnndjhx`). *(No se utilizó aquí porque la Fase 3.9 exige estrictamente Supabase CLI `db push`.)*

### Pruebas pendientes tras aplicar `00001`–`00009`
- Verificación completa de Fase D: catálogos (`21` tablas, `6` vistas, `49` funciones, `8` triggers incl. `auth.users.on_auth_user_created`, `75` índices, `22` políticas RLS `TO authenticated`), matriz de privilegios (`anon`, `service_role`, `authenticated`, `platform_admins`, `register_customer_payment`, `v_latest_exchange_rates`), prueba transaccional `ROLLBACK` de `00002`, historial remoto y `get_advisors`.
- Pruebas funcionales posteriores (requieren fase futura autorizada con usuarios/datos de prueba): acceso positivo real de `platform_admin` sobre `tenants`, operaciones correctivas (`close_cash_register`, `void_delivery_note`, `register_delivery_note_refund`) con suscripción vencida/suspendida vs `tenants.is_active = false`, y validaciones de roles/membresías (`00007`).

---

## 10. Veredicto final

### **`BLOCKED — MIGRATION FAILED`**

*(Bloqueado en la **Fase B — Simulación CLI** por error `HTTP 403 DbConfigLoginRoleStatusError` en la cuenta/token de Supabase CLI antes de iniciar la Fase C. Staging `cnezjenbqwmljvnndjhx` permanece completamente limpio e intacto con 0 escrituras realizadas.)*
