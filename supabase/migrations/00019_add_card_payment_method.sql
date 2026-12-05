-- =============================================================================
-- Migration 00019: Add card payment method support (BS / USD)
-- =============================================================================
-- Versiona exactamente el soporte de pagos con tarjeta ('card') ya aplicado y
-- verificado en STAGING, resolviendo la deriva detectada respecto al repositorio:
--   1. Amplia los 3 CHECK constraints existentes para aceptar 'card' conservando
--      todos los metodos previos ('cash_usd', 'cash_bs', 'pago_movil',
--      'transfer_bs', 'usdt' y 'customer_credit' en payments):
--        - public.payments: payments_method_check
--        - public.delivery_note_refunds: delivery_note_refunds_method_check
--        - public.delivery_note_refunds: delivery_note_refunds_method_currency_check
--   2. Actualiza las 3 funciones RPC con definicion completa extraida de STAGING:
--        - public.create_delivery_note(...)
--        - public.register_delivery_note_refund(...)
--        - public.close_cash_register(...)
--
-- Garantias de seguridad e idempotencia:
--   - No elimina datos ni altera registros historicos.
--   - Solo amplia valores permitidos en CHECK constraints (seguro con datos vivos).
--   - Preserva SECURITY DEFINER, SET search_path TO 'pg_catalog', 'public',
--     todas las validaciones de tenant/caja/stock/pagos/reembolsos/auditoria y
--     los privilegios minimos (REVOKE ALL + GRANT EXECUTE TO authenticated).
--   - Idempotente tanto en STAGING como en PRODUCCION.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ampliacion de CHECK constraints para metodo 'card' (BS / USD)
-- -----------------------------------------------------------------------------
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_method_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_method_check CHECK (
    method = ANY (
      ARRAY[
        'cash_usd'::text,
        'cash_bs'::text,
        'pago_movil'::text,
        'transfer_bs'::text,
        'card'::text,
        'usdt'::text,
        'customer_credit'::text
      ]
    )
  );

ALTER TABLE public.delivery_note_refunds
  DROP CONSTRAINT IF EXISTS delivery_note_refunds_method_check;

ALTER TABLE public.delivery_note_refunds
  ADD CONSTRAINT delivery_note_refunds_method_check CHECK (
    method = ANY (
      ARRAY[
        'cash_usd'::text,
        'cash_bs'::text,
        'pago_movil'::text,
        'transfer_bs'::text,
        'card'::text,
        'usdt'::text
      ]
    )
  );

ALTER TABLE public.delivery_note_refunds
  DROP CONSTRAINT IF EXISTS delivery_note_refunds_method_currency_check;

ALTER TABLE public.delivery_note_refunds
  ADD CONSTRAINT delivery_note_refunds_method_currency_check CHECK (
    (method = 'cash_usd'::text AND currency = 'USD'::text)
    OR (method = 'cash_bs'::text AND currency = 'BS'::text)
    OR (method = 'pago_movil'::text AND currency = 'BS'::text)
    OR (method = 'transfer_bs'::text AND currency = 'BS'::text)
    OR (method = 'card'::text AND currency = ANY (ARRAY['BS'::text, 'USD'::text]))
    OR (method = 'usdt'::text AND currency = 'USDT'::text)
  );

