-- =============================================================================
-- Migration 00016: Platform tenant owner onboarding via GAP-04 activation codes
--                  + distributed PostgreSQL idempotency + direct membership check
-- =============================================================================
-- Why this local migration is strictly required:
--   1. `public.tenant_invitations.role` currently has CHECK (role IN ('admin', 'cajero', 'almacen')),
--      which prevents reusing GAP-04's 160-bit hashed activation codes for newly
--      provisioned tenant owners (`role = 'owner'`).
--   2. Distributed idempotency against concurrent duplicate tenant creation:
--      - Adds nullable `provisioning_idempotency_key` + partial UNIQUE index
--        `uq_tenants_provisioning_idempotency_key` on `public.tenants` (zero new tables).
--      - Replaces `public.platform_create_tenant` (dropping the 7-arg signature to avoid
--        overloads) adding optional `p_idempotency_key text DEFAULT NULL`, serialized per
--        operation key via `pg_advisory_xact_lock(hashtextextended(v_idempotency_key, 0))`
--        without ever locking the owner globally or blocking distinct businesses for the
--        same owner.
--      - Separates missing owner (`0`) from ambiguous owner (`> 1`), rejects already-expired
--        periods, and records `name`, `rif`, `owner_email`, `idempotency_key` in audit metadata.
--   3. Direct, complete `tenant_memberships` visibility for `platform_admin`:
--      - Adds RLS policy `memberships_select_platform_admin` (`FOR SELECT TO authenticated
--        USING (public.is_platform_admin())`) matching `00009_allow_platform_admin_select_tenants.sql`,
--        so the server verifies directly in `public.tenant_memberships` by `user_id` whether
--        an Auth identity has any membership before ever considering compensation.
--   4. `public.create_tenant_invitation`, `public.inspect_tenant_invitation`, and
--      `public.accept_tenant_invitation` support owner onboarding via GAP-04:
--      - ONLY `is_platform_admin()` may issue `role = 'owner'` activation codes, and ONLY
--        when `auth.users.raw_user_meta_data -> 'kora_owner_activation_pending' = 'true'::jsonb`.
--      - Supports `max_users = 1` plans (owner already holds their seat) and syncs
--        `profiles.full_name` even if recovered via `existing_account` after a network drop.
--
-- Security & privilege guarantees:
--   - ZERO new tables, ZERO new functions, ZERO overloaded signatures.
--   - ZERO additional grants to `anon`, `authenticated`, `PUBLIC`, or `service_role`.
--   - ZERO direct `INSERT INTO auth.users`.
--   - `inspect_tenant_invitation` continues to NEVER query `auth.users`.
-- Backfill: None required.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Distributed idempotency column + partial UNIQUE index on public.tenants
-- -----------------------------------------------------------------------------
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS provisioning_idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tenants_provisioning_idempotency_key
  ON public.tenants (provisioning_idempotency_key)
  WHERE provisioning_idempotency_key IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Direct SELECT RLS policy on public.tenant_memberships for platform_admin
--    (mirrors 00009_allow_platform_admin_select_tenants.sql; zero new grants)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS memberships_select_platform_admin ON public.tenant_memberships;

CREATE POLICY memberships_select_platform_admin
  ON public.tenant_memberships
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

-- -----------------------------------------------------------------------------
-- 3. Allow 'owner' role in public.tenant_invitations (issued only by platform_admin)
-- -----------------------------------------------------------------------------
ALTER TABLE public.tenant_invitations
  DROP CONSTRAINT IF EXISTS tenant_invitations_role_check;

ALTER TABLE public.tenant_invitations
  ADD CONSTRAINT tenant_invitations_role_check
  CHECK (role IN ('owner', 'admin', 'cajero', 'almacen'));

-- -----------------------------------------------------------------------------
-- 4. public.platform_create_tenant (drop 7-arg signature to prevent overloads)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.platform_create_tenant(
  text,
  text,
  uuid,
  text,
  numeric,
  timestamp with time zone,
  text
);

