# Kora POS — Revisión Adversarial del Bootstrap del Primer `platform_admin`

**Fecha:** `2026-12-01`  
**Documento auditado:** Sección 10 de `docs/audits/staging-integral-validation-report.md`  
**Proyecto inspeccionado (exclusivamente solo lectura):** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`, `PostgreSQL 17.12`)  
**Estado de ejecución:** **NO EJECUTADO** — Auditoría estrictamente de solo lectura y propuesta SQL para revisión y autorización posterior.

---

# Parte I — Diagnóstico de la revisión adversarial

## 1. Evidencia de catálogos verificada en `kora-pos-staging` (solo lectura)

Antes de evaluar el procedimiento, se inspeccionaron directamente las tablas, constraints, roles, triggers y configuraciones en `cnezjenbqwmljvnndjhx` mediante consultas `SELECT`:

- **`public.platform_admins`:** propietario `postgres`, `relrowsecurity = true`, `relforcerowsecurity = false`, `0` políticas RLS (deny-all), `relacl = {postgres=arwdDxtm/postgres}`. Columnas: `user_id uuid NOT NULL` (`PK`, `FK → auth.users(id) ON DELETE CASCADE`) y `created_at timestamptz NOT NULL DEFAULT now()`.
- **`public.platform_audit_logs`:** propietario `postgres`, `relrowsecurity = true`, `relforcerowsecurity = false`, `relacl = {postgres=arwdDxtm/postgres,authenticated=r/postgres}`. Columnas relevantes: `admin_user_id uuid NULL` (`FK → auth.users(id) ON DELETE SET NULL`), `tenant_id uuid NULL`, `action text NOT NULL`, `entity_type text NOT NULL`, `entity_id uuid NULL`, `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`. Constraints: `length(btrim(action)) > 0`, `length(btrim(entity_type)) > 0`, `jsonb_typeof(metadata) = 'object'`.
- **Roles:** `postgres` tiene `rolbypassrls = true` y es dueño de las tablas; `authenticated` y `anon` tienen `rolbypassrls = false` y `0` permisos de escritura.
- **Funciones:** `is_platform_admin()` es `STABLE SECURITY DEFINER` con `SET search_path TO 'pg_catalog', 'public'` y evalúa únicamente `EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.user_id = auth.uid())`. `handle_new_user()` (trigger `on_auth_user_created` en `auth.users`) inserta `(new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email)` en `public.profiles` con `ON CONFLICT (id) DO NOTHING`.
- **Columnas de `auth.users` verificadas:** `id`, `email`, `email_confirmed_at`, `confirmed_at`, `deleted_at`, `banned_until`, `is_anonymous`, `is_sso_user`, `raw_user_meta_data`.
- **`pg_settings`:** se verificó que **ningún parámetro de `pg_settings`** (incluidos `cluster_name` y `server_version`) expone el project ref `cnezjenbqwmljvnndjhx` dentro del motor PostgreSQL.

---

## 2. Evaluación de los 7 criterios obligatorios

| # | Criterio | Resultado sobre Sección 10 | Diagnóstico adversarial |
|---|---|---|---|
| **1** | Funciona con `platform_admins` sin políticas RLS y sin permisos de escritura para clientes | **`PASS` (con ajuste menor)** | Confirmado en catálogo: `postgres` es propietario, tiene `rolbypassrls = true` y `relforcerowsecurity = false`, tanto en `platform_admins` como en `platform_audit_logs`. Ejecutar como `postgres` no requiere ninguna política RLS ni `GRANT` adicional. **Ajuste:** el SQL debe verificar explícitamente `current_user = 'postgres'`. |
| **2** | La identidad de Auth se vincula correctamente con `platform_admins` | **`BRECHA MEDIA`** (mitigada en SQL propuesto) | El vínculo estructural `platform_admins.user_id → auth.users(id)` e `is_platform_admin()` (`auth.uid()`) es correcto. **Brechas detectadas en Sección 10:** (a) no filtraba cuentas `deleted_at IS NULL`, no baneadas (`banned_until`), `is_anonymous = false` ni `is_sso_user = false`; (b) proponía el TLD `.local` (`@kora-staging.local`), que algunos validadores estrictos rechazan — se recomienda dominio RFC 2606 (`@kora-staging.example.com`); (c) no definía `admin_user_id` en `platform_audit_logs`: conviene dejar `admin_user_id = NULL` (operación del operador `postgres`, no autopromoción) registrando `bootstrapped_user_id` y `executed_by_role` en `metadata`. |
| **3** | No permite autopromoción ni escalada de privilegios | **`PASS`** | No se crean funciones persistentes, endpoints ni políticas RLS; `platform_admins` permanece deny-all para roles cliente (`PUBLIC`, `anon`, `authenticated`, `service_role`). El bloque propuesto es un `DO $$ ... $$` anónimo ejecutado fuera de banda por el operador. Además, ser `platform_admin` no otorga acceso operativo POS sobre tenants (`has_tenant_role` permanece `false`). |
| **4** | Seguro ante ejecuciones repetidas (idempotencia y concurrencia) | **`BRECHA ALTA`** (mitigada en SQL propuesto) | **3 defectos encontrados en Sección 10:** (a) si el usuario ya existía en `platform_admins`, `ON CONFLICT DO NOTHING` evitaba duplicar la fila pero la Sección 10 no impedía insertar registros duplicados `platform_admin.bootstrapped` en `platform_audit_logs`; (b) si se re-ejecutaba accidentalmente con *otro* correo, `ON CONFLICT (user_id) DO NOTHING` habría promovido un segundo `platform_admin`; (c) no bloqueaba `platform_admins` contra ejecuciones concurrentes. El SQL propuesto corrige los tres puntos con `LOCK TABLE ... IN SHARE ROW EXCLUSIVE MODE`, salida temprana idempotente si `v_user_id` ya es admin (0 escrituras), y aborto `RAISE EXCEPTION` si ya existe otro admin distinto. |
| **5** | Valida explícitamente el proyecto staging `cnezjenbqwmljvnndjhx` | **`BRECHA ALTA`** (mitigada con doble compuerta) | **Hallazgo clave verificado en catálogo:** PostgreSQL en Supabase **no expone** `cnezjenbqwmljvnndjhx` en `pg_settings`, `cluster_name` ni `current_database()` (`postgres`). Por lo tanto, una validación exclusivamente SQL no puede leer el `project_ref` del servidor. Se requiere una **doble compuerta obligatoria**: (1) verificación externa obligatoria del canal (`https://supabase.com/dashboard/project/cnezjenbqwmljvnndjhx/sql`, `supabase-staging/get_project_url`, o `supabase/.temp/project-ref`); y (2) guardias internas fail-closed en el SQL (`current_user = 'postgres'`, `current_database() = 'postgres'`, verificación de huella de migraciones `00001`–`00009` exactas incluyendo `00009`, y exigencia de `platform_admins = 0` y `tenants = 0` en la rama de bootstrap inicial para abortar inmediatamente ante cualquier ejecución accidental en producción). |
| **6** | Contempla `mailer_autoconfirm = false` sin depender de correos reales | **`PASS` (con advertencia crítica)** | Con `mailer_autoconfirm = false` (confirmado en `BLK-01`), tanto el login en GoTrue como `platform_create_tenant` requieren `email_confirmed_at IS NOT NULL`. Crear la cuenta vía **Supabase Dashboard (`Authentication → Users → Add user`) marcando `Auto Confirm User`** confirma la cuenta sin enviar ningún correo real, dispara `on_auth_user_created` (`handle_new_user`) para crear `public.profiles` y crea correctamente el registro en `auth.identities`. **Advertencia crítica:** nunca crear la cuenta con `INSERT INTO auth.users` directo en SQL, ya que omite `auth.identities` y el hashing estándar de GoTrue y rompería `signInWithPassword`. |
| **7** | No requiere modificar migraciones, políticas RLS ni permisos generales | **`PASS`** | Confirmado al 100 %. No se toca `supabase/migrations/`, no se ejecutan sentencias DDL (`CREATE`, `ALTER`, `DROP`, `GRANT`, `REVOKE`) y no se modifica ninguna política RLS ni función PostgreSQL. |

