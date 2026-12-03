-- =============================================================================
-- Kora POS — Migration 00017:
-- 1) Persistencia centralizada mínima de tasas oficiales globales (BCV USD / EUR)
-- 2) Auditoría consistente y atómica para `purchase_in` en `register_inventory_movement` (DEF-QA-07)
--
-- JUSTIFICACIÓN ARQUITECTÓNICA:
-- - `public.exchange_rates` es estrictamente multi-tenant (`tenant_id NOT NULL` + RLS).
--   Centralizar las tasas oficiales BCV a nivel global sin duplicarlas por cada tenant
--   requiere un almacén global de solo lectura para tenants (`official_exchange_rates`)
--   y un registro único de estado de sincronización (`official_rate_sync_state`),
--   exponiendo a tenants solo columnas no sensibles vía `v_official_rate_sync_status`
--   (excluyendo `last_error`).
-- - No almacena logs HTTP ni filas duplicadas cuando la tasa y su fecha valor no cambian.
-- - `register_inventory_movement` (00001) omitía `'purchase_in'` en el bloque `IF` de
--   inserción en `public.audit_logs`. Se incorpora manteniendo el mismo formato atómico
--   sin alterar ni duplicar `inventory.waste`, `inventory.internal_use` o `inventory.adjustment`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas globales de tasas oficiales y estado de sincronización
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.official_exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  currency_code text NOT NULL CHECK (currency_code IN ('bcv_usd', 'euro')),
  rate_value numeric(18, 6) NOT NULL CHECK (rate_value > 0 AND rate_value < 10000000),
  effective_date date NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  is_correction boolean NOT NULL DEFAULT false,
  supersedes_id uuid NULL REFERENCES public.official_exchange_rates(id),
  provider_id text NOT NULL,
  source_label text NOT NULL,
  captured_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT official_exchange_rates_rate_value_finite_check
    CHECK (rate_value::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text])),
  CONSTRAINT uq_official_exchange_rates_currency_date_rev
    UNIQUE (currency_code, effective_date, revision)
);

