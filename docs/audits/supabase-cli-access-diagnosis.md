# Kora POS — Fase 3.9.1: Diagnóstico de autorización de Supabase CLI

**Fecha:** 2026-11-30  
**Proyecto staging objetivo:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`)  
**Error diagnosticado:** `DbConfigLoginRoleStatusError: unexpected login role status 403`  
**Restricciones cumplidas:** diagnóstico exclusivamente de solo lectura; no se ejecutó `db push`, `migration up`, `db reset`, `db pull`, `migration repair`, SQL remoto, MCP ni operaciones Git; no se cambió el proyecto vinculado ni `.env`; no se leyeron, mostraron ni solicitaron tokens, contraseñas ni cadenas de conexión.

---

## 1. Versión exacta de Supabase CLI

- **Comando ejecutado:** `pnpm exec supabase --version`
- **Versión instalada:** **`3.3.0`** (paquete local `supabase@^3.3.0`).
- **Aviso del binario:** existe versión `3.4.0` disponible, pero el error **no** corresponde a incompatibilidad de la versión `3.3.0`.

---

## 2. Identidad autenticada en la CLI *(sin datos sensibles)*

La CLI está autenticada actualmente en el perfil por defecto (`supabase`), pero **pertenece a otra cuenta/organización ajena a Kora POS**:

- **Comando ejecutado:** `pnpm exec supabase orgs list`
- **Organización accesible por la sesión actual de CLI (única):**
  - **Nombre:** `Miguel O Hara`
  - **ID / Slug:** `ujmmmvcbfdvkvqvpeeaf`

*(No se inspeccionaron ni imprimieron tokens de acceso ni archivos de credenciales.)*

---

## 3. Resultado de `supabase projects list` y acceso detectado a staging

- **Comando ejecutado:** `pnpm exec supabase projects list`
- **Proyectos visibles para la cuenta autenticada en la CLI:**

| Ref | Nombre | Organización | Región | Estado | `linked` |
|---|---|---|---|---|:---:|
| `dvgfybjyrftszgsqdzff` | `Rodemos` | `Miguel O Hara` (`ujmmmvcbfdvkvqvpeeaf`) | `us-east-2` | `INACTIVE` | `false` |
| `idwyfhufvgalylnvzyqr` | `Gana con el gocho` | `Miguel O Hara` (`ujmmmvcbfdvkvqvpeeaf`) | `us-east-1` | `ACTIVE_HEALTHY` | `false` |

- **Acceso detectado a staging (`cnezjenbqwmljvnndjhx`):** **NINGUNO.** Ni `cnezjenbqwmljvnndjhx` (`kora-pos-staging`) ni `fbcbdbsmvufgucptdmna` (producción Kora POS) aparecen entre los proyectos accesibles por la sesión actual de la CLI.
- **Organización de `cnezjenbqwmljvnndjhx`:** no es consultable desde la CLI con la sesión actual (al no tener acceso al proyecto), pero **queda demostrado que no pertenece a `Miguel O Hara` (`ujmmmvcbfdvkvqvpeeaf`)** — o la cuenta actualmente autenticada en la CLI no es miembro de la organización que aloja los proyectos de Kora POS.

---

## 4. Causa comprobada del HTTP 403 (`DbConfigLoginRoleStatusError`)

### Diagnóstico definitivo: **Cuenta equivocada / token de CLI perteneciente a otra cuenta**

**Evidencia verificada:**
1. El repositorio tiene correctamente vinculado `cnezjenbqwmljvnndjhx` en `supabase/.temp/project-ref` (confirmado también por `supabase-staging/get_project_url` → `https://cnezjenbqwmljvnndjhx.supabase.co`).
2. Sin embargo, el token activo de Supabase CLI (`supabase login`) está autenticado contra la cuenta/organización **`Miguel O Hara` (`ujmmmvcbfdvkvqvpeeaf`)**, que **solo ve `Rodemos` y `Gana con el gocho`** y carece por completo de acceso a `cnezjenbqwmljvnndjhx`.
3. Al ejecutar `pnpm exec supabase migration list --linked` o `pnpm exec supabase db push --remote --dry-run`, la CLI v3 intenta inicializar un rol temporal (`cli/login-role`) sobre `cnezjenbqwmljvnndjhx` enviando las credenciales de la cuenta `Miguel O Hara`. La Management API rechaza la solicitud con **HTTP 403** (*"Your account does not have the necessary privileges to access this endpoint"*).