---

## 3. Hallazgos adversariales consolidados sobre la Sección 10

| ID | Severidad | Hallazgo en Sección 10 | Mitigación incorporada |
|---|---|---|---|
| `ADV-01` | `HIGH` | Sin compuerta explícita de verificación del proyecto `cnezjenbqwmljvnndjhx`, y PostgreSQL no expone `project_ref` en `pg_settings`. | Doble compuerta: verificación externa obligatoria del canal + huella de migraciones `00001`–`00009` + aserción `platform_admins = 0` y `tenants = 0` en el alta inicial. |
| `ADV-02` | `HIGH` | Re-ejecutar el bootstrap generaría filas duplicadas en `platform_audit_logs` y, con otro correo, promovería silenciosamente un segundo `platform_admin`. | `LOCK TABLE public.platform_admins IN SHARE ROW EXCLUSIVE MODE`, retorno idempotente temprano si `v_user_id` ya existe (0 escrituras), y `RAISE EXCEPTION` si existe otro admin distinto. |
| `ADV-03` | `MEDIUM` | Búsqueda en `auth.users` sin descartar usuarios eliminados, baneados, anónimos o SSO; `admin_user_id` ambiguo en auditoría. | Filtro estricto (`deleted_at IS NULL`, `banned_until`, `is_anonymous = false`, `is_sso_user = false`, `email_confirmed_at IS NOT NULL`, `profiles` existente) y `admin_user_id = NULL` con metadata del operador. |
| `ADV-04` | `LOW` | Ejemplo de correo `.local` puede ser rechazado por validadores estrictos; falta de verificación `current_user = 'postgres'`. | Usar dominio reservado RFC 2606 (`qa-platform-admin@kora-staging.example.com`) y validar `current_user = 'postgres'` dentro del bloque SQL. |
| `ADV-05` | `INFO` | Riesgo operativo de que un operador intente crear el usuario Auth por SQL directo en vez de Dashboard/Auth API. | Prohibición explícita de `INSERT INTO auth.users`; creación obligatoria vía Dashboard `Add user` con `Auto Confirm User` (sin correos reales y compatible con `mailer_autoconfirm = false`). |

