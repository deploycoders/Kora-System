# Kora POS — Fase 2.1: Diagnóstico de preparación del repositorio

**Fecha:** 2026-11-30 · **Alcance:** inspección local de solo lectura del repositorio `J:\Mis proyectos\kora`. No se modificaron archivos existentes, no se creó ningún commit, no se ejecutó SQL ni comandos remotos de Supabase CLI.

---

## 1. Estado de Git

| Propiedad | Estado verificado |
|---|---|
| **Rama activa** | `master` (rama sin commits todavía / *unborn branch*) |
| **Commits existentes** | **0** |
| **Remotos configurados (`git remote -v`)** | **Ninguno** (solo repositorio local) |
| **Identidad Git (`user.name` / `user.email`)** | Configurada (lista para crear commits locales) |
| **Archivos no ignorados sin seguimiento (`??`)** | **104** (105 incluyendo este informe) |
| **Entradas ignoradas activas (`!!`)** | 13 entradas: `.env`, `apps/web/.env.local`, `supabase/.temp/`, `.pnpm-store/`, `node_modules/` (×4), `.turbo/` (×4), `apps/web/.next/` |

### Revisión de `.gitignore` y `supabase/.gitignore`

- **Raíz ([.gitignore](file:///J:/Mis%20proyectos/kora/.gitignore)):** ignora `node_modules`, `.pnpm-store`, `dist`, `.next`, `.turbo`, `*.log`, `.env`, `.env.local`, `.env*.local`.
- **Supabase ([supabase/.gitignore](file:///J:/Mis%20proyectos/kora/supabase/.gitignore)):** ignora `.branches`, `.temp`, `.env.keys`, `.env.local`, `.env.*.local`.
- **Brechas detectadas en `.gitignore` raíz (antes del primer commit):**
  1. **No ignora `*.tsbuildinfo`** → `apps/web/tsconfig.tsbuildinfo` aparece actualmente como archivo sin seguimiento (`??`).
  2. **No ignora `.agents/`** → los 5 archivos locales de Antigravity/MCP aparecen como `??` y entrarían en un `git add .` descuidado.
  3. **No ignora variantes `.env.*`** (como `.env.staging`, `.env.production`, `.env.development` o `.env.keys` fuera de `supabase/`): solo ignora `.env`, `.env.local` y `.env*.local`. Conviene endurecer `.gitignore` añadiendo `.env.*` con excepción `!.env.example` antes de crear archivos de entorno de staging.
  4. *(Opcional)* **`next-env.d.ts`**: `apps/web/next-env.d.ts` es autogenerado por Next.js; suele ignorarse o fijarse explícitamente según política del equipo.

---

## 2. Inventario propuesto para el primer commit (sin ejecutarlo)

De los **105 archivos no ignorados** (104 existentes + este informe), se recomienda incluir **98 archivos** en el primer commit (o **97** si se decide excluir también `apps/web/next-env.d.ts`) y excluir explícitamente **7 archivos** actualmente no ignorados.

### 2.1 Archivos que SÍ deben versionarse (98 archivos)

| Bloque | Cantidad | Rutas exactas |
|---|---:|---|
| **Raíz del monorepo y documentación base** | **7** | `.gitignore`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `PRODUCT.md`, `PLAN-DE-KORA-ORGANIZADO.md` |
| **Informes de auditoría (`docs/audits/`)** | **4** | `docs/audits/production-schema-audit.md`, `docs/audits/security-findings-review.md`, `docs/audits/staging-reconstruction-plan.md`, `docs/audits/repository-readiness.md` |
| **Configuración reproducible y tipos de Supabase (`supabase/`)** | **4** | `supabase/.gitignore`, `supabase/config.toml`, `supabase/database.types.generated.ts`, `supabase/migrations/README.md` |
| **Paquete `@kora/domain`** | **7** | `packages/domain/package.json`, `packages/domain/tsconfig.json`, `packages/domain/test/run-tests.mjs`, `packages/domain/src/index.ts`, `packages/domain/src/money.ts`, `packages/domain/src/mixed-payments.ts`, `packages/domain/src/cash-closure.ts` |
| **Paquete `@kora/db`** | **17** | `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/test/services.test.mjs`, `packages/db/src/index.ts`, `packages/db/src/client/server.ts`, `packages/db/src/types/database.ts`, `packages/db/src/queries/{audit-logs,cash-closures,cash-register,customers,inventory,members,platform,rates,sales,suppliers,tenants}.ts` |
| **Aplicación `apps/web`** | **59** | `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/next.config.ts`, `apps/web/postcss.config.mjs`, `apps/web/next-env.d.ts` *(opcional)*, `apps/web/src/middleware.ts`, `apps/web/src/app/{globals.css,layout.tsx}`, `apps/web/src/app/login/page.tsx`, `apps/web/src/app/select-tenant/{page.tsx,_components/AutoSelectForm.tsx}`, `apps/web/src/app/(dashboard)/**` (15 archivos), `apps/web/src/app/platform/**` (9 archivos), `apps/web/src/app/actions/*.ts` (9 archivos), `apps/web/src/app/api/**/route.ts` (9 archivos), `apps/web/src/lib/**/*.ts` (6 archivos) |

> **Verificación:** `7 + 4 + 4 + 7 + 17 + 59 = 98` archivos. Ninguno contiene secretos ni credenciales.

### 2.2 Archivos que deben EXCLUIRSE del primer commit

#### A. Ya excluidos automáticamente por `.gitignore` (verificados)
- `.env` (raíz) — contiene variables de conexión y `SUPABASE_SERVICE_ROLE_KEY`.
- `apps/web/.env.local` — contiene variables de conexión y `SUPABASE_SERVICE_ROLE_KEY`.
- `supabase/.temp/` (`linked-project.json` y `cli-latest`).
- Dependencias y cachés de build: `node_modules/` (raíz y paquetes), `.pnpm-store/`, `apps/web/.next/`, `.turbo/` (raíz y paquetes).

#### B. NO ignorados actualmente por `.gitignore` (excluir explícitamente antes del commit)
| Archivo / carpeta | Cantidad | Motivo de exclusión |
|---|---:|---|
| `.agents/mcp_config.json`, `.agents/plugins/kora-supabase-production-readonly/*`, `.agents/plugins/kora-supabase-staging/*` | **5** | Configuración local de entorno/IDE Antigravity (incluye referencias de MCP locales no usadas por la app). |
| `apps/web/tsconfig.tsbuildinfo` | **1** | Caché incremental autogenerada por TypeScript (`tsc`); no debe versionarse. |
| `docs/database/production-schema-audit.md` | **1** | Borrador previo bloqueado de una etapa anterior, sustituido por `docs/audits/production-schema-audit.md`. |

*(Total excluidos entre los no ignorados: **7 archivos**; `97` existentes incluidos + `7` excluidos = `104` archivos actuales en `git status`.)*

---

## 3. Auditoría de exposición de secretos

Se ejecutó un escaneo automatizado sobre los **104 archivos no ignorados** buscando tokens PAT de Supabase (`sbp_*`), secret keys (`sb_secret_*`), JWTs (`eyJ...`), API keys de Google (`AQ.*`, `AIza*`), claves privadas PEM, headers `Bearer`, URIs PostgreSQL con credenciales y referencias a variables sensibles.

| Comprobación | Resultado | Detalle |
|---|---|---|
| **Secretos/tokens en los 104 archivos no ignorados** | ✅ **0 encontrados** | Cero PATs, cero JWTs, cero API keys, cero claves privadas, cero contraseñas ni URIs con credenciales. |
| **Archivos `.env` locales detectados** | ⚠️ **2 archivos** (ambos ignorados por Git) | `.env` y `apps/web/.env.local`. **Ambos declaran `SUPABASE_SERVICE_ROLE_KEY`** además de `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `NEXT_PUBLIC_APP_URL` *(valores no inspeccionados ni expuestos)*. |
| **Riesgo 1: `SUPABASE_SERVICE_ROLE_KEY` presente en `.env` y `apps/web/.env.local`** | **Alto (higiene local)** | El código de la aplicación (`packages/db/src/client/server.ts`) **no utiliza `SUPABASE_SERVICE_ROLE_KEY`**. Mantener la service role key de producción en archivos `.env` locales aumenta innecesariamente el radio de impacto ante errores locales. |
| **Riesgo 2: `.gitignore` incompleto para variantes `.env.*`** | **Medio** | `.gitignore` solo cubre `.env`, `.env.local` y `.env*.local`. Si se creara `.env.staging` o `.env.production`, Git **no lo ignoraría**. |
| **Riesgo 3: `.agents/` y `tsconfig.tsbuildinfo` sin ignorar** | **Bajo–Medio** | Un `git add .` sin actualizar `.gitignore` primero metería archivos locales de IDE y caché de compilación en el primer commit. |
| **Referencias a Project Refs en `docs/audits/`** | **Info (no secreto)** | Los Project Refs `fbcbdbsmvufgucptdmna` y `cnezjenbqwmljvnndjhx` son identificadores públicos de proyecto (aparecen en las URLs `*.supabase.co`); no son credenciales. |

---

## 4. Estado de Supabase CLI y configuración local

| Elemento | Estado verificado |
|---|---|
| **Instalación global en `PATH`** | No instalado globalmente (`where.exe supabase` sin resultados). |
| **Instalación local en el monorepo** | Instalado como `devDependency` en [package.json](file:///J:/Mis%20proyectos/kora/package.json#L14): `supabase@3.3.0` (`node_modules/supabase/package.json`). Última versión detectada anteriormente en `supabase/.temp/cli-latest`: `v3.4.0`. |
| **Nota de ejecución en sandbox** | `pnpm exec supabase --version` intenta crear `C:\Users\josem\.supabase` (bloqueado en sandbox con `EPERM`; funcionará normalmente en tu terminal local o con acceso al directorio de usuario). |
| **`supabase/config.toml`** | `project_id = "kora"` · `[db] major_version = 17` (coincide con PostgreSQL 17.12 de producción y staging) · `[db.migrations] enabled = true`, `schema_paths = []` · `[db.seed] enabled = true`, `sql_paths = ["./seed.sql"]` *(archivo `supabase/seed.sql` aún no existe)*. |
| **`supabase/.temp/linked-project.json`** | **⚠️ ENLAZADO ACTUALMENTE A PRODUCCIÓN:** `ref = fbcbdbsmvufgucptdmna` (`deploy.coders kora@gmail.com's Project`, org `xaqyvyererrfigkijwrp`). |
| **`supabase/migrations/`** | Contiene únicamente [README.md](file:///J:/Mis%20proyectos/kora/supabase/migrations/README.md) (desactualizado; 0 archivos `.sql`). |

> **Alerta operativa:** Mientras `supabase/.temp/linked-project.json` apunte a `fbcbdbsmvufgucptdmna`, **no debe ejecutarse ningún comando remoto de Supabase CLI** (`db push`, `db pull`, `migration repair`, etc.).

---

## 5. Procedimiento recomendado para enlazar exclusivamente a staging (`cnezjenbqwmljvnndjhx`)

*(Solo como procedimiento documentado; **no ejecutado** en esta fase.)*

1. **Actualizar `.gitignore` y crear el primer commit** (ver Sección 2) antes de realizar cambios en `supabase/`.
2. **Desvincular de producción** (desde la raíz del repositorio, con autorización):
   ```powershell
   pnpm exec supabase unlink
   ```
   *(Verifica que `supabase/.temp/linked-project.json` desaparece y ya no contiene `fbcbdbsmvufgucptdmna`.)*
3. **Enlazar exclusivamente al proyecto staging `cnezjenbqwmljvnndjhx`:**
   ```powershell
   pnpm exec supabase link --project-ref cnezjenbqwmljvnndjhx
   ```
   *(Introducir la contraseña de BD de **staging** cuando el CLI la solicite; nunca la de producción.)*
4. **Verificar el nuevo enlace local antes de cualquier otro comando:**
   - Leer `supabase/.temp/linked-project.json` y confirmar `ref: "cnezjenbqwmljvnndjhx"` y `name: "kora-pos-staging"`.
   - Confirmar que `supabase/.temp/` sigue ignorado por `supabase/.gitignore` (`git status` limpio).
5. **Revisión de `supabase/config.toml`:**
   - Confirmar `major_version = 17`.
   - Mantener `sql_paths = ["./seed.sql"]` únicamente cuando se cree `supabase/seed.sql` (o desactivar `[db.seed] enabled = false` temporalmente si se ejecuta `supabase db reset` local antes de crear el seed).
   - Evaluar activar `auto_expose_new_tables = false` en `[api]` de `config.toml` para que el entorno local también sea *secure-by-default* en paridad con la migración `00002`.

---

## 6. Decisión pendiente sobre `service_role` (para migración `00003`)

En producción se verificó que:
- `service_role` tiene **`SELECT/INSERT/UPDATE/DELETE = false`** en las 21 tablas y 6 vistas, y **`EXECUTE = false`** en las 49 funciones.
- Sin embargo, conserva **`TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` (`Dxtm`)** en las 21 tablas y 6 vistas (residuo de revocación incompleta).
- El código de Kora (`apps/web`, `packages/db`, `packages/domain`) **no utiliza `service_role`** en ningún archivo (toda la app opera con `NEXT_PUBLIC_SUPABASE_ANON_KEY` y sesiones `authenticated`).

**Opciones a confirmar antes de generar `00003_cleanup_residual_grants_and_rates_view.sql`:**

| Opción | Postura en `public` para `service_role` | Ventajas / Implicaciones |
|---|---|---|
| **Opción 1 (Recomendada)** | `REVOKE ALL` en las 21 tablas, 6 vistas y 49 funciones (0 privilegios en `public`). | Mínimo privilegio estricto, elimina el `TRUNCATE` suelto y coincide 100 % con el código actual. Si en el futuro un cron/webhook requiere `service_role`, se otorgarán permisos mínimos explícitos en la migración de esa funcionalidad. |
| **Opción 2** | Revocar `TRUNCATE`/`REFERENCES`/`TRIGGER`/`MAINTAIN` y otorgar privilegios explícitos (`SELECT/INSERT/UPDATE/DELETE` o `EXECUTE`) a `service_role`. | Solo justificable si existe un requerimiento inmediato de jobs backend sin sesión de usuario usando `SUPABASE_SERVICE_ROLE_KEY`. |

---

## 7. Secuencia recomendada para el siguiente paso (pendiente de tu aprobación)

1. **Aprobar el ajuste mínimo de `.gitignore`** (añadir `*.tsbuildinfo`, `.env.*` con `!.env.example`, `.agents/`, y definir si `apps/web/next-env.d.ts` se incluye o se ignora) y el destino del borrador obsoleto `docs/database/production-schema-audit.md`.
2. **Aprobar la creación del primer commit** con los 98 archivos limpios (verificando `git diff --cached --stat` antes del commit).
3. **Confirmar la Opción 1 u Opción 2 para `service_role`** y el momento para ejecutar `supabase unlink` + `supabase link --project-ref cnezjenbqwmljvnndjhx`.