### Permisos exigidos por Supabase CLI `3.3.0` (`cli/login-role` y `--remote`)

Verificado directamente en la salida oficial de `pnpm exec supabase db push --help` y `pnpm exec supabase migration list --help`:

- **Con `--remote` sin `--password` (usa `cli/login-role`):**
  - `database_write` *(para crear el rol temporal de login)*
  - `database_pooling_config_read`
  - `projects_read`
  - `branching_production_read` *(o `branching_development_read` en preview branch)*
- **Con `--remote` y `--password` (`-p`):**
  - Omite `database_write` (`cli/login-role`), **pero sigue exigiendo `projects_read` y `database_pooling_config_read`** vía Management API sobre el proyecto vinculado.

**Causas descartadas:** incompatibilidad de CLI `3.3.0`, corrupción de roles en staging (staging está 100 % vacío) y error de project ref local.

---

## 5. ¿Puede la CLI trabajar sin el endpoint `cli/login-role`?

**Sí**, oficialmente en Supabase CLI `3.3.0`, con una distinción crítica:

1. **Mediante URL directa de PostgreSQL (`--remote=<url>` — NO ejecutado):**
   - En Supabase CLI v3 (`db push --help` / `migration list --help`), el parámetro `--remote=<ref|branch|url>` acepta una URL directa de PostgreSQL (`postgresql://...`, equivalente al antiguo `--db-url` de CLI v2).
   - Este modo conecta **directamente a PostgreSQL sin invocar la Management API ni `cli/login-role`**, por lo que no depende del token de cuenta de la CLI (requiere únicamente la URL/contraseña directa de BD en el entorno local).
2. **Mediante contraseña de proyecto vinculado (`--remote -p <password>` — NO suficiente mientras persista la cuenta equivocada):**
   - Aunque `-p` evita `cli/login-role` (`database_write`), **no evita** las llamadas `projects_read` y `database_pooling_config_read` a la Management API usando el token de la CLI; por tanto, seguirá fallando mientras la CLI continúe autenticada con la cuenta `Miguel O Hara`.

---

## 6. Solución recomendada y pasos manuales necesarios

La solución más limpia, segura y reproducible es **autenticar la Supabase CLI con la cuenta propietaria de los proyectos de Kora POS** (en lugar de recurrir a cadenas de conexión manuales):

### Opción A — Recomendada: cambiar la sesión de Supabase CLI a la cuenta de Kora POS

Ejecutar manualmente en tu terminal local (no compartir tokens ni contraseñas en el chat):

1. Cerrar la sesión actual de `Miguel O Hara` (o, si deseas conservar ambas cuentas en la misma máquina, usar el flag global `--profile kora`):
   - Para reemplazar la sesión por defecto:
     ```powershell
     pnpm exec supabase logout
     pnpm exec supabase login
     ```
   - O para mantener un perfil separado sin perder acceso a `Miguel O Hara`:
     ```powershell
     pnpm exec supabase login --profile kora
     ```
2. Autenticarte en el navegador (o con un Personal Access Token con permisos Owner/Admin —o scoped token con `projects_read`, `database_pooling_config_read`, `database_write` y `branching_production_read`—) perteneciente a la cuenta que administra **`kora-pos-staging` (`cnezjenbqwmljvnndjhx`)**.
3. Verificar en modo solo lectura que `cnezjenbqwmljvnndjhx` ya aparece listado:
   ```powershell
   pnpm exec supabase orgs list
   pnpm exec supabase projects list
   ```
   *(O añadiendo `--profile kora` si elegiste perfil separado.)*
4. Comprobar la simulación sin escribir:
   ```powershell
   pnpm exec supabase migration list --remote
   pnpm exec supabase db push --remote --dry-run
   ```
   El `--dry-run` debe listar exclusivamente `00001`–`00009` en orden, sin error 403.

### Opción B — Alternativa oficial sin `cli/login-role` (solo si prefieres no cambiar la sesión de la CLI)

Si no deseas cambiar la sesión de `supabase login`, Supabase CLI `3.3.0` permite ejecutar `migration list` y `db push` pasando la URL directa de sesión de PostgreSQL de staging en `--remote=<url>` desde tu entorno local (sin exponer la URL ni la contraseña). No obstante, la **Opción A** es preferible para mantener la trazabilidad normal del proyecto vinculado.