---

## 4. Procedimiento operativo corregido (resumen paso a paso)

1. **Compuerta 1 — Confirmar canal de staging (`cnezjenbqwmljvnndjhx`):** verificar antes de cualquier acción que el Dashboard abierto corresponde exactamente a `/project/cnezjenbqwmljvnndjhx` (o que el MCP utilizado es exclusivamente `supabase-staging` con URL `https://cnezjenbqwmljvnndjhx.supabase.co`).
2. **Paso 1 — Crear la cuenta Auth sin correos reales:** en el Dashboard de `kora-pos-staging` (`Authentication → Users → Add user`), crear `qa-platform-admin@kora-staging.example.com` con contraseña fuerte generada localmente y la casilla **`Auto Confirm User` marcada** (respeta `mailer_autoconfirm = false`, no envía correo y crea `auth.users` + `auth.identities` + dispara `handle_new_user` → `public.profiles`).
3. **Paso 2 — Ejecutar Bloque A (solo lectura):** confirmar 1 usuario elegible confirmado, 1 perfil en `public.profiles`, `9` migraciones `00001`–`00009` y `0` filas en `platform_admins` / `tenants`.
4. **Paso 3 — Ejecutar Bloque B (solo tras autorización expresa):** ejecutar el bloque transaccional `BEGIN; DO $$ ... $$; COMMIT;` de la Parte II como `postgres`.
5. **Paso 4 — Ejecutar Bloque C (solo lectura) y validación funcional:** confirmar `1` fila en `platform_admins` y `1` evento `platform_admin.bootstrapped` en `platform_audit_logs`, y verificar login en `apps/web` → `GET /api/auth/me` (`isPlatformAdmin: true`) → redirección a `/platform`.

### Dictamen de la revisión adversarial

**`APPROVED WITH MANDATORY HARDENING`** — El enfoque arquitectónico (alta vía Dashboard con `Auto Confirm User` + promoción fuera de banda como `postgres` sin tocar RLS, permisos ni migraciones) es seguro y viable, **siempre que se aplique el SQL endurecido de la Parte II** en lugar de la descripción genérica de la Sección 10.

