-- =============================================================================
-- Kora POS — Migración 00002: Endurecimiento de privilegios por defecto
-- =============================================================================
-- Referencia:
--   docs/audits/security-remediation-plan.md (§2.1)
--   docs/audits/final-migration-readiness-review.md (Auditoría 2)
--
-- Propósito:
--   Establecer una postura secure-by-default para todo objeto futuro creado por
--   el rol de migraciones (`postgres`) en PostgreSQL 17.12 / Supabase:
--     1. Suprimir el default GLOBAL incorporado de PostgreSQL que concede
--        EXECUTE a PUBLIC sobre toda función/procedimiento nuevo (`acldefault`).
--        Las reglas `IN SCHEMA public` son estrictamente aditivas sobre los
--        defaults globales, por lo que revocar solo en `public` NO elimina
--        `PUBLIC=X` en funciones futuras.
--     2. Incluir revocaciones globales defensivas sobre TABLES y SEQUENCES.
--     3. Limpiar las entradas heredadas de `pg_default_acl` en `IN SCHEMA public`
--        para TABLES (cubre tablas y vistas), SEQUENCES y FUNCTIONS.
--
-- Alcance y límites explícitos:
--   - NO altera privilegios de objetos ya existentes (saneados en 00003–00005).
--   - NO modifica los defaults de `supabase_admin` (restricción de plataforma
--     en Supabase gestionado: `postgres` no es superusuario).
--   - Conserva intactos los privilegios de propietario para `postgres`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Defaults GLOBALES para el rol `postgres` (sin cláusula IN SCHEMA)
-- -----------------------------------------------------------------------------
-- Obligatoria para eliminar el permiso incorporado `PUBLIC=X` en funciones/rutinas:
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- Defensivas para garantizar ausencia de concesiones globales heredadas:
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Defaults específicos del esquema `public` para el rol `postgres`
-- -----------------------------------------------------------------------------
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

-- =============================================================================
-- Prueba transaccional de validación para ejecutar en staging como `postgres`
-- (NO se ejecuta dentro de esta migración; ejecutar manualmente post-apply):
-- =============================================================================
-- BEGIN;
--   -- Crear objetos normales en `public` (NO usar TEMP TABLE, que vive en pg_temp)
--   CREATE TABLE public._verify_default_priv_tbl (id integer);
--   CREATE VIEW public._verify_default_priv_vw WITH (security_invoker = true) AS
--     SELECT id FROM public._verify_default_priv_tbl;
--   CREATE SEQUENCE public._verify_default_priv_seq;
--   CREATE FUNCTION public._verify_default_priv_fn() RETURNS integer
--     LANGUAGE sql SET search_path TO 'pg_catalog' AS $$ SELECT 1; $$;
--
--   -- Verificar que PUBLIC, anon, authenticated y service_role tienen false en todo:
--   SELECT r.rol,
--          has_table_privilege(r.rol, 'public._verify_default_priv_tbl', 'SELECT') AS tbl_sel,
--          has_table_privilege(r.rol, 'public._verify_default_priv_tbl', 'TRUNCATE') AS tbl_trunc,
--          has_table_privilege(r.rol, 'public._verify_default_priv_vw', 'SELECT') AS vw_sel,
--          has_sequence_privilege(r.rol, 'public._verify_default_priv_seq', 'USAGE') AS seq_usage,
--          has_function_privilege(r.rol, 'public._verify_default_priv_fn()', 'EXECUTE') AS fn_exec
--   FROM (VALUES ('PUBLIC'), ('anon'), ('authenticated'), ('service_role')) AS r(rol);
-- ROLLBACK;
-- =============================================================================
