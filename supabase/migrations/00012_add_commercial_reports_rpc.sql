-- =============================================================================
-- Migration 00012: Basic commercial reports RPC (GAP-02)
-- =============================================================================
-- Adds a read-only SECURITY DEFINER RPC `public.get_commercial_report` that
-- aggregates existing commercial tables strictly scoped by `p_tenant_id` and
-- date range `[p_from, p_to)`:
--   1. Sales totals (completed, voided, refunds, change delivered, cash net inflow).
--   2. Sales grouped by day.
--   3. Payment & refund summary by method and currency (consistent with close_cash_register).
--   4. Top selling products (only completed delivery notes, never double-counting voided sales).
--
-- Also adds a selective index on `delivery_note_refunds (tenant_id, created_at DESC)`
-- to avoid sequential scans on date-filtered reports.
-- Backfill: None required (read-only aggregation over existing tables).
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_delivery_note_refunds_tenant_created
  ON public.delivery_note_refunds (tenant_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.get_commercial_report(
  p_tenant_id uuid,
  p_from timestamptz DEFAULT NULL::timestamptz,
  p_to timestamptz DEFAULT NULL::timestamptz,
  p_top_limit integer DEFAULT 10
)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_from timestamptz := COALESCE(p_from, date_trunc('day', now()) - interval '29 days');
  v_to timestamptz := COALESCE(p_to, now() + interval '1 second');
  v_top_limit integer := LEAST(GREATEST(COALESCE(p_top_limit, 10), 1), 50);

  v_completed_count integer := 0;
  v_voided_count integer := 0;
  v_gross_completed_usd numeric(18,2) := 0;
  v_voided_sales_usd numeric(18,2) := 0;
  v_change_delivered_usd numeric(18,2) := 0;
  v_refunds_count integer := 0;
  v_refunds_usd numeric(18,2) := 0;
  v_payments_collected_usd numeric(18,2) := 0;

  v_sales_by_day jsonb := '[]'::jsonb;
  v_payments_by_method jsonb := '[]'::jsonb;
  v_top_products jsonb := '[]'::jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para consultar reportes';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el negocio para consultar reportes';
  END IF;

  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['owner', 'admin', 'cajero']) THEN
    RAISE EXCEPTION 'No tienes permisos para consultar reportes comerciales';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = p_tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  IF v_from >= v_to THEN
    RAISE EXCEPTION 'El rango de fechas no es válido (inicio debe ser anterior al fin)';
  END IF;

  -- 1. Resumen general de notas de entrega en el período
  SELECT
    COUNT(*) FILTER (WHERE dn.status = 'completed')::integer,
    COUNT(*) FILTER (WHERE dn.status = 'voided')::integer,
    COALESCE(ROUND(SUM(dn.total_usd) FILTER (WHERE dn.status = 'completed'), 2), 0),
    COALESCE(ROUND(SUM(dn.total_usd) FILTER (WHERE dn.status = 'voided'), 2), 0),
    COALESCE(ROUND(SUM(dn.change_usd), 2), 0)
  INTO
    v_completed_count,
    v_voided_count,
    v_gross_completed_usd,
    v_voided_sales_usd,
    v_change_delivered_usd
  FROM public.delivery_notes dn
  WHERE dn.tenant_id = p_tenant_id
    AND dn.created_at >= v_from
    AND dn.created_at < v_to;

  -- 2. Reembolsos en el período
  SELECT
    COUNT(*)::integer,
    COALESCE(ROUND(SUM(r.amount_usd_equivalent), 2), 0)
  INTO
    v_refunds_count,
    v_refunds_usd
  FROM public.delivery_note_refunds r
  WHERE r.tenant_id = p_tenant_id
    AND r.created_at >= v_from
    AND r.created_at < v_to;

  -- 3. Pagos recibidos (sale_payment, coherente con close_cash_register)
  SELECT
    COALESCE(ROUND(SUM(p.amount_usd_equivalent), 2), 0)
  INTO v_payments_collected_usd
  FROM public.payments p
  WHERE p.tenant_id = p_tenant_id
    AND p.payment_kind = 'sale_payment'
    AND p.created_at >= v_from
    AND p.created_at < v_to;

  -- 4. Ventas por día
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'day', to_char(d.day, 'YYYY-MM-DD'),
        'completed_count', d.completed_count,
        'voided_count', d.voided_count,
        'completed_usd', d.completed_usd,
        'voided_usd', d.voided_usd
      )
      ORDER BY d.day ASC
    ),
    '[]'::jsonb
  )
  INTO v_sales_by_day
  FROM (
    SELECT
      (dn.created_at AT TIME ZONE 'UTC')::date AS day,
      COUNT(*) FILTER (WHERE dn.status = 'completed')::integer AS completed_count,
      COUNT(*) FILTER (WHERE dn.status = 'voided')::integer AS voided_count,
      COALESCE(ROUND(SUM(dn.total_usd) FILTER (WHERE dn.status = 'completed'), 2), 0) AS completed_usd,
      COALESCE(ROUND(SUM(dn.total_usd) FILTER (WHERE dn.status = 'voided'), 2), 0) AS voided_usd
    FROM public.delivery_notes dn
    WHERE dn.tenant_id = p_tenant_id
      AND dn.created_at >= v_from
      AND dn.created_at < v_to
    GROUP BY 1
  ) d;

  -- 5. Resumen por método de pago y moneda (sin duplicar pagos ni reembolsos)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'method', m.method,
        'currency', m.currency,
        'payments_count', m.payments_count,
        'collected_original', m.collected_original,
        'collected_usd', m.collected_usd,
        'refunds_count', m.refunds_count,
        'refunded_original', m.refunded_original,
        'refunded_usd', m.refunded_usd,
        'net_original', ROUND(m.collected_original - m.refunded_original, 2),
        'net_usd', ROUND(m.collected_usd - m.refunded_usd, 2)
      )
      ORDER BY m.method ASC, m.currency ASC
    ),
    '[]'::jsonb
  )
  INTO v_payments_by_method
  FROM (
    WITH pay_agg AS (
      SELECT
        p.method,
        p.currency,
        COUNT(*)::integer AS payments_count,
        COALESCE(ROUND(SUM(p.amount_original), 2), 0) AS collected_original,
        COALESCE(ROUND(SUM(p.amount_usd_equivalent), 2), 0) AS collected_usd
      FROM public.payments p
      WHERE p.tenant_id = p_tenant_id
        AND p.payment_kind = 'sale_payment'
        AND p.created_at >= v_from
        AND p.created_at < v_to
      GROUP BY p.method, p.currency
    ),
    ref_agg AS (
      SELECT
        r.method,
        r.currency,
        COUNT(*)::integer AS refunds_count,
        COALESCE(ROUND(SUM(r.amount_original), 2), 0) AS refunded_original,
        COALESCE(ROUND(SUM(r.amount_usd_equivalent), 2), 0) AS refunded_usd
      FROM public.delivery_note_refunds r
      WHERE r.tenant_id = p_tenant_id
        AND r.created_at >= v_from
        AND r.created_at < v_to
      GROUP BY r.method, r.currency
    )
    SELECT
      COALESCE(pa.method, ra.method) AS method,
      COALESCE(pa.currency, ra.currency) AS currency,
      COALESCE(pa.payments_count, 0) AS payments_count,
      COALESCE(pa.collected_original, 0) AS collected_original,
      COALESCE(pa.collected_usd, 0) AS collected_usd,
      COALESCE(ra.refunds_count, 0) AS refunds_count,
      COALESCE(ra.refunded_original, 0) AS refunded_original,
      COALESCE(ra.refunded_usd, 0) AS refunded_usd
    FROM pay_agg pa
    FULL OUTER JOIN ref_agg ra
      ON pa.method = ra.method AND pa.currency = ra.currency
  ) m;

  -- 6. Productos más vendidos (solo ventas completadas)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'product_id', tp.product_id,
        'product_name', tp.product_name,
        'unit', tp.unit,
        'qty_sold', tp.qty_sold,
        'revenue_usd', tp.revenue_usd,
        'sales_count', tp.sales_count
      )
      ORDER BY tp.revenue_usd DESC, tp.qty_sold DESC, tp.product_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_top_products
  FROM (
    SELECT
      dni.product_id,
      MAX(dni.product_name_snapshot) AS product_name,
      MAX(dni.unit_snapshot) AS unit,
      ROUND(SUM(dni.qty), 4) AS qty_sold,
      ROUND(SUM(dni.line_total_usd), 2) AS revenue_usd,
      COUNT(DISTINCT dni.delivery_note_id)::integer AS sales_count
    FROM public.delivery_note_items dni
    INNER JOIN public.delivery_notes dn
      ON dn.id = dni.delivery_note_id
     AND dn.tenant_id = dni.tenant_id
    WHERE dni.tenant_id = p_tenant_id
      AND dn.status = 'completed'
      AND dn.created_at >= v_from
      AND dn.created_at < v_to
    GROUP BY dni.product_id
    ORDER BY revenue_usd DESC, qty_sold DESC, product_name ASC
    LIMIT v_top_limit
  ) tp;

  RETURN jsonb_build_object(
    'period', jsonb_build_object(
      'from', v_from,
      'to', v_to
    ),
    'summary', jsonb_build_object(
      'total_notes_count', v_completed_count + v_voided_count,
      'completed_count', v_completed_count,
      'voided_count', v_voided_count,
      'gross_completed_sales_usd', v_gross_completed_usd,
      'voided_sales_usd', v_voided_sales_usd,
      'refunds_count', v_refunds_count,
      'refunds_usd', v_refunds_usd,
      'payments_collected_usd', v_payments_collected_usd,
      'change_delivered_usd', v_change_delivered_usd,
      'cash_net_inflow_usd', ROUND(v_payments_collected_usd - v_change_delivered_usd - v_refunds_usd, 2)
    ),
    'sales_by_day', v_sales_by_day,
    'payments_by_method', v_payments_by_method,
    'top_products', v_top_products
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_commercial_report(uuid, timestamptz, timestamptz, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_commercial_report(uuid, timestamptz, timestamptz, integer)
  TO authenticated;