---

# Parte II — SQL exacto propuesto (para revisión y autorización)

> **IMPORTANTE:** Ninguno de los bloques siguientes ha sido ejecutado. El **Bloque B** realiza escritura controlada en `public.platform_admins` y `public.platform_audit_logs` y **solo debe ejecutarse tras revisión y autorización expresa**, verificando previamente que el canal activo corresponde al proyecto **`cnezjenbqwmljvnndjhx` (`kora-pos-staging`)**.

## Bloque A — Pre-check obligatorio (solo lectura)

Sustituir `'qa-platform-admin@kora-staging.example.com'` si se elige otro correo de prueba RFC 2606 creado previamente con `Auto Confirm User`.

```sql
-- PRE-CHECK DE SOLO LECTURA — Verificar destino staging antes de ejecutar Bloque B
SELECT
  current_user AS executed_as,
  current_database() AS database_name,
  (SELECT count(*) FROM supabase_migrations.schema_migrations) AS migration_count,
  EXISTS (
    SELECT 1
    FROM supabase_migrations.schema_migrations
    WHERE version = '00009'
  ) AS has_migration_00009,
  (SELECT count(*) FROM public.platform_admins) AS current_platform_admins,
  (SELECT count(*) FROM public.tenants) AS current_tenants;

SELECT
  u.id AS user_id,
  u.email,
  u.email_confirmed_at IS NOT NULL AS email_confirmed,
  u.deleted_at IS NULL AS not_deleted,
  (u.banned_until IS NULL OR u.banned_until <= now()) AS not_banned,
  u.is_anonymous,
  u.is_sso_user,
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id) AS has_profile,
  EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.user_id = u.id) AS already_platform_admin
FROM auth.users u
WHERE lower(btrim(u.email)) = lower(btrim('qa-platform-admin@kora-staging.example.com'));
```

---

## Bloque B — Bootstrap inicial idempotente del primer `platform_admin` (escritura controlada)

**Prerrequisito obligatorio antes de ejecutar:** confirmar externamente que la sesión SQL corresponde a `https://cnezjenbqwmljvnndjhx.supabase.co` (`kora-pos-staging`) y que el Bloque A devolvió exactamente 1 usuario confirmado con `has_profile = true`.

