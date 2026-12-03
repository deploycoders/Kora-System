-- =============================================================================
-- Migration 00010: Add explicit tenant scope (p_tenant_id) to void_delivery_note
-- =============================================================================
-- Remediates ISO-01 (cross-tenant context confusion for multi-tenant admins)
-- and ISO-02 (pre-authorization row lock / UUID existence oracle).
--
-- Scope:
--   1. Drop the legacy 2-argument overload public.void_delivery_note(uuid, text)
--      so PostgREST does not retain an unscoped overload.
--   2. Create public.void_delivery_note(p_tenant_id uuid, p_delivery_note_id uuid,
--      p_void_reason text) validating auth.uid(), owner/admin role on p_tenant_id,
--      and early MVCC tenant active state BEFORE locking delivery_notes by both
--      (id, tenant_id).
--   3. Preserve the exact 00006 lock ordering:
--      delivery_notes (FOR UPDATE) -> products (FOR UPDATE, ORDER BY product_id)
--      -> tenants (FOR SHARE), without assert_tenant_feature_access so corrective
--      voids remain allowed while a subscription is expired/suspended and the
--      tenant is still active.
--   4. Revoke EXECUTE from PUBLIC, anon, authenticated, service_role and grant
--      EXECUTE exclusively to authenticated.
-- =============================================================================

DROP FUNCTION IF EXISTS public.void_delivery_note(uuid, text);

CREATE OR REPLACE FUNCTION public.void_delivery_note(
  p_tenant_id uuid,
  p_delivery_note_id uuid,
  p_void_reason text
)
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

  -- Validar parámetros obligatorios
  IF p_tenant_id IS NULL OR p_delivery_note_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar el negocio y la nota de entrega';
  END IF;

  -- Validar motivo
  IF p_void_reason IS NULL OR length(trim(p_void_reason)) < 3 THEN
    RAISE EXCEPTION 'Debes indicar un motivo de anulación válido';
  END IF;

  -- Validar permisos sobre p_tenant_id antes de tocar delivery_notes
  -- (cierra ISO-01 e ISO-02: ningún usuario no autorizado adquiere locks ni
  -- recibe oráculo de existencia de UUIDs ajenos).
  IF NOT public.has_tenant_role(
    p_tenant_id,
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
    WHERE t.id = p_tenant_id
      AND t.is_active = true
  ) THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Bloquear nota exigiendo coincidencia exacta de (id, tenant_id) para evitar
  -- anulaciones concurrentes y preservar el orden de bloqueos
  -- delivery_notes -> products -> tenants.
  SELECT *
  INTO v_note
  FROM public.delivery_notes
  WHERE id = p_delivery_note_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de entrega no encontrada en este negocio';
  END IF;

  IF v_note.status = 'voided' THEN
    RAISE EXCEPTION 'Esta nota de entrega ya se encuentra anulada';
  END IF;

  -- Devolver stock de cada artículo en orden determinista por product_id.
  FOR v_item IN
    SELECT *
    FROM public.delivery_note_items
    WHERE delivery_note_id = v_note.id
      AND tenant_id = p_tenant_id
    ORDER BY product_id
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id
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
  WHERE id = p_tenant_id
    AND is_active = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El negocio no existe o está inactivo';
  END IF;

  -- Anular únicamente los pagos de esta nota y tenant
  UPDATE public.payments
  SET is_voided = true
  WHERE delivery_note_id = v_note.id
    AND tenant_id = p_tenant_id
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
    AND tenant_id = p_tenant_id;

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
    p_tenant_id,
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

REVOKE ALL ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_delivery_note(uuid, uuid, text)
  TO authenticated;