CREATE INDEX IF NOT EXISTS idx_official_exchange_rates_latest
  ON public.official_exchange_rates (currency_code, effective_date DESC, revision DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.official_rate_sync_state (
  provider_id text PRIMARY KEY,
  source_label text NOT NULL,
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz NULL,
  last_status text NOT NULL CHECK (last_status IN ('updated', 'corrected', 'unchanged', 'error')),
  last_effective_date date NULL,
  last_error text NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Vista de lectura rápida de la última tasa oficial por moneda (bcv_usd / euro)
CREATE OR REPLACE VIEW public.v_latest_official_exchange_rates
WITH (security_invoker = true) AS
SELECT DISTINCT ON (o.currency_code)
  o.id,
  o.currency_code,
  o.rate_value,
  o.effective_date,
  o.revision,
  o.is_correction,
  o.supersedes_id,
  o.provider_id,
  o.source_label,
  o.captured_at,
  o.created_at
FROM public.official_exchange_rates o
ORDER BY o.currency_code, o.effective_date DESC, o.revision DESC, o.created_at DESC;

-- Vista de estado de sincronización segura para tenants (excluye explícitamente `last_error`)
CREATE OR REPLACE VIEW public.v_official_rate_sync_status
WITH (security_invoker = true) AS
SELECT
  s.provider_id,
  s.source_label,
  s.last_attempt_at,
  s.last_success_at,
  s.last_status,
  s.last_effective_date,
  s.updated_at
FROM public.official_rate_sync_state s;

-- -----------------------------------------------------------------------------
-- 2. RLS y privilegios mínimos (tenants solo lectura segura, cero escritura directa,
--    cero privilegios de tabla para service_role)
-- -----------------------------------------------------------------------------
ALTER TABLE public.official_exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.official_rate_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS official_exchange_rates_select_authenticated ON public.official_exchange_rates;
CREATE POLICY official_exchange_rates_select_authenticated
  ON public.official_exchange_rates
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS official_rate_sync_state_select_authenticated ON public.official_rate_sync_state;
CREATE POLICY official_rate_sync_state_select_authenticated
  ON public.official_rate_sync_state
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

REVOKE ALL ON TABLE public.official_exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.official_exchange_rates TO authenticated;

-- En `official_rate_sync_state` se concede SELECT solo sobre columnas no sensibles (excluye `last_error`)
REVOKE ALL ON TABLE public.official_rate_sync_state FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (
  provider_id,
  source_label,
  last_attempt_at,
  last_success_at,
  last_status,
  last_effective_date,
  updated_at
) ON TABLE public.official_rate_sync_state TO authenticated;

REVOKE ALL ON TABLE public.v_latest_official_exchange_rates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.v_latest_official_exchange_rates TO authenticated;

REVOKE ALL ON TABLE public.v_official_rate_sync_status FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.v_official_rate_sync_status TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. RPC atómicos e idempotentes para sincronización global (service_role o platform_admin)
--    Única excepción deliberada y acotada para `service_role`: EXECUTE en estos 2 RPC globales.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_official_exchange_rates(
  p_provider_id text,
  p_source_label text,
  p_effective_date date,
  p_captured_at timestamptz,
  p_rate_bcv_usd numeric(18, 6),
  p_rate_euro numeric(18, 6)
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_caller_role text := coalesce(auth.role(), '');
  v_now timestamptz := now();
  v_today_caracas date := (v_now AT TIME ZONE 'America/Caracas')::date;
  v_provider_id text := NULLIF(btrim(p_provider_id), '');
  v_source_label text := NULLIF(btrim(p_source_label), '');
  v_currency text;
  v_incoming_rate numeric(18, 6);
  v_ratio numeric;
  v_latest record;
  v_usd_status text := 'unchanged';
  v_eur_status text := 'unchanged';
  v_overall_status text := 'unchanged';
  v_inserted_count integer := 0;
BEGIN
  IF v_caller_role <> 'service_role' AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'No tienes permisos para sincronizar tasas oficiales globales'
      USING ERRCODE = '42501';
  END IF;

  IF v_provider_id IS NULL OR v_source_label IS NULL THEN
    RAISE EXCEPTION 'El proveedor y la etiqueta de fuente son obligatorios';
  END IF;

  IF p_effective_date IS NULL OR p_captured_at IS NULL THEN
    RAISE EXCEPTION 'La fecha valor y el timestamp de captura son obligatorios';
  END IF;

  -- Impide alterar fechas históricas arbitrarias o envenenar con fechas futuras lejanas
  IF p_effective_date < (v_today_caracas - 14) OR p_effective_date > (v_today_caracas + 7) THEN
    RAISE EXCEPTION 'La fecha valor (%) está fuera del rango operativo permitido respecto a Caracas (%)',
      p_effective_date,
      v_today_caracas;
  END IF;

  IF p_rate_bcv_usd IS NULL
     OR p_rate_bcv_usd <= 0
     OR p_rate_bcv_usd >= 10000000
     OR p_rate_bcv_usd::text IN ('NaN', 'Infinity', '-Infinity')
     OR p_rate_euro IS NULL
     OR p_rate_euro <= 0
     OR p_rate_euro >= 10000000
     OR p_rate_euro::text IN ('NaN', 'Infinity', '-Infinity') THEN
    RAISE EXCEPTION 'Las tasas oficiales USD y EUR deben ser números finitos positivos dentro de rango válido';
  END IF;

  -- Guarda de coherencia cruzada EUR/USD para prevenir errores de corrimiento decimal o payloads corruptos
  v_ratio := p_rate_euro / p_rate_bcv_usd;
  IF v_ratio < 0.5 OR v_ratio > 2.5 THEN
    RAISE EXCEPTION 'Relación EUR/USD anómala (%), sincronización rechazada por seguridad',
      round(v_ratio, 4);
  END IF;

  -- Lock transaccional global para prevenir duplicados bajo concurrencia
  PERFORM pg_advisory_xact_lock(hashtext('kora:official_exchange_rates_sync'));

  FOREACH v_currency IN ARRAY ARRAY['bcv_usd', 'euro']
  LOOP
    v_incoming_rate := CASE WHEN v_currency = 'bcv_usd' THEN p_rate_bcv_usd ELSE p_rate_euro END;

    SELECT id, rate_value, effective_date, revision
    INTO v_latest
    FROM public.official_exchange_rates
    WHERE currency_code = v_currency
    ORDER BY effective_date DESC, revision DESC, created_at DESC
    LIMIT 1;

    IF NOT FOUND OR p_effective_date > v_latest.effective_date THEN
      INSERT INTO public.official_exchange_rates (
        currency_code,
        rate_value,
        effective_date,
        revision,
        is_correction,
        supersedes_id,
        provider_id,
        source_label,
        captured_at
      )
      VALUES (
        v_currency,
        v_incoming_rate,
        p_effective_date,
        1,
        false,
        NULL,
        v_provider_id,
        v_source_label,
        p_captured_at
      );

      v_inserted_count := v_inserted_count + 1;
      IF v_currency = 'bcv_usd' THEN v_usd_status := 'updated'; ELSE v_eur_status := 'updated'; END IF;

    ELSIF p_effective_date = v_latest.effective_date AND v_incoming_rate IS DISTINCT FROM v_latest.rate_value THEN
      INSERT INTO public.official_exchange_rates (
        currency_code,
        rate_value,
        effective_date,
        revision,
        is_correction,
        supersedes_id,
        provider_id,
        source_label,
        captured_at
      )
      VALUES (
        v_currency,
        v_incoming_rate,
        p_effective_date,
        v_latest.revision + 1,
        true,
        v_latest.id,
        v_provider_id,
        v_source_label,
        p_captured_at
      );

      v_inserted_count := v_inserted_count + 1;
      IF v_currency = 'bcv_usd' THEN v_usd_status := 'corrected'; ELSE v_eur_status := 'corrected'; END IF;

    ELSIF p_effective_date < v_latest.effective_date THEN
      IF v_currency = 'bcv_usd' THEN v_usd_status := 'older_ignored'; ELSE v_eur_status := 'older_ignored'; END IF;
    ELSE
      -- Misma fecha valor y mismo valor exacto: cero escrituras redundantes
      IF v_currency = 'bcv_usd' THEN v_usd_status := 'unchanged'; ELSE v_eur_status := 'unchanged'; END IF;
    END IF;
  END LOOP;

  IF v_usd_status = 'corrected' OR v_eur_status = 'corrected' THEN
    v_overall_status := 'corrected';
  ELSIF v_usd_status = 'updated' OR v_eur_status = 'updated' THEN
    v_overall_status := 'updated';
  ELSE
    v_overall_status := 'unchanged';
  END IF;

  INSERT INTO public.official_rate_sync_state (
    provider_id,
    source_label,
    last_attempt_at,
    last_success_at,
    last_status,
    last_effective_date,
    last_error,
    updated_at
  )
  VALUES (
    v_provider_id,
    v_source_label,
    v_now,
    v_now,
    v_overall_status,
    p_effective_date,
    NULL,
    v_now
  )
  ON CONFLICT (provider_id) DO UPDATE
  SET
    source_label = EXCLUDED.source_label,
    last_attempt_at = EXCLUDED.last_attempt_at,
    last_success_at = EXCLUDED.last_success_at,
    last_status = EXCLUDED.last_status,
    last_effective_date = GREATEST(
      coalesce(public.official_rate_sync_state.last_effective_date, EXCLUDED.last_effective_date),
      EXCLUDED.last_effective_date
    ),
    last_error = NULL,
    updated_at = EXCLUDED.updated_at;

  RETURN jsonb_build_object(
    'status', v_overall_status,
    'bcv_usd', v_usd_status,
    'euro', v_eur_status,
    'inserted_rows', v_inserted_count,
    'effective_date', p_effective_date,
    'synced_at', v_now
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_official_rate_sync_failure(
  p_provider_id text,
  p_source_label text,
  p_error_message text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_caller_role text := coalesce(auth.role(), '');
  v_now timestamptz := now();
  v_provider_id text := NULLIF(btrim(p_provider_id), '');
  v_source_label text := NULLIF(btrim(p_source_label), '');
  v_error text := left(coalesce(NULLIF(btrim(p_error_message), ''), 'Error externo desconocido'), 300);
BEGIN
  IF v_caller_role <> 'service_role' AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'No tienes permisos para registrar fallos de sincronización de tasas oficiales'
      USING ERRCODE = '42501';
  END IF;

  IF v_provider_id IS NULL OR v_source_label IS NULL THEN
    RAISE EXCEPTION 'El proveedor y la etiqueta de fuente son obligatorios';
  END IF;

  INSERT INTO public.official_rate_sync_state (
    provider_id,
    source_label,
    last_attempt_at,
    last_status,
    last_error,
    updated_at
  )
  VALUES (
    v_provider_id,
    v_source_label,
    v_now,
    'error',
    v_error,
    v_now
  )
  ON CONFLICT (provider_id) DO UPDATE
  SET
    source_label = EXCLUDED.source_label,
    last_attempt_at = EXCLUDED.last_attempt_at,
    last_status = 'error',
    last_error = EXCLUDED.last_error,
    updated_at = EXCLUDED.updated_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_official_exchange_rates(text, text, date, timestamptz, numeric, numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_official_exchange_rates(text, text, date, timestamptz, numeric, numeric) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_official_rate_sync_failure(text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_official_rate_sync_failure(text, text, text) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. DEF-QA-07: Auditoría atómica y consistente para `purchase_in` en inventario
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_inventory_movement(
  p_tenant_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_qty numeric,
  p_unit_cost_usd numeric DEFAULT NULL::numeric,
  p_supplier_id uuid DEFAULT NULL::uuid,
  p_notes text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_stock_before numeric(14, 4);
  v_stock_after numeric(14, 4);
  v_qty_delta numeric(14, 4);
  v_movement_id uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');

  -- Validar permisos
  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar movimientos de inventario en este tenant';
  END IF;

  -- Validar tipo de movimiento
  IF p_movement_type IS NULL OR p_movement_type NOT IN (
    'purchase_in',
    'internal_use',
    'waste',
    'adjustment'
  ) THEN
    RAISE EXCEPTION 'Tipo de movimiento no permitido: %', p_movement_type;
  END IF;

  -- Validar cantidad
  IF p_qty IS NULL OR p_qty = 0 THEN
    RAISE EXCEPTION 'La cantidad debe ser distinta de cero';
  END IF;

  -- Evitar costos negativos
  IF p_unit_cost_usd IS NOT NULL AND p_unit_cost_usd < 0 THEN
    RAISE EXCEPTION 'El costo unitario no puede ser negativo';
  END IF;

  -- Validar proveedor dentro del mismo tenant
  IF p_supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.suppliers
    WHERE id = p_supplier_id
      AND tenant_id = p_tenant_id
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'El proveedor no existe, está inactivo o no pertenece a este tenant';
  END IF;

  -- Determinar signo de la cantidad
  IF p_movement_type = 'purchase_in' THEN
    IF p_qty < 0 THEN
      RAISE EXCEPTION 'Una compra debe tener cantidad positiva';
    END IF;

    v_qty_delta := p_qty;

  ELSIF p_movement_type IN ('internal_use', 'waste') THEN
    v_qty_delta := -abs(p_qty);

  ELSE
    v_qty_delta := p_qty;
  END IF;

  -- Bloquear producto para evitar condiciones de carrera
  SELECT stock_qty
  INTO v_stock_before
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este tenant';
  END IF;

  v_stock_after := v_stock_before + v_qty_delta;

  IF v_stock_after < 0 THEN
    RAISE EXCEPTION
      'Stock insuficiente para movimiento de inventario. Stock actual: %, delta solicitado: %',
      v_stock_before,
      v_qty_delta;
  END IF;

  -- Actualizar existencias y costo cuando corresponda
  UPDATE public.products
  SET
    stock_qty = v_stock_after,
    cost_usd = CASE
      WHEN p_movement_type = 'purchase_in'
        AND p_unit_cost_usd IS NOT NULL
      THEN p_unit_cost_usd
      ELSE cost_usd
    END,
    updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  -- Registrar movimiento
  INSERT INTO public.inventory_movements (
    tenant_id,
    product_id,
    supplier_id,
    movement_type,
    qty_delta,
    stock_before,
    stock_after,
    unit_cost_usd,
    reference_type,
    notes,
    created_by
  )
  VALUES (
    p_tenant_id,
    p_product_id,
    p_supplier_id,
    p_movement_type,
    v_qty_delta,
    v_stock_before,
    v_stock_after,
    p_unit_cost_usd,
    'manual',
    p_notes,
    v_actor_id
  )
  RETURNING id INTO v_movement_id;

  -- Registrar auditoría atómica para todos los movimientos manuales relevantes
  -- (incluye `purchase_in`, `internal_use`, `waste` y `adjustment` sin duplicados)
  IF p_movement_type IN ('purchase_in', 'internal_use', 'waste', 'adjustment') THEN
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
      'inventory.' || p_movement_type,
      'product',
      p_product_id,
      jsonb_strip_nulls(
        jsonb_build_object(
          'movement_id', v_movement_id,
          'movement_type', p_movement_type,
          'qty_delta', v_qty_delta,
          'stock_before', v_stock_before,
          'stock_after', v_stock_after,
          'unit_cost_usd', p_unit_cost_usd,
          'supplier_id', p_supplier_id,
          'notes', coalesce(p_notes, '')
        )
      )
    );
  END IF;

  RETURN v_movement_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.register_inventory_movement(uuid, uuid, text, numeric, numeric, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_inventory_movement(uuid, uuid, text, numeric, numeric, uuid, text) TO authenticated;
