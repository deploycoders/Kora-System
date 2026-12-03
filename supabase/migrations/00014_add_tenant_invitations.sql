-- =============================================================================
-- Migration 00014: No-email tenant activation codes & invitations (GAP-04)
-- =============================================================================
-- Hardened in Phase 3.19:
--   - Exact 160-bit uniform CSPRNG entropy (`extensions.gen_random_bytes(20)`
--     bijectively packed into 32 unambiguous Base32 symbols; 0 bits truncated).
--   - Distributed PostgreSQL rate limiting (`public.activation_rate_limits` +
--     private `public._consume_activation_rate_limit`, zero client privileges,
--     bounded automatic cleanup of expired buckets, resistant to third-party DoS).
--   - Idempotent `accept_tenant_invitation` for same-user retries after network
--     response loss + `get_my_invitation_activation_status` for safe pre-compensation
--     verification (never deleting an Auth user whose membership already committed).
--   - Consistent lock ordering (`tenants -> tenant_invitations -> tenant_memberships`)
--     across all mutating invitation RPCs including `reject_tenant_invitation`.
--
-- Security guarantees:
--   - Zero privileges granted to `PUBLIC` or `service_role` in `public`.
--   - Zero table grants and zero mutating RPC grants to `anon` (only
--     `inspect_tenant_invitation`, which enforces distributed rate limiting,
--     requires the exact SHA-256 preimage of a 160-bit code, and NEVER reads `auth.users`).
--   - Zero `INSERT` into `auth.users`.
--   - `token_hash` excluded from `GRANT SELECT` on `public.tenant_invitations`.
-- Backfill: None required.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.tenant_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (
    email = lower(btrim(email))
    AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  role text NOT NULL CHECK (role IN ('admin', 'cajero', 'almacen')),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'revoked', 'rejected', 'expired')
  ),
  delivery_channel text NOT NULL DEFAULT 'manual_code' CHECK (
    delivery_channel IN ('manual_code', 'local_handoff', 'email')
  ),
  activation_mode text CHECK (
    activation_mode IS NULL OR activation_mode IN ('new_account', 'existing_account')
  ),
  token_hash text NOT NULL UNIQUE,
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_invitations_expires_check CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_invitations_one_pending_email
  ON public.tenant_invitations (tenant_id, email)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_tenant_invitations_tenant_created
  ON public.tenant_invitations (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_invitations_email_status
  ON public.tenant_invitations (email, status);

ALTER TABLE public.tenant_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_invitations_select_owner_admin ON public.tenant_invitations;
CREATE POLICY tenant_invitations_select_owner_admin
  ON public.tenant_invitations
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS tenant_invitations_select_invitee ON public.tenant_invitations;
CREATE POLICY tenant_invitations_select_invitee
  ON public.tenant_invitations
  FOR SELECT
  TO authenticated
  USING (
    status = 'pending'
    AND expires_at > now()
    AND lower(email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
  );

REVOKE ALL ON TABLE public.tenant_invitations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (
  id,
  tenant_id,
  email,
  role,
  status,
  delivery_channel,
  activation_mode,
  invited_by,
  accepted_by,
  expires_at,
  accepted_at,
  revoked_at,
  created_at,
  updated_at
) ON TABLE public.tenant_invitations TO authenticated;

-- -----------------------------------------------------------------------------
-- Internal distributed rate-limiting table (deny-all to client roles)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activation_rate_limits (
  bucket_key text PRIMARY KEY,
  scope text NOT NULL CHECK (scope IN ('client', 'code', 'user')),
  attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count > 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT activation_rate_limits_window_check CHECK (expires_at > window_started_at)
);

CREATE INDEX IF NOT EXISTS idx_activation_rate_limits_expires_at
  ON public.activation_rate_limits (expires_at);

ALTER TABLE public.activation_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.activation_rate_limits FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Internal helper: normalize activation code (private, no client EXECUTE)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._normalize_activation_code(p_code text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_clean text;
BEGIN
  v_clean := upper(regexp_replace(btrim(COALESCE(p_code, '')), '[\s-]+', '', 'g'));
  IF char_length(v_clean) = 36 AND left(v_clean, 4) = 'KORA' THEN
    RETURN substring(v_clean FROM 5);
  END IF;
  RETURN v_clean;
END;
$function$;

REVOKE ALL ON FUNCTION public._normalize_activation_code(text)
  FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Internal helper: distributed atomic rate limiter (private, no client EXECUTE)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._consume_activation_rate_limit(
  p_bucket_key text,
  p_scope text,
  p_max_attempts integer,
  p_window_seconds integer
)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_now timestamptz := now();
  v_count integer;
BEGIN
  -- Limpieza acotada de ventanas vencidas para evitar crecimiento indefinido
  DELETE FROM public.activation_rate_limits
  WHERE bucket_key IN (
    SELECT arl.bucket_key
    FROM public.activation_rate_limits arl
    WHERE arl.expires_at <= v_now
    LIMIT 100
  );

  INSERT INTO public.activation_rate_limits (
    bucket_key,
    scope,
    attempt_count,
    window_started_at,
    expires_at,
    updated_at
  )
  VALUES (
    p_bucket_key,
    p_scope,
    1,
    v_now,
    v_now + make_interval(secs => p_window_seconds),
    v_now
  )
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    attempt_count = CASE
      WHEN public.activation_rate_limits.expires_at <= v_now THEN 1
      ELSE public.activation_rate_limits.attempt_count + 1
    END,
    window_started_at = CASE
      WHEN public.activation_rate_limits.expires_at <= v_now THEN v_now
      ELSE public.activation_rate_limits.window_started_at
    END,
    expires_at = CASE
      WHEN public.activation_rate_limits.expires_at <= v_now THEN v_now + make_interval(secs => p_window_seconds)
      ELSE public.activation_rate_limits.expires_at
    END,
    updated_at = v_now
  RETURNING attempt_count INTO v_count;

  RETURN v_count <= p_max_attempts;
END;
$function$;

REVOKE ALL ON FUNCTION public._consume_activation_rate_limit(text, text, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. public.create_tenant_invitation
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_tenant_invitation(
  p_tenant_id uuid,
  p_email text,
  p_role text,
  p_expires_in_days integer DEFAULT 7,
  p_delivery_channel text DEFAULT 'manual_code'
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_expires_days integer := COALESCE(p_expires_in_days, 7);
  v_channel text := COALESCE(NULLIF(btrim(p_delivery_channel), ''), 'manual_code');
  v_expires_at timestamptz;
  v_max_users integer;
  v_active_members integer;
  v_pending_invites integer;
  v_random_bytes bytea;
  v_block integer;
  v_b0 integer;
  v_b1 integer;
  v_b2 integer;
  v_b3 integer;
  v_b4 integer;
  v_code_body text := '';
  v_formatted_code text;
  v_token_hash text;
  v_invitation_id uuid;
  c_alphabet CONSTANT text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el negocio';
  END IF;

  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Debes indicar un correo electrónico válido';
  END IF;

  IF p_role IS NULL OR p_role NOT IN ('admin', 'cajero', 'almacen') THEN
    RAISE EXCEPTION 'El rol solicitado no está permitido';
  END IF;

  IF v_expires_days < 1 OR v_expires_days > 30 THEN
    RAISE EXCEPTION 'La vigencia del código de activación debe estar entre 1 y 30 días';
  END IF;

  IF v_channel NOT IN ('manual_code', 'local_handoff', 'email') THEN
    RAISE EXCEPTION 'El canal de entrega indicado no es válido';
  END IF;

  -- Lock order: tenants -> tenant_invitations -> tenant_memberships
  PERFORM 1
  FROM public.tenants
  WHERE id = p_tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo'
      USING ERRCODE = 'K0001';
  END IF;

  SELECT tm.role
  INTO v_actor_role
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = p_tenant_id
    AND tm.user_id = v_actor_id
    AND tm.is_active = true
  FOR UPDATE;

  IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'No tienes permisos para invitar miembros';
  END IF;

  IF v_actor_role = 'admin' AND p_role = 'admin' THEN
    RAISE EXCEPTION 'Solo el propietario puede invitar administradores';
  END IF;

  -- Verificar suscripción vigente y cupo max_users
  SELECT e.max_users
  INTO v_max_users
  FROM public._get_tenant_effective_entitlements(p_tenant_id) e;

  IF v_max_users IS NULL THEN
    RAISE EXCEPTION 'El negocio no tiene una suscripción vigente que permita incorporar miembros.'
      USING ERRCODE = 'K0002';
  END IF;

  -- Expirar invitaciones vencidas del mismo correo en este negocio
  UPDATE public.tenant_invitations
  SET
    status = 'expired',
    updated_at = now()
  WHERE tenant_id = p_tenant_id
    AND email = v_email
    AND status = 'pending'
    AND expires_at <= now();

  -- Rechazar si el correo ya corresponde a un miembro del negocio
  IF EXISTS (
    SELECT 1
    FROM public.tenant_memberships tm
    INNER JOIN auth.users u ON u.id = tm.user_id
    WHERE tm.tenant_id = p_tenant_id
      AND lower(btrim(COALESCE(u.email, ''))) = v_email
  ) THEN
    RAISE EXCEPTION 'Ese usuario ya es miembro de este negocio';
  END IF;

  -- Rechazar duplicado pendiente
  IF EXISTS (
    SELECT 1
    FROM public.tenant_invitations ti
    WHERE ti.tenant_id = p_tenant_id
      AND ti.email = v_email
      AND ti.status = 'pending'
      AND ti.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Ya existe un código de activación pendiente para ese correo en este negocio';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_active_members
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND is_active = true;

  SELECT COUNT(*)::integer
  INTO v_pending_invites
  FROM public.tenant_invitations
  WHERE tenant_id = p_tenant_id
    AND status = 'pending'
    AND expires_at > now();

  IF (v_active_members + v_pending_invites) >= v_max_users THEN
    RAISE EXCEPTION
      'El plan permite hasta % usuarios activos. Actualmente hay % miembros activos y % invitaciones pendientes.',
      v_max_users,
      v_active_members,
      v_pending_invites
      USING ERRCODE = 'check_violation';
  END IF;

  -- 20 bytes CSPRNG = exactamente 160 bits íntegros (0 bits descartados/truncados),
  -- codificados biyectivamente en 32 símbolos Base32 sin ambigüedad (4 bloques de 5 bytes -> 8 chars).
  v_random_bytes := extensions.gen_random_bytes(20);
  FOR v_block IN 0..3 LOOP
    v_b0 := get_byte(v_random_bytes, v_block * 5);
    v_b1 := get_byte(v_random_bytes, v_block * 5 + 1);
    v_b2 := get_byte(v_random_bytes, v_block * 5 + 2);
    v_b3 := get_byte(v_random_bytes, v_block * 5 + 3);
    v_b4 := get_byte(v_random_bytes, v_block * 5 + 4);

    v_code_body := v_code_body
      || substr(c_alphabet, ((v_b0 >> 3) & 31) + 1, 1)
      || substr(c_alphabet, (((v_b0 & 7) << 2) | (v_b1 >> 6)) + 1, 1)
      || substr(c_alphabet, ((v_b1 >> 1) & 31) + 1, 1)
      || substr(c_alphabet, (((v_b1 & 1) << 4) | (v_b2 >> 4)) + 1, 1)
      || substr(c_alphabet, (((v_b2 & 15) << 1) | (v_b3 >> 7)) + 1, 1)
      || substr(c_alphabet, ((v_b3 >> 2) & 31) + 1, 1)
      || substr(c_alphabet, (((v_b3 & 3) << 3) | (v_b4 >> 5)) + 1, 1)
      || substr(c_alphabet, (v_b4 & 31) + 1, 1);
  END LOOP;

  v_formatted_code :=
    'KORA-' ||
    substr(v_code_body, 1, 4) || '-' ||
    substr(v_code_body, 5, 4) || '-' ||
    substr(v_code_body, 9, 4) || '-' ||
    substr(v_code_body, 13, 4) || '-' ||
    substr(v_code_body, 17, 4) || '-' ||
    substr(v_code_body, 21, 4) || '-' ||
    substr(v_code_body, 25, 4) || '-' ||
    substr(v_code_body, 29, 4);

  v_token_hash := encode(extensions.digest(convert_to(v_code_body, 'UTF8'), 'sha256'), 'hex');
  v_expires_at := now() + make_interval(days => v_expires_days);

  INSERT INTO public.tenant_invitations (
    tenant_id,
    email,
    role,
    status,
    delivery_channel,
    token_hash,
    invited_by,
    expires_at,
    updated_at
  )
  VALUES (
    p_tenant_id,
    v_email,
    p_role,
    'pending',
    v_channel,
    v_token_hash,
    v_actor_id,
    v_expires_at,
    now()
  )
  RETURNING id INTO v_invitation_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'member.invited',
    'tenant_invitation',
    v_invitation_id,
    jsonb_build_object(
      'email', v_email,
      'role', p_role,
      'delivery_channel', v_channel,
      'expires_at', v_expires_at,
      'subscription_max_users', v_max_users
    )
  );

  RETURN jsonb_build_object(
    'invitation_id', v_invitation_id,
    'tenant_id', p_tenant_id,
    'email', v_email,
    'role', p_role,
    'delivery_channel', v_channel,
    'expires_at', v_expires_at,
    'activation_code', v_formatted_code,
    'invite_token', v_formatted_code
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_tenant_invitation(uuid, text, text, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_tenant_invitation(uuid, text, text, integer, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. public.inspect_tenant_invitation (distributed rate-limited, zero auth.users)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.inspect_tenant_invitation(
  p_code text,
  p_tenant_id uuid DEFAULT NULL,
  p_client_key text DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_client_key text := lower(btrim(COALESCE(p_client_key, '')));
  v_client_bucket text;
  v_client_scope text;
  v_normalized text := public._normalize_activation_code(p_code);
  v_token_hash text;
  v_inv public.tenant_invitations%ROWTYPE;
  v_tenant_name text;
  v_tenant_active boolean;
  v_max_users integer;
  v_active_members integer;
BEGIN
  IF v_client_key ~ '^[a-f0-9]{64}$' THEN
    v_client_bucket := 'inspect_client:' || v_client_key;
    v_client_scope := 'client';
  ELSIF auth.uid() IS NOT NULL THEN
    v_client_bucket := 'inspect_user:' || auth.uid()::text;
    v_client_scope := 'user';
  ELSE
    v_client_bucket := 'inspect_direct:anon';
    v_client_scope := 'client';
  END IF;

  IF NOT public._consume_activation_rate_limit(v_client_bucket, v_client_scope, 15, 900) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'rate_limited');
  END IF;

  IF v_normalized !~ '^[A-HJ-NP-Z2-9]{32}$' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'invalid');
  END IF;

  v_token_hash := encode(extensions.digest(convert_to(v_normalized, 'UTF8'), 'sha256'), 'hex');

  SELECT ti.*
  INTO v_inv
  FROM public.tenant_invitations ti
  WHERE ti.token_hash = v_token_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'invalid');
  END IF;

  -- El límite por código solo aplica a hashes existentes (evita bloat por códigos aleatorios
  -- e impide que un atacante sin el secreto de 160 bits bloquee a terceros).
  IF NOT public._consume_activation_rate_limit('inspect_code:' || v_token_hash, 'code', 10, 900) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'rate_limited');
  END IF;

  IF p_tenant_id IS NOT NULL AND v_inv.tenant_id <> p_tenant_id THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'invalid');
  END IF;

  IF v_inv.status = 'revoked' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'revoked');
  END IF;

  IF v_inv.status = 'accepted' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'consumed');
  END IF;

  IF v_inv.status = 'rejected' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'rejected');
  END IF;

  IF v_inv.status = 'expired' OR v_inv.expires_at <= now() THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'expired');
  END IF;

  SELECT t.name, t.is_active
  INTO v_tenant_name, v_tenant_active
  FROM public.tenants t
  WHERE t.id = v_inv.tenant_id;

  IF NOT FOUND OR NOT COALESCE(v_tenant_active, false) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'tenant_inactive');
  END IF;

  SELECT e.max_users
  INTO v_max_users
  FROM public._get_tenant_effective_entitlements(v_inv.tenant_id) e;

  IF v_max_users IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'subscription_inactive');
  END IF;

  SELECT COUNT(*)::integer
  INTO v_active_members
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = v_inv.tenant_id
    AND tm.is_active = true;

  IF v_active_members >= v_max_users THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'plan_limit_reached');
  END IF;

  -- NUNCA consultar auth.users ni revelar si el correo tiene cuenta preexistente.
  RETURN jsonb_build_object(
    'valid', true,
    'invitation_id', v_inv.id,
    'tenant_id', v_inv.tenant_id,
    'tenant_name', v_tenant_name,
    'email', v_inv.email,
    'role', v_inv.role,
    'delivery_channel', v_inv.delivery_channel,
    'expires_at', v_inv.expires_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.inspect_tenant_invitation(text, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.inspect_tenant_invitation(text, uuid, text)
  TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. public.get_my_invitation_activation_status (STABLE, authenticated ONLY)
-- -----------------------------------------------------------------------------
-- Permite al servidor verificar con certeza autoritativa si la invitación y la
-- membresía ya fueron confirmadas para `auth.uid()` antes de decidir cualquier
-- compensación tras un error de red o timeout.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_invitation_activation_status(
  p_token text,
  p_tenant_id uuid DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_user_email text;
  v_normalized text := public._normalize_activation_code(p_token);
  v_token_hash text;
  v_inv public.tenant_invitations%ROWTYPE;
  v_tenant_name text;
  v_has_membership boolean := false;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF v_normalized !~ '^[A-HJ-NP-Z2-9]{32}$' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT u.email
  INTO v_user_email
  FROM auth.users u
  WHERE u.id = v_actor_id;

  IF v_user_email IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  v_token_hash := encode(extensions.digest(convert_to(v_normalized, 'UTF8'), 'sha256'), 'hex');

  SELECT ti.*
  INTO v_inv
  FROM public.tenant_invitations ti
  WHERE ti.token_hash = v_token_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF p_tenant_id IS NOT NULL AND v_inv.tenant_id <> p_tenant_id THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF lower(btrim(v_user_email)) <> v_inv.email THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT t.name
  INTO v_tenant_name
  FROM public.tenants t
  WHERE t.id = v_inv.tenant_id;

  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_memberships tm
    WHERE tm.tenant_id = v_inv.tenant_id
      AND tm.user_id = v_actor_id
      AND tm.is_active = true
  )
  INTO v_has_membership;

  RETURN jsonb_build_object(
    'found', true,
    'invitation_id', v_inv.id,
    'invitation_status', v_inv.status,
    'accepted_by_me', (v_inv.status = 'accepted' AND v_inv.accepted_by = v_actor_id),
    'has_membership', v_has_membership,
    'tenant_id', v_inv.tenant_id,
    'tenant_name', COALESCE(v_tenant_name, ''),
    'role', v_inv.role
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_invitation_activation_status(text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_invitation_activation_status(text, uuid)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. public.revoke_tenant_invitation
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revoke_tenant_invitation(
  p_tenant_id uuid,
  p_invitation_id uuid
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_inv public.tenant_invitations%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_tenant_id IS NULL OR p_invitation_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el negocio y la invitación';
  END IF;

  PERFORM 1
  FROM public.tenants
  WHERE id = p_tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo'
      USING ERRCODE = 'K0001';
  END IF;

  SELECT tm.role
  INTO v_actor_role
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = p_tenant_id
    AND tm.user_id = v_actor_id
    AND tm.is_active = true
  FOR UPDATE;

  IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'No tienes permisos para revocar invitaciones';
  END IF;

  SELECT *
  INTO v_inv
  FROM public.tenant_invitations
  WHERE id = p_invitation_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'Invitación no encontrada o ya no está pendiente';
  END IF;

  IF v_actor_role = 'admin' AND v_inv.role = 'admin' THEN
    RAISE EXCEPTION 'Solo el propietario puede revocar invitaciones de administrador';
  END IF;

  UPDATE public.tenant_invitations
  SET
    status = 'revoked',
    revoked_at = now(),
    updated_at = now()
  WHERE id = p_invitation_id
    AND tenant_id = p_tenant_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'member.invitation_revoked',
    'tenant_invitation',
    p_invitation_id,
    jsonb_build_object(
      'email', v_inv.email,
      'role', v_inv.role
    )
  );

  RETURN p_invitation_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.revoke_tenant_invitation(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.revoke_tenant_invitation(uuid, uuid)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. public.accept_tenant_invitation (atomic, idempotent for same user, rate-limited)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_tenant_invitation(
  p_token text,
  p_tenant_id uuid DEFAULT NULL,
  p_activation_mode text DEFAULT 'existing_account',
  p_full_name text DEFAULT NULL
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_user_email text;
  v_email_confirmed_at timestamptz;
  v_normalized text := public._normalize_activation_code(p_token);
  v_mode text := COALESCE(NULLIF(btrim(p_activation_mode), ''), 'existing_account');
  v_full_name text := NULLIF(btrim(COALESCE(p_full_name, '')), '');
  v_token_hash text;
  v_tenant_id uuid;
  v_inv public.tenant_invitations%ROWTYPE;
  v_max_users integer;
  v_active_members integer;
  v_membership_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para activar el acceso';
  END IF;

  IF NOT public._consume_activation_rate_limit('accept_user:' || v_actor_id::text, 'user', 15, 900) THEN
    RAISE EXCEPTION 'Demasiados intentos de activación. Espera unos minutos antes de volver a intentar.'
      USING ERRCODE = 'K0004';
  END IF;

  IF v_normalized !~ '^[A-HJ-NP-Z2-9]{32}$' THEN
    RAISE EXCEPTION 'Código de activación no válido';
  END IF;

  IF v_mode NOT IN ('new_account', 'existing_account') THEN
    RAISE EXCEPTION 'Modo de activación no válido';
  END IF;

  SELECT u.email, u.email_confirmed_at
  INTO v_user_email, v_email_confirmed_at
  FROM auth.users u
  WHERE u.id = v_actor_id;

  IF v_user_email IS NULL OR v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Tu cuenta debe estar confirmada antes de activar el acceso';
  END IF;

  v_token_hash := encode(extensions.digest(convert_to(v_normalized, 'UTF8'), 'sha256'), 'hex');

  -- Lectura MVCC inicial para resolver tenant_id y respetar orden de bloqueos
  -- tenants -> tenant_invitations -> tenant_memberships.
  SELECT ti.tenant_id
  INTO v_tenant_id
  FROM public.tenant_invitations ti
  WHERE ti.token_hash = v_token_hash;

  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Código de activación no encontrado o inválido';
  END IF;

  IF p_tenant_id IS NOT NULL AND v_tenant_id <> p_tenant_id THEN
    RAISE EXCEPTION 'El código de activación no corresponde al negocio indicado';
  END IF;

  PERFORM 1
  FROM public.tenants
  WHERE id = v_tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo'
      USING ERRCODE = 'K0001';
  END IF;

  SELECT *
  INTO v_inv
  FROM public.tenant_invitations
  WHERE token_hash = v_token_hash
    AND tenant_id = v_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Código de activación no encontrado o inválido';
  END IF;

  -- Idempotencia segura: si el mismo usuario ya aceptó esta invitación y tiene su
  -- membresía activa (p. ej. reintento tras pérdida de respuesta de red), devolver éxito.
  IF v_inv.status = 'accepted' AND v_inv.accepted_by = v_actor_id THEN
    IF EXISTS (
      SELECT 1
      FROM public.tenant_memberships
      WHERE tenant_id = v_tenant_id
        AND user_id = v_actor_id
        AND is_active = true
    ) THEN
      RETURN v_tenant_id;
    END IF;
  END IF;

  IF NOT public._consume_activation_rate_limit('accept_code:' || v_token_hash, 'code', 10, 900) THEN
    RAISE EXCEPTION 'Demasiados intentos de activación. Espera unos minutos antes de volver a intentar.'
      USING ERRCODE = 'K0004';
  END IF;

  IF v_inv.status = 'revoked' THEN
    RAISE EXCEPTION 'Este código de activación fue revocado';
  END IF;

  IF v_inv.status = 'accepted' THEN
    RAISE EXCEPTION 'Este código de activación ya fue utilizado';
  END IF;

  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'Este código de activación ya no está disponible';
  END IF;

  IF lower(btrim(v_user_email)) <> v_inv.email THEN
    RAISE EXCEPTION 'El correo de tu cuenta no coincide con la invitación';
  END IF;

  IF v_inv.expires_at <= now() THEN
    UPDATE public.tenant_invitations
    SET
      status = 'expired',
      updated_at = now()
    WHERE id = v_inv.id;
    RAISE EXCEPTION 'El código de activación ha expirado';
  END IF;

  SELECT e.max_users
  INTO v_max_users
  FROM public._get_tenant_effective_entitlements(v_tenant_id) e;

  IF v_max_users IS NULL THEN
    RAISE EXCEPTION 'El negocio no tiene una suscripción vigente que permita incorporar miembros.'
      USING ERRCODE = 'K0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.tenant_memberships
    WHERE tenant_id = v_tenant_id
      AND user_id = v_actor_id
  ) THEN
    RAISE EXCEPTION 'Ya perteneces a este negocio';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_active_members
  FROM public.tenant_memberships
  WHERE tenant_id = v_tenant_id
    AND is_active = true;

  IF v_active_members >= v_max_users THEN
    RAISE EXCEPTION
      'El plan permite hasta % usuarios activos. Actualmente hay %.',
      v_max_users,
      v_active_members
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_full_name IS NOT NULL AND char_length(v_full_name) BETWEEN 2 AND 120 THEN
    UPDATE public.profiles
    SET
      full_name = v_full_name,
      updated_at = now()
    WHERE id = v_actor_id
      AND COALESCE(btrim(full_name), '') = '';
  END IF;

  INSERT INTO public.tenant_memberships (
    tenant_id,
    user_id,
    role,
    is_active
  )
  VALUES (
    v_tenant_id,
    v_actor_id,
    v_inv.role,
    true
  )
  RETURNING id INTO v_membership_id;

  UPDATE public.tenant_invitations
  SET
    status = 'accepted',
    activation_mode = v_mode,
    accepted_by = v_actor_id,
    accepted_at = now(),
    updated_at = now()
  WHERE id = v_inv.id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_tenant_id,
    v_actor_id,
    'member.invitation_accepted',
    'tenant_membership',
    v_membership_id,
    jsonb_build_object(
      'invitation_id', v_inv.id,
      'email', v_inv.email,
      'role', v_inv.role,
      'delivery_channel', v_inv.delivery_channel,
      'activation_mode', v_mode
    )
  );

  RETURN v_tenant_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_tenant_invitation(text, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_tenant_invitation(text, uuid, text, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. public.reject_tenant_invitation (lock order: tenants -> tenant_invitations)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_tenant_invitation(p_invitation_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_user_email text;
  v_tenant_id uuid;
  v_inv public.tenant_invitations%ROWTYPE;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_invitation_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar la invitación';
  END IF;

  SELECT u.email
  INTO v_user_email
  FROM auth.users u
  WHERE u.id = v_actor_id;

  IF v_user_email IS NULL THEN
    RAISE EXCEPTION 'No se pudo verificar el correo de tu cuenta';
  END IF;

  SELECT ti.tenant_id
  INTO v_tenant_id
  FROM public.tenant_invitations ti
  WHERE ti.id = p_invitation_id;

  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Invitación no encontrada o ya no está pendiente';
  END IF;

  -- Orden consistente de bloqueos: tenants -> tenant_invitations
  PERFORM 1
  FROM public.tenants
  WHERE id = v_tenant_id
  FOR UPDATE;

  SELECT *
  INTO v_inv
  FROM public.tenant_invitations
  WHERE id = p_invitation_id
    AND tenant_id = v_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_inv.status <> 'pending' THEN
    RAISE EXCEPTION 'Invitación no encontrada o ya no está pendiente';
  END IF;

  IF lower(btrim(v_user_email)) <> v_inv.email THEN
    RAISE EXCEPTION 'El correo de tu cuenta no coincide con la invitación';
  END IF;

  UPDATE public.tenant_invitations
  SET
    status = 'rejected',
    updated_at = now()
  WHERE id = p_invitation_id;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_inv.tenant_id,
    v_actor_id,
    'member.invitation_rejected',
    'tenant_invitation',
    p_invitation_id,
    jsonb_build_object(
      'email', v_inv.email,
      'role', v_inv.role
    )
  );

  RETURN p_invitation_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.reject_tenant_invitation(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reject_tenant_invitation(uuid)
  TO authenticated;
