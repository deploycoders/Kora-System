-- =============================================================================
-- Kora POS — Migración 00007: Endurecimiento de estado activo del tenant (ADV-01)
-- =============================================================================
-- Referencia:
--   docs/audits/security-remediation-plan.md (§2.6)
--   docs/audits/baseline-adversarial-review.md (ADV-01)
--
-- Propósito:
--   Exigir explícitamente `public.tenants.is_active = true` en las 3 RPCs de
--   gestión de miembros del negocio y en `public.tenant_has_feature`,
--   cerrando la brecha ADV-01 sin afectar operaciones administrativas globales
--   (`platform_*`) ni el cierre de caja (`close_cash_register`).
--
-- Revisión de callers y cambios de comportamiento documentados:
--   1. `public.add_tenant_member`:
--      - Callers SQL: 0.
--      - Caller app: `addTenantMemberAction` (apps/web/src/app/actions/members.ts),
--        que ya exigía `tenants.is_active = true` vía `resolveTenantContext`.
--      - Cambio de comportamiento: llamadas RPC directas con `tenants.is_active = false`
--        ahora fallan con `'El negocio no existe o está inactivo'` (antes permitían
--        alta si la suscripción seguía `active`).
--   2. `public.set_tenant_member_active`:
--      - Callers SQL: 0.
--      - Caller app: `setTenantMemberActiveAction` (apps/web/src/app/actions/members.ts),
--        que ya exigía `tenants.is_active = true`.
--      - Cambio de comportamiento: llamadas RPC directas con `tenants.is_active = false`
--        ahora rechazan tanto activación como desactivación con
--        `'El negocio no existe o está inactivo'`.
--   3. `public.update_tenant_member_role`:
--      - Callers SQL: 0.
--      - Caller app: `updateTenantMemberRoleAction` (apps/web/src/app/actions/members.ts),
--        que ya exigía `tenants.is_active = true`.
--      - Cambio de comportamiento: llamadas RPC directas con `tenants.is_active = false`
--        ahora fallan con `'El negocio no existe o está inactivo'`.
--   4. `public.tenant_has_feature`:
--      - Callers SQL: 0 (no es invocada por `platform_*`, `close_cash_register`
--        ni ninguna otra función SQL).
--      - Caller código: `checkTenantFeature` (packages/db/src/queries/tenants.ts),
--        actualmente con 0 invocaciones activas en `apps/web`.
--      - Cambio de comportamiento: cuando `tenants.is_active = false` aunque la
--        suscripción siga `active`, ahora devuelve `false` en lugar de `true`
--        (coherente con `assert_tenant_feature_access`, que lanza `K0001`).
--
-- Reglas preservadas:
--   - Firmas, tipos de retorno, `SECURITY DEFINER`, `SET search_path`, roles,
--     jerarquías, protección del `owner`, cupos `max_users` y auditoría intactos.
--   - NO se concede ningún permiso nuevo sobre helpers privados
--     (`_get_tenant_effective_entitlements` permanece revocada para todos los roles).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_actor_id uuid := auth.uid();
    v_actor_role text;
    v_membership_id uuid;
    v_locked_tenant_id uuid;

    v_max_users integer;
    v_active_members integer;
    v_features jsonb;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Debes iniciar sesión';
    END IF;

    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el usuario que deseas incorporar';
    END IF;

    IF p_role IS NULL
       OR p_role NOT IN ('admin', 'cajero', 'almacen') THEN
        RAISE EXCEPTION 'El rol solicitado no está permitido';
    END IF;

    -- Serializar las operaciones de miembros y exigir que el negocio esté activo.
    SELECT id
    INTO v_locked_tenant_id
    FROM public.tenants
    WHERE id = p_tenant_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe o está inactivo';
    END IF;

    SELECT role
    INTO v_actor_role
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND user_id = v_actor_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'No tienes permisos para incorporar miembros';
    END IF;

    IF v_actor_role = 'admin' AND p_role = 'admin' THEN
        RAISE EXCEPTION 'Solo el propietario puede incorporar administradores';
    END IF;

    PERFORM 1
    FROM public.profiles
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El usuario no tiene una cuenta registrada en Kora POS';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.tenant_memberships
        WHERE tenant_id = p_tenant_id
          AND user_id = p_user_id
    ) THEN
        RAISE EXCEPTION
            'Este usuario ya tiene una membresía en el negocio. Utiliza la función de activación si está desactivada';
    END IF;

    -- Verificar suscripción y límite efectivo.
    SELECT e.max_users, e.features
    INTO v_max_users, v_features
    FROM public._get_tenant_effective_entitlements(p_tenant_id) e;

    IF v_max_users IS NULL THEN
        RAISE EXCEPTION
            'El negocio no tiene una suscripción vigente que permita incorporar miembros.';
    END IF;

    IF COALESCE(
        v_features -> 'team' = 'true'::jsonb,
        FALSE
    ) IS NOT TRUE THEN
        RAISE EXCEPTION
            'El plan contratado no incluye la gestión de equipo.';
    END IF;

    SELECT COUNT(*)::integer
    INTO v_active_members
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND is_active = true;

    -- El propietario también ocupa una plaza.
    IF v_active_members >= v_max_users THEN
        RAISE EXCEPTION
            'El plan permite hasta % usuarios activos. Actualmente hay %.',
            v_max_users,
            v_active_members
            USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.tenant_memberships (
        tenant_id,
        user_id,
        role,
        is_active
    )
    VALUES (
        p_tenant_id,
        p_user_id,
        p_role,
        true
    )
    RETURNING id INTO v_membership_id;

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
        'membership.created',
        'tenant_membership',
        v_membership_id,
        jsonb_build_object(
            'user_id', p_user_id,
            'role', p_role,
            'subscription_max_users', v_max_users,
            'active_members_before', v_active_members
        )
    );

    RETURN v_membership_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_tenant_member(p_tenant_id uuid, p_user_id uuid, p_role text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_actor_id uuid := auth.uid();
    v_actor_role text;

    v_target_user_id uuid;
    v_target_role text;
    v_previous_active boolean;

    v_locked_tenant_id uuid;

    v_max_users integer;
    v_active_members integer;
    v_features jsonb;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Debes iniciar sesión';
    END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el nuevo estado de la membresía';
    END IF;

    -- Bloquear el negocio y exigir que esté activo antes de modificar membresías.
    SELECT id
    INTO v_locked_tenant_id
    FROM public.tenants
    WHERE id = p_tenant_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe o está inactivo';
    END IF;

    SELECT role
    INTO v_actor_role
    FROM public.tenant_memberships
    WHERE tenant_id = p_tenant_id
      AND user_id = v_actor_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'No tienes permisos para gestionar miembros';
    END IF;

    SELECT user_id, role, is_active
    INTO v_target_user_id, v_target_role, v_previous_active
    FROM public.tenant_memberships
    WHERE id = p_membership_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La membresía no existe en este negocio';
    END IF;

    IF v_target_role = 'owner' THEN
        RAISE EXCEPTION 'No se puede modificar el estado del propietario';
    END IF;

    IF v_target_user_id = v_actor_id THEN
        RAISE EXCEPTION 'No puedes modificar tu propio estado de membresía';
    END IF;

    IF v_actor_role = 'admin'
       AND v_target_role = 'admin' THEN
        RAISE EXCEPTION
            'Solo el propietario puede gestionar la membresía de otro administrador';
    END IF;

    IF v_previous_active = p_is_active THEN
        RETURN p_membership_id;
    END IF;

    -- Comprobar cupo únicamente cuando se reactiva.
    IF p_is_active THEN

        SELECT e.max_users, e.features
        INTO v_max_users, v_features
        FROM public._get_tenant_effective_entitlements(p_tenant_id) e;

        IF v_max_users IS NULL THEN
            RAISE EXCEPTION
                'El negocio no tiene una suscripción vigente que permita reactivar miembros.';
        END IF;

        IF COALESCE(
            v_features -> 'team' = 'true'::jsonb,
            FALSE
        ) IS NOT TRUE THEN
            RAISE EXCEPTION
                'El plan contratado no incluye la gestión de equipo.';
        END IF;

        SELECT COUNT(*)::integer
        INTO v_active_members
        FROM public.tenant_memberships
        WHERE tenant_id = p_tenant_id
          AND is_active = true;

        IF v_active_members >= v_max_users THEN
            RAISE EXCEPTION
                'El plan permite hasta % usuarios activos. Actualmente hay %.',
                v_max_users,
                v_active_members
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    UPDATE public.tenant_memberships
    SET is_active = p_is_active
    WHERE id = p_membership_id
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
        CASE
            WHEN p_is_active THEN 'membership.activated'
            ELSE 'membership.deactivated'
        END,
        'tenant_membership',
        p_membership_id,
        jsonb_build_object(
            'user_id', v_target_user_id,
            'role', v_target_role,
            'previous_status', v_previous_active,
            'new_status', p_is_active,
            'subscription_max_users', v_max_users
        )
    );

    RETURN p_membership_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_tenant_member_active(p_tenant_id uuid, p_membership_id uuid, p_is_active boolean) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;

  v_target_user_id uuid;
  v_target_role text;
  v_target_active boolean;

  v_locked_tenant_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF p_new_role IS NULL
     OR p_new_role NOT IN ('admin', 'cajero', 'almacen') THEN
    RAISE EXCEPTION 'El nuevo rol no está permitido';
  END IF;

  -- Bloquear el negocio y exigir que esté activo antes de modificar roles.
  SELECT id
  INTO v_locked_tenant_id
  FROM public.tenants
  WHERE id = p_tenant_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Validar actor.
  SELECT role
  INTO v_actor_role
  FROM public.tenant_memberships
  WHERE tenant_id = p_tenant_id
    AND user_id = v_actor_id
    AND is_active = true
  FOR UPDATE;

  IF NOT FOUND OR v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'No tienes permisos para cambiar roles';
  END IF;

  -- Recuperar y bloquear la membresía objetivo.
  SELECT user_id, role, is_active
  INTO v_target_user_id, v_target_role, v_target_active
  FROM public.tenant_memberships
  WHERE id = p_membership_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La membresía no existe en este negocio';
  END IF;

  -- Proteger al propietario.
  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'No se puede modificar el rol del propietario';
  END IF;

  -- Impedir que alguien modifique su propia membresía.
  IF v_target_user_id = v_actor_id THEN
    RAISE EXCEPTION 'No puedes modificar tu propio rol';
  END IF;

  -- Un administrador solo puede gestionar cajeros y almacén.
  IF v_actor_role = 'admin'
     AND (
       v_target_role NOT IN ('cajero', 'almacen')
       OR p_new_role NOT IN ('cajero', 'almacen')
     ) THEN
    RAISE EXCEPTION
      'Los administradores solo pueden cambiar roles entre cajero y almacén';
  END IF;

  -- Evitar auditorías innecesarias.
  IF v_target_role = p_new_role THEN
    RETURN p_membership_id;
  END IF;

  UPDATE public.tenant_memberships
  SET role = p_new_role
  WHERE id = p_membership_id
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
    'membership.role_changed',
    'tenant_membership',
    p_membership_id,
    jsonb_build_object(
      'user_id', v_target_user_id,
      'previous_role', v_target_role,
      'new_role', p_new_role
    )
  );

  RETURN p_membership_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_tenant_member_role(p_tenant_id uuid, p_membership_id uuid, p_new_role text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. public.tenant_has_feature(p_tenant_id uuid, p_feature_key text)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_features jsonb;
BEGIN
    IF auth.uid() IS NULL
       OR p_tenant_id IS NULL
       OR NULLIF(btrim(p_feature_key), '') IS NULL THEN
        RETURN false;
    END IF;

    -- No permitir consultar las funcionalidades
    -- de negocios ajenos.
    IF NOT public.has_tenant_role(
        p_tenant_id,
        ARRAY['owner', 'admin', 'cajero', 'almacen']
    ) THEN
        RETURN false;
    END IF;

    -- Coherencia con assert_tenant_feature_access: un negocio inactivo
    -- no dispone de funcionalidades operativas aunque su suscripción figure active.
    IF NOT EXISTS (
        SELECT 1
        FROM public.tenants t
        WHERE t.id = p_tenant_id
          AND t.is_active = true
    ) THEN
        RETURN false;
    END IF;

    SELECT e.features
    INTO v_features
    FROM public._get_tenant_effective_entitlements(p_tenant_id) e
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    RETURN COALESCE(
        v_features -> p_feature_key = 'true'::jsonb,
        false
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature_key text) TO authenticated;
