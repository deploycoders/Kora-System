-- =============================================================================
-- Kora POS — Migración 00006: Endurecimiento de void/refund y cierre de caja
-- =============================================================================
-- Referencia:
--   docs/audits/security-remediation-plan.md (§2.5)
--   docs/audits/final-migration-readiness-review.md (Auditoría 1 — Opción 1)
--   docs/audits/baseline-adversarial-review.md (ADV-02)
--
-- Propósito:
--   Implementar estrictamente la Opción 1 de la auditoría de lock graph:
--     1. `public.void_delivery_note`:
--        - Conserva el orden de bloqueos `delivery_notes -> products -> tenants`.
--        - Añade comprobación temprana sin bloqueo de fila (MVCC) sobre
--          `public.tenants.is_active = true`.
--        - Ordena el procesamiento de ítems/productos con `ORDER BY product_id`
--          para eliminar deadlocks `void <-> void` sobre `public.products`.
--        - Adquiere `FOR SHARE` sobre `public.tenants` DESPUÉS de procesar
--          `public.products` para serializar contra desactivación concurrente
--          del negocio sin crear ciclos con `create_delivery_note` ni con
--          `register_inventory_movement`/`update_product`/`set_product_active`.
--        - Permite anulaciones correctivas con suscripción vencida o suspendida
--          (sin imponer entitlements).
--     2. `public.register_delivery_note_refund`:
--        - Añade comprobación temprana sin bloqueo de fila (MVCC) sobre
--          `public.tenants.is_active = true` tras validar roles y parámetros.
--        - NO introduce un bloqueo temprano sobre `public.tenants`; conserva el
--          orden actual `delivery_notes (FOR UPDATE) -> INSERT delivery_note_refunds`
--          (donde el trigger `refunds_assign_cash_session` -> `assign_open_cash_session`
--          adquiere `tenants FOR UPDATE`).
--        - Permite devoluciones correctivas con suscripción vencida o suspendida
--          (sin imponer entitlements).
--     3. `public.close_cash_register`:
--        - Verificada sin cambios funcionales: ya exige `tenants.is_active IS TRUE`,
--          valida roles (`owner`/`admin`/`cajero`), propiedad (`opened_by = v_actor_id`
--          para cajeros) y `status = 'open'`, y permite cerrar cajas abiertas con
--          suscripción vencida o suspendida sin entitlements. No se reescribe aquí
--          para minimizar la superficie de cambio.
--
-- Nota explícita de concurrencia (backlog):
--   - NO se modifica `public.create_delivery_note`.
--   - NO se afirma que el sistema quede libre de deadlocks: persiste el riesgo
--     preexistente de deadlock intra-tabla multi-producto (`products(P1) <-> products(P2)`)
--     en `create_delivery_note` (iteración de `p_items` sin `ORDER BY product_id`),
--     registrado como backlog independiente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_note record;
  v_item record;
  v_product record;
BEGIN
  -- Autenticación
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para anular una venta';
  END IF;

  -- Validar motivo
  IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';
  END IF;

  -- Bloquear nota primero para evitar anulaciones concurrentes y preservar el
  -- orden de bloqueos delivery_notes -> products -> tenants.
  SELECT *
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de entrega no encontrada';
  END IF;

  -- Validar permisos antes de exponer el estado del negocio.
  IF NOT public.has_tenant_role(
    v_note.tenant_id,
    ARRAY['owner', 'admin']
  ) THEN
    RAISE EXCEPTION 'Solo owner o admin pueden anular notas de entrega';
  END IF;

  -- Comprobación temprana sin bloqueo de fila (lectura MVCC) para fallo rápido.
  -- No se adquiere lock temprano sobre public.tenants para evitar ciclos con
  -- create_delivery_note (products -> tenants).
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = v_note.tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  IF v_note.status = 'voided' THEN
    RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';
  END IF;

  -- Devolver stock de cada artículo en orden determinista por product_id.
  FOR v_item IN
    SELECT *
    FROM public.delivery_note_items
    WHERE delivery_note_id = v_note.id
      AND tenant_id = v_note.tenant_id
    ORDER BY product_id
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = v_note.tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'No se encontró el producto % para devolver el inventario',
        v_item.product_id;
    END IF;

    UPDATE public.products
    SET
      stock_qty = stock_qty + v_item.qty,
      updated_at = now()
    WHERE id = v_product.id
      AND tenant_id = v_note.tenant_id;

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
      v_note.tenant_id,
      v_product.id,
      'sale_void_in',
      v_item.qty,
      v_product.stock_qty,
      v_product.stock_qty + v_item.qty,
      v_product.cost_usd,
      'delivery_note_void',
      v_note.id,
      'Anulación nota #' || v_note.correlative_number,
      v_actor_id
    );
  END LOOP;

  -- Serialización final contra desactivación concurrente del negocio.
  -- Adquirida después de delivery_notes y products (orden delivery_notes ->
  -- products -> tenants) para no introducir ciclos nuevos.
  PERFORM 1
  FROM public.tenants
  WHERE id = v_note.tenant_id
    AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Anular únicamente los pagos de esta nota y tenant
  UPDATE public.payments
  SET is_voided = true
  WHERE delivery_note_id = v_note.id
    AND tenant_id = v_note.tenant_id
    AND is_voided = false;

  -- No modificar saldos del cliente.
  -- Los créditos y saldos a favor están fuera del alcance actual.

  -- Actualizar estado de la nota
  UPDATE public.delivery_notes
  SET
    status = 'voided',
    void_reason = trim(p_void_reason),
    voided_by = v_actor_id,
    voided_at = now()
  WHERE id = v_note.id
    AND tenant_id = v_note.tenant_id;

  -- Registrar auditoría
  INSERT INTO public.audit_logs (
    tenant_id,
    actor_id,
    action,
    entity_type,
    entity_id,
    metadata
  )
  VALUES (
    v_note.tenant_id,
    v_actor_id,
    'sale.voided',
    'delivery_note',
    v_note.id,
    jsonb_build_object(
      'correlative_number', v_note.correlative_number,
      'total_usd', v_note.total_usd,
      'paid_usd', v_note.paid_usd,
      'change_usd', v_note.change_usd,
      'change_amount_original', v_note.change_amount_original,
      'change_currency', v_note.change_currency,
      'void_reason', trim(p_void_reason)
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_delivery_note(p_delivery_note_id uuid, p_void_reason text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. public.register_delivery_note_refund(...)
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
    'usdt'
  ) THEN
    RAISE EXCEPTION 'Método de devolución no permitido';
  END IF;

  IF NOT (
    (p_method = 'cash_usd' AND p_currency = 'USD')
    OR (p_method = 'cash_bs' AND p_currency = 'BS')
    OR (p_method = 'pago_movil' AND p_currency = 'BS')
    OR (p_method = 'transfer_bs' AND p_currency = 'BS')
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

REVOKE ALL ON FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_delivery_note_refund(p_tenant_id uuid, p_delivery_note_id uuid, p_method text, p_currency text, p_amount_original numeric, p_exchange_rate_used numeric, p_reason text) TO authenticated;
