-- =============================================================================
-- Kora POS — Migración 00009: Política RLS de lectura en `tenants` para platform_admin
-- =============================================================================
-- Referencia:
--   docs/audits/backend-db-closure-review.md (§3.2, §13, §14)
--   docs/audits/staging-preparation-review.md (Fase B)
--
-- Propósito:
--   Permitir que los administradores globales (`public.is_platform_admin()`)
--   consulten los negocios en `public.tenants` sin necesitar una membresía en
--   `public.tenant_memberships`, habilitando el funcionamiento completo de
--   `getPlatformTenants()` (`/platform`, `/platform/tenants`,
--   `/platform/subscriptions` y `GET /api/platform/tenants`).
--
-- Garantías de seguridad:
--   1. Alcance exclusivamente `FOR SELECT TO authenticated` (no concede INSERT,
--      UPDATE ni DELETE; `00003` mantiene únicamente `GRANT SELECT TO authenticated`).
--   2. No amplía el acceso de usuarios normales (`public.is_platform_admin()`
--      devuelve `false` para cualquier usuario fuera de `public.platform_admins`).
--   3. Conserva RLS habilitado y la política existente `tenants_select_member`
--      sin modificar `00004_normalize_rls_policies_to_authenticated.sql`.
--   4. Sin recursión RLS: `public.is_platform_admin()` es `STABLE SECURITY DEFINER`
--      con `SET search_path TO 'pg_catalog', 'public'` y consulta exclusivamente
--      `public.platform_admins` (deny-all para roles cliente).
--   5. Total resultante de políticas RLS en `public`: 22 políticas (21 de 00004
--      + 1 aquí), 100 % dirigidas a `TO authenticated`.
-- =============================================================================

DROP POLICY IF EXISTS tenants_select_platform_admin ON public.tenants;

CREATE POLICY tenants_select_platform_admin
  ON public.tenants
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());
