-- =============================================================================
-- Migration 00013: Platform admin tenant activation/deactivation RPC (GAP-07)
-- =============================================================================
-- Adds `public.platform_set_tenant_active(p_tenant_id, p_is_active, p_reason)`
-- restricted exclusively to `platform_admin` (42501 otherwise), updating only
-- `public.tenants.is_active` without touching any commercial data, and logging
-- `'tenant.activated'` / `'tenant.deactivated'` in `public.platform_audit_logs`.
--
-- Lock safety: acquires `FOR UPDATE` solely on `public.tenants`, introducing no
-- cycles with tenant operational RPCs (`delivery_notes -> products -> tenants`).
-- Backfill: None required.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.platform_set_tenant_active(
  p_tenant_id uuid,
  p_is_active boolean,
  p_reason text DEFAULT NULL::text
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_tenant public.tenants%ROWTYPE;
  v_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'No tienes permisos para administrar negocios.'
      USING ERRCODE = '42501';
  END IF;

  IF p_tenant_id IS NULL OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el negocio y su nuevo estado.';
  END IF;

  SELECT *
  INTO v_tenant
  FROM public.tenants
  WHERE id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe.';
  END IF;

  IF v_tenant.is_active = p_is_active THEN
    RETURN p_tenant_id;
  END IF;

  UPDATE public.tenants
  SET
    is_active = p_is_active,
    updated_at = now()
  WHERE id = p_tenant_id;

  INSERT INTO public.platform_audit_logs (
    admin_user_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_admin_id,
    CASE
      WHEN p_is_active THEN 'tenant.activated'
      ELSE 'tenant.deactivated'
    END,
    'tenant',
    p_tenant_id,
    jsonb_build_object(
      'previous_status', v_tenant.is_active,
      'new_status', p_is_active,
      'name', v_tenant.name,
      'reason', v_reason
    )
  );

  RETURN p_tenant_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.platform_set_tenant_active(uuid, boolean, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_set_tenant_active(uuid, boolean, text)
  TO authenticated;