```sql
-- ============================================================================
-- KORA POS — BOOTSTRAP CONTROLADO DEL PRIMER platform_admin (SOLO STAGING)
-- Proyecto autorizado : kora-pos-staging (cnezjenbqwmljvnndjhx)
-- Modo                : Transaccional, fail-closed e idempotente
-- Sin DDL, sin cambios en migraciones, sin cambios en RLS ni permisos
-- ============================================================================
BEGIN;

DO $$
DECLARE
  -- Parámetros del bootstrap (verificar antes de autorizar)
  v_expected_project_ref constant text := 'cnezjenbqwmljvnndjhx';
  v_target_email         constant text := lower(btrim('qa-platform-admin@kora-staging.example.com'));

  v_migration_count      integer;
  v_has_00009            boolean;
  v_eligible_count       integer;
  v_user_id              uuid;
  v_existing_admins      integer;
  v_existing_tenants     integer;
  v_inserted_user_id     uuid;
BEGIN
  -- 1. Guardia de contexto privilegiado y base de datos
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Bootstrap abortado: debe ejecutarse como rol postgres (actual: %).', current_user;
  END IF;

  IF current_database() <> 'postgres' THEN
    RAISE EXCEPTION 'Bootstrap abortado: base de datos inesperada (%).', current_database();
  END IF;

  -- 2. Guardia de huella de esquema staging (00001–00009)
  SELECT
    count(*)::integer,
    bool_or(version = '00009')
  INTO v_migration_count, v_has_00009
  FROM supabase_migrations.schema_migrations;

  IF v_migration_count <> 9 OR COALESCE(v_has_00009, false) IS NOT TRUE THEN
    RAISE EXCEPTION
      'Bootstrap abortado: huella de migraciones no coincide con staging % (count=%, has_00009=%).',
      v_expected_project_ref, v_migration_count, v_has_00009;
  END IF;

  -- 3. Validar identidad única, confirmada y activa en auth.users + public.profiles
  SELECT count(*)::integer
  INTO v_eligible_count
  FROM auth.users u
  WHERE lower(btrim(u.email)) = v_target_email
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until <= now())
    AND u.is_anonymous = false
    AND u.is_sso_user = false;

  IF v_eligible_count <> 1 THEN
    RAISE EXCEPTION
      'Bootstrap abortado: el correo % no identifica exactamente una cuenta activa en auth.users (encontradas: %).',
      v_target_email, v_eligible_count;
  END IF;

  SELECT u.id
  INTO v_user_id
  FROM auth.users u
  WHERE lower(btrim(u.email)) = v_target_email
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until <= now())
    AND u.is_anonymous = false
    AND u.is_sso_user = false
    AND u.email_confirmed_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Bootstrap abortado: la cuenta % no tiene email_confirmed_at confirmado (crear vía Dashboard con Auto Confirm User).',
      v_target_email;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_user_id
  ) THEN
    RAISE EXCEPTION
      'Bootstrap abortado: el usuario % no tiene fila en public.profiles (verificar trigger handle_new_user).',
      v_user_id;
  END IF;

  -- 4. Serializar concurrencia sobre public.platform_admins
  LOCK TABLE public.platform_admins IN SHARE ROW EXCLUSIVE MODE;

  -- 5. Idempotencia estricta: si este mismo usuario ya es platform_admin, salir sin escribir ni duplicar auditoría
  IF EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.user_id = v_user_id
  ) THEN
    RAISE NOTICE 'Idempotencia: el usuario % (%) ya es platform_admin. No se realizaron cambios.', v_user_id, v_target_email;
    RETURN;
  END IF;

  -- 6. Guardias anti-producción y anti-segundo-admin en el alta inicial
  SELECT count(*)::integer
  INTO v_existing_admins
  FROM public.platform_admins;

  IF v_existing_admins > 0 THEN
    RAISE EXCEPTION
      'Bootstrap abortado: ya existen % registro(s) en public.platform_admins. Este script es exclusivo para el bootstrap inicial.',
      v_existing_admins;
  END IF;

  SELECT count(*)::integer
  INTO v_existing_tenants
  FROM public.tenants;

  IF v_existing_tenants > 0 THEN
    RAISE EXCEPTION
      'Bootstrap abortado: existen % registro(s) en public.tenants. Posible base de datos no vacía o producción.',
      v_existing_tenants;
  END IF;

  -- 7. Inserción controlada en public.platform_admins
  INSERT INTO public.platform_admins (user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING
  RETURNING user_id INTO v_inserted_user_id;

  -- 8. Registro de auditoría únicamente si hubo inserción real
  IF v_inserted_user_id IS NOT NULL THEN
    INSERT INTO public.platform_audit_logs (
      admin_user_id,
      tenant_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    VALUES (
      NULL,
      NULL,
      'platform_admin.bootstrapped',
      'platform_admin',
      v_inserted_user_id,
      jsonb_build_object(
        'bootstrapped_user_id', v_inserted_user_id,
        'bootstrapped_email', v_target_email,
        'executed_by_role', current_user,
        'expected_project_ref', v_expected_project_ref,
        'bootstrap_mode', 'out_of_band_initial'
      )
    );

    RAISE NOTICE 'Bootstrap completado: usuario % (%) promovido a platform_admin y auditado.', v_inserted_user_id, v_target_email;
  END IF;
END
$$;

COMMIT;
```

---

## Bloque C — Verificación post-bootstrap (solo lectura)

```sql
-- VERIFICACIÓN POST-BOOTSTRAP DE SOLO LECTURA
SELECT
  pa.user_id,
  pa.created_at,
  u.email,
  u.email_confirmed_at IS NOT NULL AS email_confirmed,
  p.full_name
FROM public.platform_admins pa
JOIN auth.users u ON u.id = pa.user_id
JOIN public.profiles p ON p.id = pa.user_id;

SELECT
  id,
  admin_user_id,
  tenant_id,
  action,
  entity_type,
  entity_id,
  metadata,
  created_at
FROM public.platform_audit_logs
WHERE action = 'platform_admin.bootstrapped'
ORDER BY created_at DESC;
```
