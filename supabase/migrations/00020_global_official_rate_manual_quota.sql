-- Kora POS — Limite global para solicitudes manuales de sincronizacion oficial.
-- Conserva como maximo los tres intentos vigentes de la ventana movil.

CREATE TABLE public.official_rate_manual_sync_attempts (
  attempted_at timestamptz NOT NULL
);

CREATE INDEX official_rate_manual_sync_attempts_attempted_at_idx
  ON public.official_rate_manual_sync_attempts (attempted_at);

ALTER TABLE public.official_rate_manual_sync_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.official_rate_manual_sync_attempts FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reserve_official_rate_sync_attempt(
  p_reserve boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_attempted_at timestamptz;
  v_attempts_used integer := 0;
  v_attempts_remaining integer := 3;
  v_next_available_at timestamptz := NULL;
  v_reserved boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para consultar la cuota de sincronización'
      USING ERRCODE = '28000';
  END IF;

  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Solo un administrador de plataforma puede gestionar la sincronización oficial'
      USING ERRCODE = '42501';
  END IF;

  -- Clave única del limitador global. El lock se conserva hasta terminar la transacción.
  PERFORM pg_advisory_xact_lock(731940221845::bigint);
  v_attempted_at := clock_timestamp();

  DELETE FROM public.official_rate_manual_sync_attempts
  WHERE attempted_at <= v_attempted_at - interval '60 minutes';

  SELECT count(*)::integer, min(attempted_at)
    INTO v_attempts_used, v_next_available_at
  FROM public.official_rate_manual_sync_attempts;

  IF p_reserve AND v_attempts_used < 3 THEN
    INSERT INTO public.official_rate_manual_sync_attempts (attempted_at)
    VALUES (v_attempted_at);
    v_attempts_used := v_attempts_used + 1;
    v_reserved := true;
  END IF;

  v_attempts_remaining := greatest(0, 3 - v_attempts_used);
  IF v_attempts_used >= 3 THEN
    v_next_available_at := v_next_available_at + interval '60 minutes';
  ELSE
    v_next_available_at := NULL;
  END IF;

  RETURN jsonb_build_object(
    'authorized', true,
    'reserved', v_reserved,
    'attempts_used', v_attempts_used,
    'attempts_remaining', v_attempts_remaining,
    'available_at', v_next_available_at
  );
END;
$function$;

-- PostgreSQL no tiene un GRANT por predicado de usuario: EXECUTE se concede al rol
-- authenticated y la propia funcion rechaza, en PostgreSQL, a todo no-admin.
REVOKE ALL ON FUNCTION public.reserve_official_rate_sync_attempt(boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_official_rate_sync_attempt(boolean)
  TO authenticated;