CREATE OR REPLACE FUNCTION public.platform_create_tenant(
  p_name text,
  p_owner_email text,
  p_billing_option_id uuid,
  p_rif text DEFAULT NULL::text,
  p_default_iva numeric DEFAULT 0,
  p_starts_at timestamp with time zone DEFAULT now(),
  p_notes text DEFAULT NULL::text,
  p_idempotency_key text DEFAULT NULL::text
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();

    v_name text := NULLIF(btrim(p_name), '');
    v_email text := lower(btrim(p_owner_email));
    v_rif text := NULLIF(btrim(p_rif), '');
    v_idempotency_key text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');

    v_owner_count integer;
    v_owner_id uuid;
    v_existing_tenant_id uuid;

    v_plan public.plans%ROWTYPE;
    v_option public.plan_billing_options%ROWTYPE;

    v_tenant_id uuid;
    v_membership_id uuid;
    v_subscription_id uuid;

    v_starts_at timestamptz := COALESCE(p_starts_at, now());
    v_expires_at timestamptz;
    v_status text;
BEGIN
    -- Autorización global.
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para crear negocios.'
            USING ERRCODE = '42501';
    END IF;

    -- Datos del negocio.
    IF v_name IS NULL THEN
        RAISE EXCEPTION 'El nombre del negocio es obligatorio.';
    END IF;

    IF v_email IS NULL OR position('@' IN v_email) < 2 THEN
        RAISE EXCEPTION 'El correo del propietario no es válido.';
    END IF;

    IF p_default_iva IS NULL
       OR p_default_iva::text IN ('NaN', 'Infinity', '-Infinity')
       OR p_default_iva < 0
       OR p_default_iva > 100 THEN
        RAISE EXCEPTION 'El IVA debe estar entre 0 y 100.';
    END IF;

    IF p_billing_option_id IS NULL OR v_starts_at IS NULL THEN
        RAISE EXCEPTION 'Debes seleccionar una modalidad y una fecha de inicio.';
    END IF;

    IF v_idempotency_key IS NOT NULL AND char_length(v_idempotency_key) > 160 THEN
        RAISE EXCEPTION 'La clave de idempotencia no es válida.';
    END IF;

    -- Identificar cuenta única en auth.users distinguiendo ausencia vs. ambigüedad.
    SELECT COUNT(*)::integer
    INTO v_owner_count
    FROM auth.users u
    WHERE lower(btrim(u.email)) = v_email;

    IF v_owner_count = 0 THEN
        RAISE EXCEPTION
            'No existe una cuenta de Kora registrada para el correo del propietario.';
    END IF;

    IF v_owner_count > 1 THEN
        RAISE EXCEPTION
            'El correo presenta coincidencias ambiguas en las cuentas de Kora.';
    END IF;

    SELECT u.id
    INTO v_owner_id
    FROM auth.users u
    WHERE lower(btrim(u.email)) = v_email
      AND u.email_confirmed_at IS NOT NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El correo del propietario no está confirmado.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_owner_id
    ) THEN
        RAISE EXCEPTION 'La cuenta no tiene un perfil en Kora.';
    END IF;

    -- Protección distribuida frente a concurrencia e idempotencia por operación:
    -- serializa únicamente solicitudes que comparten la misma `v_idempotency_key`
    -- sin bloquear otras altas intencionales del mismo propietario.
    IF v_idempotency_key IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(v_idempotency_key, 0));

        SELECT t.id
        INTO v_existing_tenant_id
        FROM public.tenants t
        INNER JOIN public.tenant_memberships tm
          ON tm.tenant_id = t.id
         AND tm.user_id = v_owner_id
         AND tm.role = 'owner'
        WHERE t.provisioning_idempotency_key = v_idempotency_key
        LIMIT 1;

        IF v_existing_tenant_id IS NOT NULL THEN
            RETURN v_existing_tenant_id;
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.tenants t
            WHERE t.provisioning_idempotency_key = v_idempotency_key
        ) THEN
            RAISE EXCEPTION
                'La clave de idempotencia ya fue utilizada para otra operación de alta.'
                USING ERRCODE = '23505';
        END IF;
    END IF;

    -- Bloquear la modalidad contratada.
    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    -- Bloquear y comprobar el plan.
    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan está inactivo.';
    END IF;

    -- Calcular vigencia según calendario y rechazar periodos ya vencidos.
    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

    IF v_expires_at <= now() THEN
        RAISE EXCEPTION 'El período contratado ya habría vencido.';
    END IF;

    v_status := CASE
        WHEN v_starts_at > now() THEN 'pending'
        ELSE 'active'
    END;

    -- Crear negocio (transacción atómica junto con membresía y suscripción).
    INSERT INTO public.tenants (
        name,
        rif,
        default_iva,
        is_active,
        provisioning_idempotency_key,
        updated_at
    )
    VALUES (
        v_name,
        v_rif,
        p_default_iva,
        true,
        v_idempotency_key,
        now()
    )
    RETURNING id INTO v_tenant_id;

    -- Asignar propietario exclusivamente en este negocio.
    INSERT INTO public.tenant_memberships (
        tenant_id,
        user_id,
        role,
        is_active
    )
    VALUES (
        v_tenant_id,
        v_owner_id,
        'owner',
        true
    )
    RETURNING id INTO v_membership_id;

    -- Crear suscripción con condiciones contratadas.
    INSERT INTO public.tenant_subscriptions (
        tenant_id,
        plan_id,
        billing_option_id,
        status,
        is_current,
        starts_at,
        expires_at,
        plan_code_snapshot,
        plan_name_snapshot,
        price_amount_snapshot,
        currency_code_snapshot,
        billing_period_snapshot,
        billing_duration_months_snapshot,
        max_users_snapshot,
        features_snapshot,
        assigned_by,
        notes
    )
    VALUES (
        v_tenant_id,
        v_plan.id,
        v_option.id,
        v_status,
        true,
        v_starts_at,
        v_expires_at,
        v_plan.code,
        v_plan.name,
        v_option.price_amount,
        v_option.currency_code,
        v_option.billing_period,
        v_option.duration_months,
        v_plan.max_users,
        v_plan.features,
        v_admin_id,
        NULLIF(btrim(p_notes), '')
    )
    RETURNING id INTO v_subscription_id;

    -- Auditoría del negocio.
    INSERT INTO public.audit_logs (
        tenant_id,
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES
    (
        v_tenant_id,
        v_admin_id,
        'tenant.created',
        'tenant',
        v_tenant_id,
        jsonb_build_object(
            'name', v_name,
            'created_by_platform_admin', true
        )
    ),
    (
        v_tenant_id,
        v_admin_id,
        'membership.created',
        'tenant_membership',
        v_membership_id,
        jsonb_build_object(
            'user_id', v_owner_id,
            'role', 'owner',
            'reason', 'platform_admin_onboarding'
        )
    ),
    (
        v_tenant_id,
        v_admin_id,
        'subscription.created',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'price_amount', v_option.price_amount,
            'currency_code', v_option.currency_code,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    -- Auditoría global (incluye metadatos para trazabilidad y recuperación).
    INSERT INTO public.platform_audit_logs (
        admin_user_id,
        tenant_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES (
        v_admin_id,
        v_tenant_id,
        'tenant.created',
        'tenant',
        v_tenant_id,
        jsonb_build_object(
            'name', v_name,
            'rif', v_rif,
            'owner_user_id', v_owner_id,
            'owner_email', v_email,
            'idempotency_key', v_idempotency_key,
            'subscription_id', v_subscription_id,
            'plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'duration_months', v_option.duration_months,
            'status', v_status,
            'expires_at', v_expires_at
        )
    );

    RETURN v_tenant_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.platform_create_tenant(text, text, uuid, text, numeric, timestamptz, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_create_tenant(text, text, uuid, text, numeric, timestamptz, text, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. public.create_tenant_invitation (exact 5-arg signature preserved)
--    Supports platform_admin issuing a GAP-04 activation code for a newly
--    provisioned 'owner' whose `kora_owner_activation_pending` flag is true.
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
  v_owner_pending_count integer;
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

  IF p_role IS NULL OR p_role NOT IN ('owner', 'admin', 'cajero', 'almacen') THEN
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

  IF p_role = 'owner' THEN
    -- Exclusivamente platform_admin puede emitir código de activación inicial para un propietario nuevo.
    IF NOT public.is_platform_admin() THEN
      RAISE EXCEPTION 'Solo el administrador de plataforma puede emitir códigos de activación para propietarios'
        USING ERRCODE = '42501';
    END IF;

    -- Suscripción actual debe ser active o pending (no vencida, suspendida ni cancelada).
    SELECT s.max_users_snapshot
    INTO v_max_users
    FROM public.tenant_subscriptions s
    WHERE s.tenant_id = p_tenant_id
      AND s.is_current = true
      AND s.status IN ('active', 'pending')
      AND (s.expires_at IS NULL OR s.expires_at > now());

    IF v_max_users IS NULL THEN
      RAISE EXCEPTION 'El negocio no tiene una suscripción vigente que permita activar al propietario.'
        USING ERRCODE = 'K0002';
    END IF;

    -- Verificar que el correo corresponde al propietario activo recién aprovisionado
    -- y todavía pendiente de configurar sus credenciales (nunca cuentas preexistentes).
    SELECT COUNT(*)::integer
    INTO v_owner_pending_count
    FROM public.tenant_memberships tm
    INNER JOIN auth.users u ON u.id = tm.user_id
    WHERE tm.tenant_id = p_tenant_id
      AND tm.role = 'owner'
      AND tm.is_active = true
      AND lower(btrim(COALESCE(u.email, ''))) = v_email
      AND COALESCE(u.raw_user_meta_data -> 'kora_owner_activation_pending' = 'true'::jsonb, false) = true;

    IF v_owner_pending_count <> 1 THEN
      RAISE EXCEPTION 'No corresponde emitir un código de activación de propietario para esta cuenta.';
    END IF;

    -- Revocar cualquier código pendiente anterior para el mismo propietario (reintento idempotente).
    UPDATE public.tenant_invitations
    SET
      status = 'revoked',
      revoked_at = now(),
      updated_at = now()
    WHERE tenant_id = p_tenant_id
      AND email = v_email
      AND role = 'owner'
      AND status = 'pending';
  ELSE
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
      AND expires_at > now()
      AND role <> 'owner';

    IF (v_active_members + v_pending_invites) >= v_max_users THEN
      RAISE EXCEPTION
        'El plan permite hasta % usuarios activos. Actualmente hay % miembros activos y % invitaciones pendientes.',
        v_max_users,
        v_active_members,
        v_pending_invites
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- 20 bytes CSPRNG = exactamente 160 bits íntegros (0 bits descartados/truncados),
  -- codificados biyectivamente en 32 símbolos Base32 sin ambigüedad.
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
    CASE WHEN p_role = 'owner' THEN 'owner.activation_code_issued' ELSE 'member.invited' END,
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
-- 6. public.inspect_tenant_invitation (exact 3-arg signature preserved)
--    Zero auth.users queries; handles owner seat already present on max_users=1.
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

  IF v_inv.role = 'owner' THEN
    SELECT s.max_users_snapshot
    INTO v_max_users
    FROM public.tenant_subscriptions s
    WHERE s.tenant_id = v_inv.tenant_id
      AND s.is_current = true
      AND s.status IN ('active', 'pending')
      AND (s.expires_at IS NULL OR s.expires_at > now());

    IF v_max_users IS NULL THEN
      RETURN jsonb_build_object('valid', false, 'reason', 'subscription_inactive');
    END IF;

    SELECT COUNT(*)::integer
    INTO v_active_members
    FROM public.tenant_memberships tm
    WHERE tm.tenant_id = v_inv.tenant_id
      AND tm.is_active = true;

    -- El propietario ya ocupa su propia plaza en tenant_memberships (p. ej. 1 <= 1).
    IF v_active_members > v_max_users THEN
      RETURN jsonb_build_object('valid', false, 'reason', 'plan_limit_reached');
    END IF;
  ELSE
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
-- 7. public.accept_tenant_invitation (exact 4-arg signature preserved)
--    For role = 'owner': verifies existing active owner membership, syncs
--    profiles.full_name (with metadata fallback on retry via existing_account),
--    and consumes the one-time activation code atomically.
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
  v_auth_meta_full_name text;
  v_normalized text := public._normalize_activation_code(p_token);
  v_mode text := COALESCE(NULLIF(btrim(p_activation_mode), ''), 'existing_account');
  v_full_name text := NULLIF(btrim(COALESCE(p_full_name, '')), '');
  v_effective_owner_name text;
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

  SELECT u.email, u.email_confirmed_at, NULLIF(btrim(COALESCE(u.raw_user_meta_data ->> 'full_name', '')), '')
  INTO v_user_email, v_email_confirmed_at, v_auth_meta_full_name
  FROM auth.users u
  WHERE u.id = v_actor_id;

  IF v_user_email IS NULL OR v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Tu cuenta debe estar confirmada antes de activar el acceso';
  END IF;

  v_token_hash := encode(extensions.digest(convert_to(v_normalized, 'UTF8'), 'sha256'), 'hex');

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

  -- Idempotencia segura para reintentos del mismo usuario tras pérdida de red.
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

  IF v_inv.role = 'owner' THEN
    SELECT s.max_users_snapshot
    INTO v_max_users
    FROM public.tenant_subscriptions s
    WHERE s.tenant_id = v_tenant_id
      AND s.is_current = true
      AND s.status IN ('active', 'pending')
      AND (s.expires_at IS NULL OR s.expires_at > now());

    IF v_max_users IS NULL THEN
      RAISE EXCEPTION 'El negocio no tiene una suscripción vigente que permita activar al propietario.'
        USING ERRCODE = 'K0002';
    END IF;

    SELECT tm.id
    INTO v_membership_id
    FROM public.tenant_memberships tm
    WHERE tm.tenant_id = v_tenant_id
      AND tm.user_id = v_actor_id
      AND tm.role = 'owner'
      AND tm.is_active = true
    FOR UPDATE;

    IF v_membership_id IS NULL THEN
      RAISE EXCEPTION 'No se encontró una membresía activa de propietario para esta cuenta en el negocio';
    END IF;

    v_effective_owner_name := COALESCE(v_full_name, v_auth_meta_full_name);
    IF v_effective_owner_name IS NOT NULL AND char_length(v_effective_owner_name) BETWEEN 2 AND 120 THEN
      UPDATE public.profiles
      SET
        full_name = v_effective_owner_name,
        updated_at = now()
      WHERE id = v_actor_id;
    END IF;
  ELSE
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
  END IF;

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
    CASE WHEN v_inv.role = 'owner' THEN 'owner.activation_completed' ELSE 'member.invitation_accepted' END,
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
