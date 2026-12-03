-- =============================================================================
-- Migration 00015: Self-service user profile update RPC (GAP-04 / Perfil)
-- =============================================================================
-- Because `00003` and `00004` restrict `public.profiles` to read-only SELECT
-- for `authenticated` (zero direct table writes), this migration adds a narrow
-- SECURITY DEFINER RPC `public.update_my_profile(p_full_name)` allowing an
-- authenticated user to update ONLY their own `full_name` (never email or role).
-- Backfill: None required.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.update_my_profile(p_full_name text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_full_name text := btrim(COALESCE(p_full_name, ''));
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF char_length(v_full_name) < 2 OR char_length(v_full_name) > 120 THEN
    RAISE EXCEPTION 'El nombre completo debe tener entre 2 y 120 caracteres';
  END IF;

  UPDATE public.profiles
  SET
    full_name = v_full_name,
    updated_at = now()
  WHERE id = v_actor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil no encontrado';
  END IF;

  RETURN v_full_name;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_my_profile(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_my_profile(text)
  TO authenticated;
