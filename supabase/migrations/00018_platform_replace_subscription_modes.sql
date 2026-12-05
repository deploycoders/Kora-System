-- =============================================================================
-- Migration 00018: Platform subscription replacement modes (`scheduled` / `immediate`)
-- =============================================================================
-- Synchronizes the repository with STAGING where `platform_replace_subscription`
-- exposes two verified signatures:
--   1. `public.platform_replace_subscription(uuid, uuid, text, text)`
--      Accepts `p_mode` IN ('scheduled', 'immediate'):
--      - `scheduled`: schedules the new plan to start when the effective active
--        period ends. If a pending scheduled change already exists, cancels and
--        substitutes it without accumulating an extra period. Keeps the active
--        effective subscription intact until its expiration.
--      - `immediate`: starts the new plan immediately, interrupting the active
--        period (and cancelling any pending scheduled change) without carrying
--        over or accumulating remaining time.
--   2. `public.platform_replace_subscription(uuid, uuid, text)`
--      Legacy 3-parameter signature kept for backward compatibility; delegates
--      to the 4-parameter overload with `p_mode = 'scheduled'`.
--
-- Security & privilege guarantees:
--   - Exclusive authorization for `platform_admin` (`public.is_platform_admin()`).
--   - Preserves suspension lock rules and `tenant_subscriptions_dates_check`.
--   - `SECURITY DEFINER` with `SET search_path TO 'pg_catalog', 'public'`.
--   - Explicit `REVOKE ALL` from PUBLIC, anon, authenticated, service_role and
--     `GRANT EXECUTE` exclusively to `authenticated` on both signatures.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.platform_replace_subscription(
    p_tenant_id uuid,
    p_billing_option_id uuid,
    p_notes text,
    p_mode text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_admin_id uuid := auth.uid();
    v_now timestamptz := now();
    v_mode text;

    v_previous public.tenant_subscriptions%ROWTYPE;
    v_effective public.tenant_subscriptions%ROWTYPE;
    v_has_effective boolean := false;
    v_replaced_pending_id uuid := NULL;

    v_option public.plan_billing_options%ROWTYPE;
    v_plan public.plans%ROWTYPE;

    v_subscription_id uuid;
    v_starts_at timestamptz;
    v_expires_at timestamptz;
    v_status text;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'No tienes permisos para administrar suscripciones.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tenant_id IS NULL OR p_billing_option_id IS NULL THEN
        RAISE EXCEPTION 'Debes indicar el negocio y la modalidad.';
    END IF;

    v_mode := lower(btrim(COALESCE(p_mode, '')));
    IF v_mode NOT IN ('immediate', 'scheduled') THEN
        RAISE EXCEPTION 'La modalidad de cambio de suscripción no es válida. Usa immediate o scheduled.';
    END IF;

    PERFORM 1
    FROM public.tenants
    WHERE id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no existe.';
    END IF;

    SELECT *
    INTO v_previous
    FROM public.tenant_subscriptions
    WHERE tenant_id = p_tenant_id
      AND is_current = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El negocio no tiene una suscripción actual.';
    END IF;

    IF v_previous.status = 'suspended'
       AND (v_previous.expires_at IS NULL OR v_previous.expires_at > v_now) THEN
        RAISE EXCEPTION
            'La suscripción está suspendida. Debes resolver la suspensión antes de renovarla o cambiarla.';
    END IF;

    SELECT *
    INTO v_option
    FROM public.plan_billing_options
    WHERE id = p_billing_option_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La modalidad no existe o está inactiva.';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.plans
    WHERE id = v_option.plan_id
      AND is_active = true
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El plan no existe o está inactivo.';
    END IF;

    -- Si la suscripción marcada como `is_current` es un cambio programado futuro (`pending`),
    -- localizar el período vigente subyacente que respalda el acceso actual del negocio.
    IF v_previous.status = 'pending' AND v_previous.starts_at > v_now THEN
        SELECT s.*
        INTO v_effective
        FROM public.tenant_subscriptions s
        WHERE s.tenant_id = p_tenant_id
          AND s.is_current = false
          AND s.status IN ('active', 'pending')
          AND s.starts_at <= v_now
          AND (s.expires_at IS NULL OR s.expires_at > v_now)
        ORDER BY s.starts_at DESC, s.created_at DESC
        LIMIT 1
        FOR UPDATE;

        v_has_effective := FOUND;
    END IF;

    IF v_mode = 'immediate' THEN
        -- Aplicación inmediata: el nuevo plan comienza ahora y el período anterior
        -- (y cualquier programación pendiente) se interrumpe sin trasladar tiempo restante.
        v_starts_at := v_now;
        v_status := 'active';

        IF v_previous.status = 'pending' AND v_previous.starts_at > v_now THEN
            v_replaced_pending_id := v_previous.id;
        END IF;

        UPDATE public.tenant_subscriptions
        SET
            status = CASE
                WHEN status IN ('active', 'pending') THEN 'cancelled'
                ELSE status
            END,
            expires_at = CASE
                WHEN status IN ('active', 'pending')
                 AND starts_at < v_now
                 AND (expires_at IS NULL OR expires_at > v_now)
                THEN v_now
                ELSE expires_at
            END,
            is_current = false,
            updated_at = v_now
        WHERE id = v_previous.id;

        IF v_has_effective THEN
            UPDATE public.tenant_subscriptions
            SET
                status = 'cancelled',
                expires_at = CASE
                    WHEN starts_at < v_now
                     AND (expires_at IS NULL OR expires_at > v_now)
                    THEN v_now
                    ELSE expires_at
                END,
                updated_at = v_now
            WHERE id = v_effective.id;
        END IF;
    ELSE
        -- Cambio programado (`scheduled`):
        -- Si ya existe un cambio pendiente futuro, se cancela y sustituye usando el
        -- vencimiento del período efectivo vigente, sin acumular períodos adicionales.
        IF v_previous.status = 'pending' AND v_previous.starts_at > v_now THEN
            v_replaced_pending_id := v_previous.id;

            UPDATE public.tenant_subscriptions
            SET
                status = 'cancelled',
                is_current = false,
                updated_at = v_now
            WHERE id = v_previous.id;

            IF v_has_effective
               AND v_effective.expires_at IS NOT NULL
               AND v_effective.expires_at > v_now THEN
                v_starts_at := v_effective.expires_at;
            ELSE
                v_starts_at := v_now;
            END IF;
        ELSIF v_previous.status IN ('active', 'pending')
              AND v_previous.expires_at IS NOT NULL
              AND v_previous.expires_at > v_now THEN
            -- Conservar íntegra la suscripción vigente hasta su vencimiento.
            UPDATE public.tenant_subscriptions
            SET
                is_current = false,
                updated_at = v_now
            WHERE id = v_previous.id;

            v_starts_at := v_previous.expires_at;
        ELSE
            UPDATE public.tenant_subscriptions
            SET
                is_current = false,
                updated_at = v_now
            WHERE id = v_previous.id;

            v_starts_at := v_now;
        END IF;

        v_status := CASE
            WHEN v_starts_at > v_now THEN 'pending'
            ELSE 'active'
        END;
    END IF;

    v_expires_at :=
        v_starts_at + make_interval(
            months => v_option.duration_months::integer
        );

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
        p_tenant_id,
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
        p_tenant_id,
        'subscription.replaced',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'mode', v_mode,
            'previous_subscription_id', v_previous.id,
            'previous_plan_id', v_previous.plan_id,
            'effective_subscription_id', CASE WHEN v_has_effective THEN v_effective.id ELSE NULL END,
            'replaced_pending_subscription_id', v_replaced_pending_id,
            'new_plan_id', v_plan.id,
            'billing_option_id', v_option.id,
            'billing_period', v_option.billing_period,
            'status', v_status,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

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
        v_admin_id,
        'subscription.replaced',
        'tenant_subscription',
        v_subscription_id,
        jsonb_build_object(
            'mode', v_mode,
            'previous_subscription_id', v_previous.id,
            'replaced_pending_subscription_id', v_replaced_pending_id,
            'new_plan_code', v_plan.code,
            'billing_period', v_option.billing_period,
            'status', v_status,
            'starts_at', v_starts_at,
            'expires_at', v_expires_at
        )
    );

    RETURN v_subscription_id;
END;
$function$;

-- Firma heredada de 3 parámetros: delega en `scheduled` por compatibilidad.
CREATE OR REPLACE FUNCTION public.platform_replace_subscription(
    p_tenant_id uuid,
    p_billing_option_id uuid,
    p_notes text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
    SELECT public.platform_replace_subscription(
        p_tenant_id,
        p_billing_option_id,
        p_notes,
        'scheduled'::text
    );
$function$;

REVOKE ALL ON FUNCTION public.platform_replace_subscription(uuid, uuid, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_replace_subscription(uuid, uuid, text)
    TO authenticated;

REVOKE ALL ON FUNCTION public.platform_replace_subscription(uuid, uuid, text, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.platform_replace_subscription(uuid, uuid, text, text)
    TO authenticated;