-- -----------------------------------------------------------------------------
-- 2. public.create_delivery_note(...)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_delivery_note(p_tenant_id uuid, p_customer_id uuid DEFAULT NULL::uuid, p_iva_rate numeric DEFAULT 0.00, p_rate_bcv_usd numeric DEFAULT NULL::numeric, p_rate_euro numeric DEFAULT NULL::numeric, p_rate_usdt numeric DEFAULT NULL::numeric, p_notes text DEFAULT NULL::text, p_items jsonb DEFAULT '[]'::jsonb, p_payments jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note_id uuid;
  v_correlative bigint;
  v_item record;
  v_product record;
  v_pay record;

  v_line_total numeric(14,2);
  v_subtotal numeric(14,2) := 0;
  v_iva_amount numeric(14,2) := 0;
  v_total numeric(14,2) := 0;

  v_paid_usd numeric(14,2) := 0;
  v_pay_usd numeric(14,2);

  v_cash_usd numeric(14,2) := 0;
  v_last_cash_usd numeric(14,2) := 0;
  v_electronic_usd numeric(14,2) := 0;

  v_change_usd numeric(14,2) := 0;
  v_change_amount numeric(14,2) := 0;
  v_change_currency text := NULL;
  v_change_rate numeric(18,6) := NULL;

BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'sales');
  -- Autenticación y permisos
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para registrar una venta';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para emitir notas de entrega en este tenant';
  END IF;

  -- Validar IVA
  IF p_iva_rate IS NULL OR p_iva_rate < 0 OR p_iva_rate > 100 THEN
    RAISE EXCEPTION 'El porcentaje de IVA debe estar entre 0 y 100';
  END IF;

  -- Validar tasas
  IF (p_rate_bcv_usd IS NOT NULL AND p_rate_bcv_usd <= 0)
     OR (p_rate_euro IS NOT NULL AND p_rate_euro <= 0)
     OR (p_rate_usdt IS NOT NULL AND p_rate_usdt <= 0) THEN
    RAISE EXCEPTION 'Las tasas de cambio deben ser mayores a cero';
  END IF;

  -- Validar productos
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'La nota de entrega debe incluir al menos un producto';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS elem
    WHERE jsonb_typeof(elem) IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'Cada ítem de venta debe ser un objeto válido';
  END IF;

  IF EXISTS (
    SELECT elem ->> 'product_id'
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY elem ->> 'product_id'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'No se permiten productos duplicados en una misma venta';
  END IF;

  -- Validar pagos
  IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La estructura de pagos debe ser un array';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_payments) AS elem
    WHERE jsonb_typeof(elem) IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'Cada pago debe ser un objeto válido';
  END IF;

  -- Validar cliente (opcional, incluso si está inactivo)
  IF p_customer_id IS NOT NULL THEN
    PERFORM 1
    FROM public.customers
    WHERE id = p_customer_id
      AND tenant_id = p_tenant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El cliente no pertenece a este tenant';
    END IF;
  END IF;

  -- Calcular subtotal y validar stock
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      (elem ->> 'qty')::numeric(14,4) AS qty,
      CASE
        WHEN elem ? 'unit_price_usd'
          AND (elem ->> 'unit_price_usd') <> ''
        THEN (elem ->> 'unit_price_usd')::numeric(14,4)
        ELSE NULL
      END AS custom_price
    FROM jsonb_array_elements(p_items) AS elem
  LOOP
    IF v_item.product_id IS NULL THEN
      RAISE EXCEPTION 'Cada ítem debe incluir un product_id válido';
    END IF;

    IF v_item.qty IS NULL OR v_item.qty <= 0 THEN
      RAISE EXCEPTION 'Cantidad inválida en ítem de venta';
    END IF;

    IF v_item.custom_price IS NOT NULL AND v_item.custom_price < 0 THEN
      RAISE EXCEPTION 'El precio personalizado no puede ser negativo';
    END IF;

    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Producto % no encontrado o inactivo', v_item.product_id;
    END IF;

    IF v_product.stock_qty < v_item.qty THEN
      RAISE EXCEPTION
        'Stock insuficiente para "%". Disponible: %, Solicitado: %',
        v_product.name,
        v_product.stock_qty,
        v_item.qty;
    END IF;

    v_line_total := round(
      v_item.qty * coalesce(v_item.custom_price, v_product.price_usd),
      2
    );

    v_subtotal := v_subtotal + v_line_total;
  END LOOP;

  v_iva_amount := round(v_subtotal * (p_iva_rate / 100.0), 2);
  v_total := round(v_subtotal + v_iva_amount, 2);

  -- Calcular pagos en orden de registro
  FOR v_pay IN
    SELECT
      elem ->> 'method' AS method,
      elem ->> 'currency' AS currency,
      (elem ->> 'amount_original')::numeric(14,4) AS amount_original,
      coalesce(
        nullif(elem ->> 'exchange_rate_used', '')::numeric(18,6),
        CASE
          WHEN elem ->> 'currency' IN ('USD', 'USDT') THEN 1
          ELSE NULL
        END
      ) AS rate_used,
      nullif(elem ->> 'reference_code', '') AS reference_code
    FROM jsonb_array_elements(p_payments)
      WITH ORDINALITY AS p(elem, ordinality)
    ORDER BY ordinality
  LOOP
    IF v_pay.method IS NULL OR v_pay.method NOT IN (
      'cash_usd',
      'cash_bs',
      'pago_movil',
      'transfer_bs',
      'card',
      'usdt'
    ) THEN
      RAISE EXCEPTION 'Método de pago no permitido: %', v_pay.method;
    END IF;

    IF v_pay.currency IS NULL OR v_pay.currency NOT IN ('USD', 'BS', 'USDT') THEN
      RAISE EXCEPTION 'Moneda de pago no soportada: %', v_pay.currency;
    END IF;

    IF NOT (
      (v_pay.method = 'cash_usd' AND v_pay.currency = 'USD')
      OR (v_pay.method = 'cash_bs' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'pago_movil' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'transfer_bs' AND v_pay.currency = 'BS')
      OR (v_pay.method = 'card' AND v_pay.currency IN ('BS', 'USD'))
      OR (v_pay.method = 'usdt' AND v_pay.currency = 'USDT')
    ) THEN
      RAISE EXCEPTION
        'La moneda % no corresponde al método de pago %',
        v_pay.currency,
        v_pay.method;
    END IF;

    IF v_pay.amount_original IS NULL OR v_pay.amount_original <= 0 THEN
      RAISE EXCEPTION 'Monto de pago inválido';
    END IF;

    IF v_pay.rate_used IS NULL OR v_pay.rate_used <= 0 THEN
      RAISE EXCEPTION 'La tasa del pago debe ser mayor a cero';
    END IF;

    IF v_pay.currency IN ('USD', 'USDT') THEN
      v_pay_usd := round(v_pay.amount_original, 2);
    ELSE
      v_pay_usd := round(v_pay.amount_original / v_pay.rate_used, 2);
    END IF;

    IF v_pay_usd <= 0 THEN
      RAISE EXCEPTION 'El equivalente en USD del pago debe ser mayor a cero';
    END IF;

    v_paid_usd := v_paid_usd + v_pay_usd;

    IF v_pay.method IN ('cash_usd', 'cash_bs') THEN
      v_cash_usd := v_cash_usd + v_pay_usd;

      -- Guardar el último pago en efectivo individualmente.
      v_last_cash_usd := v_pay_usd;
      v_change_currency := v_pay.currency;
      v_change_rate := v_pay.rate_used;
    ELSE
      v_electronic_usd := v_electronic_usd + v_pay_usd;
    END IF;
  END LOOP;

  v_paid_usd := round(v_paid_usd, 2);
  v_cash_usd := round(v_cash_usd, 2);
  v_last_cash_usd := round(v_last_cash_usd, 2);
  v_electronic_usd := round(v_electronic_usd, 2);

  -- Los pagos electrónicos no pueden generar cambio.
  IF v_electronic_usd > v_total THEN
    RAISE EXCEPTION
      'Los pagos electrónicos superan el total de la venta. No se puede devolver cambio desde un pago electrónico';
  END IF;

  -- Exigir pago completo.
  IF v_paid_usd < v_total THEN
    RAISE EXCEPTION
      'Pago insuficiente. Total: % USD. Recibido: % USD',
      v_total,
      v_paid_usd;
  END IF;

  -- Calcular cambio.
  v_change_usd := round(v_paid_usd - v_total, 2);

  IF v_change_usd > 0 THEN

    -- Validar que el último pago en efectivo cubra
    -- individualmente el importe completo del cambio.
    IF v_cash_usd < v_change_usd
       OR v_last_cash_usd < v_change_usd
       OR v_change_currency IS NULL THEN
      RAISE EXCEPTION
        'El último pago en efectivo no es suficiente para entregar el cambio en su misma moneda';
    END IF;

    IF v_change_currency = 'USD' THEN
      v_change_amount := v_change_usd;
    ELSE
      v_change_amount := round(v_change_usd * v_change_rate, 2);
    END IF;

    IF v_change_amount <= 0 THEN
      RAISE EXCEPTION 'El importe físico del cambio debe ser mayor a cero';
    END IF;

  ELSE
    v_change_currency := NULL;
    v_change_rate := NULL;
    v_change_amount := 0;
  END IF;

  -- Obtener correlativo
  v_correlative := public.next_delivery_note_number(p_tenant_id);

  -- Crear nota de entrega
  INSERT INTO public.delivery_notes (
    tenant_id,
    correlative_number,
    customer_id,
    status,
    iva_rate,
    subtotal_usd,
    iva_usd,
    total_usd,
    paid_usd,
    credit_added_usd,
    overpayment_added_usd,
    change_usd,
    change_amount_original,
    change_currency,
    change_exchange_rate_used,
    rate_bcv_usd,
    rate_euro,
    rate_usdt,
    notes,
    created_by
  )
  VALUES (
    p_tenant_id,
    v_correlative,
    p_customer_id,
    'completed',
    p_iva_rate,
    v_subtotal,
    v_iva_amount,
    v_total,
    v_paid_usd,
    0,
    0,
    v_change_usd,
    v_change_amount,
    v_change_currency,
    v_change_rate,
    p_rate_bcv_usd,
    p_rate_euro,
    p_rate_usdt,
    p_notes,
    v_actor_id
  )
  RETURNING id INTO v_note_id;

  -- Insertar ítems y descontar inventario
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      (elem ->> 'qty')::numeric(14,4) AS qty,
      CASE
        WHEN elem ? 'unit_price_usd'
          AND (elem ->> 'unit_price_usd') <> ''
        THEN (elem ->> 'unit_price_usd')::numeric(14,4)
        ELSE NULL
      END AS custom_price
    FROM jsonb_array_elements(p_items) AS elem
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se pudo recuperar el producto de la venta';
    END IF;

    v_line_total := round(
      v_item.qty * coalesce(v_item.custom_price, v_product.price_usd),
      2
    );

    INSERT INTO public.delivery_note_items (
      tenant_id,
      delivery_note_id,
      product_id,
      qty,
      unit_price_usd,
      line_total_usd
    )
    VALUES (
      p_tenant_id,
      v_note_id,
      v_item.product_id,
      v_item.qty,
      coalesce(v_item.custom_price, v_product.price_usd),
      v_line_total
    );

    UPDATE public.products
    SET
      stock_qty = stock_qty - v_item.qty,
      updated_at = now()
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      qty_delta,
      stock_before,
      stock_after,
      unit_cost_usd,
      reference_type,
      reference_id,
      notes,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_item.product_id,
      'sale_out',
      -v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty - v_item.qty,
      v_product.cost_usd,
      'delivery_note',
      v_note_id,
      'Nota de entrega #' || v_correlative,
      v_actor_id
    );
  END LOOP;

  -- Registrar pagos
  FOR v_pay IN
    SELECT
      elem ->> 'method' AS method,
      elem ->> 'currency' AS currency,
      (elem ->> 'amount_original')::numeric(14,4) AS amount_original,
      coalesce(
        nullif(elem ->> 'exchange_rate_used', '')::numeric(18,6),
        CASE
          WHEN elem ->> 'currency' IN ('USD', 'USDT') THEN 1
          ELSE NULL
        END
      ) AS rate_used,
      nullif(elem ->> 'reference_code', '') AS reference_code
    FROM jsonb_array_elements(p_payments)
      WITH ORDINALITY AS p(elem, ordinality)
    ORDER BY ordinality
  LOOP
    IF v_pay.currency IN ('USD', 'USDT') THEN
      v_pay_usd := round(v_pay.amount_original, 2);
    ELSE
      v_pay_usd := round(v_pay.amount_original / v_pay.rate_used, 2);
    END IF;

    INSERT INTO public.payments (
      tenant_id,
      delivery_note_id,
      customer_id,
      payment_kind,
      method,
      currency,
      amount_original,
      exchange_rate_used,
      amount_usd_equivalent,
      reference_code,
      created_by
    )
    VALUES (
      p_tenant_id,
      v_note_id,
      p_customer_id,
      'sale_payment',
      v_pay.method,
      v_pay.currency,
      v_pay.amount_original,
      v_pay.rate_used,
      v_pay_usd,
      v_pay.reference_code,
      v_actor_id
    );
  END LOOP;

  -- Auditoría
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
    'sale.created',
    'delivery_note',
    v_note_id,
    jsonb_build_object(
      'correlative_number', v_correlative,
      'total_usd', v_total,
      'paid_usd', v_paid_usd,
      'cash_usd', v_cash_usd,
      'last_cash_usd', v_last_cash_usd,
      'electronic_usd', v_electronic_usd,
      'change_usd', v_change_usd,
      'change_amount_original', v_change_amount,
      'change_currency', v_change_currency,
      'change_exchange_rate_used', v_change_rate
    )
  );

  RETURN v_note_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_delivery_note(
  uuid,
  uuid,
  numeric,
  numeric,
  numeric,
  numeric,
  text,
  jsonb,
  jsonb
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.create_delivery_note(
  uuid,
  uuid,
  numeric,
  numeric,
  numeric,
  numeric,
  text,
  jsonb,
  jsonb
) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. public.register_delivery_note_refund(...)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_refund_id uuid;
  v_amount_usd numeric(14,2);
  v_previous_refunds numeric(14,2);
  v_refundable_total numeric(14,2);
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para registrar devoluciones';
  END IF;

  IF p_method NOT IN (
    'cash_usd',
    'cash_bs',
    'pago_movil',
    'transfer_bs',
    'card',
    'usdt'
  ) THEN
    RAISE EXCEPTION 'Método de devolución no permitido';
  END IF;

  IF NOT (
    (p_method = 'cash_usd' AND p_currency = 'USD')
    OR (p_method = 'cash_bs' AND p_currency = 'BS')
    OR (p_method = 'pago_movil' AND p_currency = 'BS')
    OR (p_method = 'transfer_bs' AND p_currency = 'BS')
    OR (p_method = 'card' AND p_currency IN ('BS', 'USD'))
    OR (p_method = 'usdt' AND p_currency = 'USDT')
  ) THEN
    RAISE EXCEPTION 'La moneda no corresponde al método de devolución';
  END IF;

  IF p_amount_original IS NULL OR p_amount_original <= 0 THEN
    RAISE EXCEPTION 'El importe debe ser mayor a cero';
  END IF;

  IF p_exchange_rate_used IS NULL OR p_exchange_rate_used <= 0 THEN
    RAISE EXCEPTION 'La tasa debe ser mayor a cero';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo válido';
  END IF;

  -- Comprobación temprana sin bloqueo de fila (lectura MVCC) para fallo rápido.
  -- NO se adquiere lock temprano sobre public.tenants para conservar el orden
  -- actual delivery_notes (FOR UPDATE) -> tenants (FOR UPDATE vía trigger
  -- refunds_assign_cash_session -> assign_open_cash_session).
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = p_tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Bloquear la venta para evitar devoluciones concurrentes.
  SELECT
    id,
    status,
    total_usd,
    paid_usd,
    change_usd
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La nota de entrega no existe en este tenant';
  END IF;

  IF v_note.status <> 'voided' THEN
    RAISE EXCEPTION 'Solo se pueden devolver ventas anuladas';
  END IF;

  -- Calcular equivalente en USD.
  IF p_currency IN ('USD', 'USDT') THEN
    v_amount_usd := round(p_amount_original, 2);
  ELSE
    v_amount_usd := round(
      p_amount_original / p_exchange_rate_used,
      2
    );
  END IF;

  IF v_amount_usd <= 0 THEN
    RAISE EXCEPTION 'El equivalente en USD debe ser mayor a cero';
  END IF;

  -- Importe neto efectivamente recibido por la venta.
  v_refundable_total := round(
    least(
      v_note.total_usd,
      v_note.paid_usd - v_note.change_usd
    ),
    2
  );

  SELECT coalesce(sum(amount_usd_equivalent), 0)
  INTO v_previous_refunds
  FROM public.delivery_note_refunds
  WHERE tenant_id = p_tenant_id
    AND delivery_note_id = p_delivery_note_id;

  IF round(v_previous_refunds + v_amount_usd, 2) > v_refundable_total THEN
    RAISE EXCEPTION
      'La devolución supera el importe pendiente de devolver. Máximo disponible: % USD',
      round(v_refundable_total - v_previous_refunds, 2);
  END IF;

  -- Registrar devolución (dispara trigger refunds_assign_cash_session ->
  -- assign_open_cash_session, que bloquea public.tenants FOR UPDATE y exige
  -- is_active = true y sesión de caja abierta).
  INSERT INTO public.delivery_note_refunds (
    tenant_id,
    delivery_note_id,
    method,
    currency,
    amount_original,
    exchange_rate_used,
    amount_usd_equivalent,
    reason,
    created_by
  )
  VALUES (
    p_tenant_id,
    p_delivery_note_id,
    p_method,
    p_currency,
    p_amount_original,
    p_exchange_rate_used,
    v_amount_usd,
    trim(p_reason),
    v_actor_id
  )
  RETURNING id INTO v_refund_id;

  -- Auditoría.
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
    'sale.refund_registered',
    'delivery_note_refund',
    v_refund_id,
    jsonb_build_object(
      'delivery_note_id', p_delivery_note_id,
      'method', p_method,
      'currency', p_currency,
      'amount_original', p_amount_original,
      'amount_usd_equivalent', v_amount_usd,
      'reason', trim(p_reason)
    )
  );

  RETURN v_refund_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.register_delivery_note_refund(
  uuid,
  uuid,
  text,
  text,
  numeric,
  numeric,
  text
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.register_delivery_note_refund(
  uuid,
  uuid,
  text,
  text,
  numeric,
  numeric,
  text
) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. public.close_cash_register(...)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.close_cash_register(p_tenant_id uuid, p_session_id uuid, p_counted_summary jsonb, p_closing_rate_bcv_usd numeric, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_tenant_active boolean;
  v_session public.cash_register_sessions%ROWTYPE;

  v_pay_cash_usd numeric(18,2) := 0;
  v_pay_cash_bs numeric(18,2) := 0;
  v_pay_pago_movil numeric(18,2) := 0;
  v_pay_transfer_bs numeric(18,2) := 0;
  v_pay_usdt numeric(18,2) := 0;
  v_pay_card_usd numeric(18,2) := 0;
  v_pay_card_bs numeric(18,2) := 0;

  v_refund_cash_usd numeric(18,2) := 0;
  v_refund_cash_bs numeric(18,2) := 0;
  v_refund_pago_movil numeric(18,2) := 0;
  v_refund_transfer_bs numeric(18,2) := 0;
  v_refund_usdt numeric(18,2) := 0;
  v_refund_card_usd numeric(18,2) := 0;
  v_refund_card_bs numeric(18,2) := 0;

  v_change_usd numeric(18,2) := 0;
  v_change_bs numeric(18,2) := 0;

  v_expected_cash_usd numeric(18,2);
  v_expected_cash_bs numeric(18,2);
  v_expected_pago_movil numeric(18,2);
  v_expected_transfer_bs numeric(18,2);
  v_expected_usdt numeric(18,2);
  v_expected_card_usd numeric(18,2);
  v_expected_card_bs numeric(18,2);

  v_counted_cash_usd numeric(18,2);
  v_counted_cash_bs numeric(18,2);
  v_counted_pago_movil numeric(18,2);
  v_counted_transfer_bs numeric(18,2);
  v_counted_usdt numeric(18,2);
  v_counted_card_usd numeric(18,2);
  v_counted_card_bs numeric(18,2);

  v_expected_summary jsonb;
  v_counted_summary jsonb;
  v_diff_summary jsonb;

  v_total_expected_usd numeric(18,2);
  v_total_counted_usd numeric(18,2);
  v_total_diff_usd numeric(18,2);

  v_closed_at timestamptz := now();
  v_closure_id uuid;
BEGIN
  -- Autenticación y permisos generales.
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para cerrar la caja.';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'cajero']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para cerrar esta caja.';
  END IF;

  -- Validar tasa de cierre.
  IF p_closing_rate_bcv_usd IS NULL
     OR p_closing_rate_bcv_usd <= 0 THEN
    RAISE EXCEPTION 'La tasa BCV de cierre debe ser mayor que cero.';
  END IF;

  -- Validar estructura del conteo enviado.
  IF p_counted_summary IS NULL
     OR jsonb_typeof(p_counted_summary) <> 'object'
     OR (
  CASE
    WHEN jsonb_typeof(p_counted_summary) = 'object'
    THEN (
      SELECT count(*)
      FROM jsonb_object_keys(p_counted_summary)
    ) NOT IN (5, 7)
    ELSE TRUE
  END
)
OR NOT (
       p_counted_summary ?& ARRAY[
         'cash_usd',
         'cash_bs',
         'pago_movil_bs',
         'transfer_bs',
         'usdt'
       ]
     ) THEN
    RAISE EXCEPTION
      'El conteo debe incluir los cinco canales existentes y, opcionalmente, ambos canales de tarjeta.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_counted_summary) AS entry(key)
    WHERE entry.key NOT IN (
      'cash_usd',
      'cash_bs',
      'pago_movil_bs',
      'transfer_bs',
      'usdt',
      'card_usd',
      'card_bs'
    )
  ) THEN
    RAISE EXCEPTION 'El conteo contiene canales no permitidos.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_each(p_counted_summary) AS entry(key, value)
    WHERE CASE
      WHEN jsonb_typeof(entry.value) = 'number'
        THEN entry.value::text::numeric < 0
      ELSE true
    END
  ) THEN
    RAISE EXCEPTION
      'Todos los importes contados deben ser números mayores o iguales a cero.';
  END IF;

  -- Bloquear primero el tenant.
  -- Esto serializa el cierre con ventas, reembolsos y aperturas.
  SELECT t.is_active
  INTO v_tenant_active
  FROM public.tenants t
  WHERE t.id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND OR v_tenant_active IS NOT TRUE THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo.';
  END IF;

  -- Bloquear la sesión.
  SELECT *
  INTO v_session
  FROM public.cash_register_sessions s
  WHERE s.id = p_session_id
    AND s.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La sesión de caja no existe para este negocio.';
  END IF;

  IF v_session.status <> 'open' THEN
    RAISE EXCEPTION 'Esta sesión de caja ya está cerrada.';
  END IF;

  -- El cajero que abrió puede cerrar su sesión.
  -- Owner y admin también pueden hacerlo.
  IF v_session.opened_by <> v_actor_id
     AND NOT public.has_tenant_role(
       p_tenant_id,
       ARRAY['owner', 'admin']
     ) THEN
    RAISE EXCEPTION
      'Solo quien abrió la sesión, un propietario o un administrador puede cerrarla.';
  END IF;

  -- Pagos recibidos durante esta sesión.
  -- Se incluyen aunque la venta haya sido anulada posteriormente:
  -- el dinero sí ingresó originalmente.
  SELECT
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'cash_usd' AND p.currency = 'USD'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'cash_bs' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'pago_movil' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'transfer_bs' AND p.currency = 'BS'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'usdt' AND p.currency = 'USDT'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'card' AND p.currency = 'USD'
    ), 0),
    COALESCE(SUM(p.amount_original) FILTER (
      WHERE p.method = 'card' AND p.currency = 'BS'
    ), 0)
  INTO
    v_pay_cash_usd,
    v_pay_cash_bs,
    v_pay_pago_movil,
    v_pay_transfer_bs,
    v_pay_usdt,
    v_pay_card_usd,
    v_pay_card_bs
  FROM public.payments p
  WHERE p.tenant_id = p_tenant_id
    AND p.session_id = p_session_id
    AND p.payment_kind = 'sale_payment';

  -- Cambio entregado durante las ventas de esta sesión.
  SELECT
    COALESCE(SUM(dn.change_amount_original) FILTER (
      WHERE dn.change_currency = 'USD'
    ), 0),
    COALESCE(SUM(dn.change_amount_original) FILTER (
      WHERE dn.change_currency = 'BS'
    ), 0)
  INTO
    v_change_usd,
    v_change_bs
  FROM public.delivery_notes dn
  WHERE dn.tenant_id = p_tenant_id
    AND dn.session_id = p_session_id;

  -- Reembolsos entregados físicamente durante esta sesión.
  SELECT
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'cash_usd' AND r.currency = 'USD'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'cash_bs' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'pago_movil' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'transfer_bs' AND r.currency = 'BS'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'usdt' AND r.currency = 'USDT'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'card' AND r.currency = 'USD'
    ), 0),
    COALESCE(SUM(r.amount_original) FILTER (
      WHERE r.method = 'card' AND r.currency = 'BS'
    ), 0)
  INTO
    v_refund_cash_usd,
    v_refund_cash_bs,
    v_refund_pago_movil,
    v_refund_transfer_bs,
    v_refund_usdt,
    v_refund_card_usd,
    v_refund_card_bs
  FROM public.delivery_note_refunds r
  WHERE r.tenant_id = p_tenant_id
    AND r.session_id = p_session_id;

  -- Saldos esperados por canal.
  v_expected_cash_usd :=
    v_session.opening_cash_usd
    + v_pay_cash_usd
    - v_change_usd
    - v_refund_cash_usd;

  v_expected_cash_bs :=
    v_session.opening_cash_bs
    + v_pay_cash_bs
    - v_change_bs
    - v_refund_cash_bs;

  v_expected_pago_movil :=
    v_pay_pago_movil - v_refund_pago_movil;

  v_expected_transfer_bs :=
    v_pay_transfer_bs - v_refund_transfer_bs;

  v_expected_usdt :=
    v_pay_usdt - v_refund_usdt;

  v_expected_card_usd :=
    v_pay_card_usd - v_refund_card_usd;

  v_expected_card_bs :=
    v_pay_card_bs - v_refund_card_bs;

  -- Importes contados por el cajero.
  v_counted_cash_usd :=
    (p_counted_summary ->> 'cash_usd')::numeric;

  v_counted_cash_bs :=
    (p_counted_summary ->> 'cash_bs')::numeric;

  v_counted_pago_movil :=
    (p_counted_summary ->> 'pago_movil_bs')::numeric;

  v_counted_transfer_bs :=
    (p_counted_summary ->> 'transfer_bs')::numeric;

  v_counted_usdt :=
    (p_counted_summary ->> 'usdt')::numeric;

  v_counted_card_usd :=
    COALESCE((p_counted_summary ->> 'card_usd')::numeric, 0);

  v_counted_card_bs :=
    COALESCE((p_counted_summary ->> 'card_bs')::numeric, 0);

  -- Resúmenes en sus monedas originales.
  v_expected_summary := jsonb_build_object(
    'cash_usd', v_expected_cash_usd,
    'cash_bs', v_expected_cash_bs,
    'pago_movil_bs', v_expected_pago_movil,
    'transfer_bs', v_expected_transfer_bs,
    'usdt', v_expected_usdt,
    'card_usd', v_expected_card_usd,
    'card_bs', v_expected_card_bs
  );

  v_counted_summary := jsonb_build_object(
    'cash_usd', v_counted_cash_usd,
    'cash_bs', v_counted_cash_bs,
    'pago_movil_bs', v_counted_pago_movil,
    'transfer_bs', v_counted_transfer_bs,
    'usdt', v_counted_usdt,
    'card_usd', v_counted_card_usd,
    'card_bs', v_counted_card_bs
  );

  -- Diferencia positiva = sobrante.
  -- Diferencia negativa = faltante.
  v_diff_summary := jsonb_build_object(
    'cash_usd', v_counted_cash_usd - v_expected_cash_usd,
    'cash_bs', v_counted_cash_bs - v_expected_cash_bs,
    'pago_movil_bs', v_counted_pago_movil - v_expected_pago_movil,
    'transfer_bs', v_counted_transfer_bs - v_expected_transfer_bs,
    'usdt', v_counted_usdt - v_expected_usdt,
    'card_usd', v_counted_card_usd - v_expected_card_usd,
    'card_bs', v_counted_card_bs - v_expected_card_bs
  );

  -- Total esperado en USD usando equivalencias históricas.
  -- La apertura en Bs usa su tasa original.
  SELECT
    COALESCE(SUM(p.amount_usd_equivalent), 0)
  INTO v_total_expected_usd
  FROM public.payments p
  WHERE p.tenant_id = p_tenant_id
    AND p.session_id = p_session_id
    AND p.payment_kind = 'sale_payment';

 v_total_expected_usd :=
    v_session.opening_cash_usd
    + (
      v_session.opening_cash_bs
      / v_session.opening_rate_bcv_usd
    )
    + v_total_expected_usd
    - COALESCE((
      SELECT SUM(dn.change_usd)
      FROM public.delivery_notes dn
      WHERE dn.tenant_id = p_tenant_id
        AND dn.session_id = p_session_id
    ), 0)
    - COALESCE((
      SELECT SUM(r.amount_usd_equivalent)
      FROM public.delivery_note_refunds r
      WHERE r.tenant_id = p_tenant_id
        AND r.session_id = p_session_id
    ), 0);

  v_total_expected_usd :=
    ROUND(v_total_expected_usd, 2);

  -- Total contado convertido con la tasa BCV del cierre.
  v_total_counted_usd := ROUND(
    v_counted_cash_usd
    + v_counted_card_usd
    + (
      v_counted_cash_bs
      + v_counted_pago_movil
      + v_counted_transfer_bs
      + v_counted_card_bs
    ) / p_closing_rate_bcv_usd
    + v_counted_usdt,
    2
  );

  v_total_diff_usd := ROUND(
    v_total_counted_usd - v_total_expected_usd,
    2
  );

  -- Registrar el cierre.
  INSERT INTO public.cash_closures (
    tenant_id,
    session_id,
    period_start,
    period_end,
    expected_summary,
    counted_summary,
    diff_summary,
    total_expected_usd,
    total_counted_usd,
    total_diff_usd,
    closing_rate_bcv_usd,
    notes,
    closed_by,
    created_at
  )
  VALUES (
    p_tenant_id,
    p_session_id,
    v_session.opened_at,
    v_closed_at,
    v_expected_summary,
    v_counted_summary,
    v_diff_summary,
    v_total_expected_usd,
    v_total_counted_usd,
    v_total_diff_usd,
    p_closing_rate_bcv_usd,
    NULLIF(BTRIM(p_notes), ''),
    v_actor_id,
    v_closed_at
  )
  RETURNING id INTO v_closure_id;

  -- Marcar la sesión como cerrada.
  UPDATE public.cash_register_sessions
  SET
    status = 'closed',
    closed_by = v_actor_id,
    closed_at = v_closed_at
  WHERE id = p_session_id
    AND tenant_id = p_tenant_id;

  -- Auditoría.
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata,
    created_at
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    'cash_register_closed',
    'cash_register_session',
    p_session_id,
    jsonb_build_object(
      'closure_id', v_closure_id,
      'expected_summary', v_expected_summary,
      'counted_summary', v_counted_summary,
      'diff_summary', v_diff_summary,
      'total_expected_usd', v_total_expected_usd,
      'total_counted_usd', v_total_counted_usd,
      'total_diff_usd', v_total_diff_usd,
      'closing_rate_bcv_usd', p_closing_rate_bcv_usd
    ),
    v_closed_at
  );

  RETURN v_closure_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.close_cash_register(
  uuid,
  uuid,
  jsonb,
  numeric,
  text
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.close_cash_register(
  uuid,
  uuid,
  jsonb,
  numeric,
  text
) TO authenticated;
