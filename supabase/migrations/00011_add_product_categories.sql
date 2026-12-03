-- =============================================================================
-- Migration 00011: Product categories per tenant (GAP-01)
-- =============================================================================
-- Adds tenant-isolated product categories (`public.product_categories`),
-- a nullable tenant-scoped composite FK on `public.products (tenant_id, category_id)`,
-- RLS (SELECT TO authenticated), minimal grants, CRUD RPCs, and optional
-- `p_category_id` support in `create_product` and `update_product`.
--
-- Backfill: None required. Existing products keep `category_id = NULL`
-- ("Sin categoría") without breaking existing records or sales history.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(btrim(name)) <= 80),
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_categories_tenant_id_id_key UNIQUE (tenant_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_categories_tenant_name_ci
  ON public.product_categories (tenant_id, lower(btrim(name)));

CREATE INDEX IF NOT EXISTS idx_product_categories_tenant_name
  ON public.product_categories (tenant_id, name);

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_categories_select_member ON public.product_categories;
CREATE POLICY product_categories_select_member
  ON public.product_categories
  FOR SELECT
  TO authenticated
  USING (public.is_tenant_member(tenant_id));

REVOKE ALL ON TABLE public.product_categories FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.product_categories TO authenticated;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS category_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_products_tenant_category'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT fk_products_tenant_category
      FOREIGN KEY (tenant_id, category_id)
      REFERENCES public.product_categories (tenant_id, id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_products_tenant_category_fk
  ON public.products (tenant_id, category_id)
  WHERE category_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 1. public.create_product_category
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_product_category(
  p_tenant_id uuid,
  p_name text,
  p_description text DEFAULT NULL::text
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_name text := NULLIF(btrim(p_name), '');
  v_description text := NULLIF(btrim(p_description), '');
  v_category_id uuid;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['owner', 'admin', 'almacen']) THEN
    RAISE EXCEPTION 'No tienes permisos para crear categorías de productos';
  END IF;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'El nombre de la categoría es obligatorio';
  END IF;

  IF char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'El nombre de la categoría no puede superar los 80 caracteres';
  END IF;

  BEGIN
    INSERT INTO public.product_categories (
      tenant_id,
      name,
      description,
      updated_at
    )
    VALUES (
      p_tenant_id,
      v_name,
      v_description,
      now()
    )
    RETURNING id INTO v_category_id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Ya existe una categoría con ese nombre en este negocio';
  END;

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
    'product_category.created',
    'product_category',
    v_category_id,
    jsonb_build_object(
      'name', v_name,
      'description', v_description
    )
  );

  RETURN v_category_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_product_category(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_product_category(uuid, text, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. public.update_product_category
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_product_category(
  p_tenant_id uuid,
  p_category_id uuid,
  p_name text,
  p_description text DEFAULT NULL::text
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_name text := NULLIF(btrim(p_name), '');
  v_description text := NULLIF(btrim(p_description), '');
  v_category public.product_categories%ROWTYPE;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['owner', 'admin', 'almacen']) THEN
    RAISE EXCEPTION 'No tienes permisos para editar categorías de productos';
  END IF;

  IF p_category_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar la categoría a editar';
  END IF;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'El nombre de la categoría es obligatorio';
  END IF;

  IF char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'El nombre de la categoría no puede superar los 80 caracteres';
  END IF;

  SELECT *
  INTO v_category
  FROM public.product_categories
  WHERE id = p_category_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Categoría no encontrada en este negocio';
  END IF;

  BEGIN
    UPDATE public.product_categories
    SET
      name = v_name,
      description = v_description,
      updated_at = now()
    WHERE id = p_category_id
      AND tenant_id = p_tenant_id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Ya existe una categoría con ese nombre en este negocio';
  END;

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
    'product_category.updated',
    'product_category',
    p_category_id,
    jsonb_build_object(
      'before', jsonb_build_object('name', v_category.name, 'description', v_category.description),
      'after', jsonb_build_object('name', v_name, 'description', v_description)
    )
  );

  RETURN p_category_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_product_category(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_product_category(uuid, uuid, text, text)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. public.delete_product_category
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_product_category(
  p_tenant_id uuid,
  p_category_id uuid
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_category public.product_categories%ROWTYPE;
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['owner', 'admin', 'almacen']) THEN
    RAISE EXCEPTION 'No tienes permisos para eliminar categorías de productos';
  END IF;

  IF p_category_id IS NULL THEN
    RAISE EXCEPTION 'Debes indicar la categoría a eliminar';
  END IF;

  SELECT *
  INTO v_category
  FROM public.product_categories
  WHERE id = p_category_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Categoría no encontrada en este negocio';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.products
    WHERE tenant_id = p_tenant_id
      AND category_id = p_category_id
  ) THEN
    RAISE EXCEPTION 'No se puede eliminar la categoría porque tiene productos asociados';
  END IF;

  DELETE FROM public.product_categories
  WHERE id = p_category_id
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
    'product_category.deleted',
    'product_category',
    p_category_id,
    jsonb_build_object(
      'name', v_category.name,
      'description', v_category.description
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_product_category(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_product_category(uuid, uuid)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Update public.create_product with optional p_category_id
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_product(
  uuid, text, text, text, numeric, numeric, numeric, smallint
);

CREATE OR REPLACE FUNCTION public.create_product(
  p_tenant_id uuid,
  p_name text,
  p_unit text DEFAULT 'und'::text,
  p_sku text DEFAULT NULL::text,
  p_cost_usd numeric DEFAULT 0,
  p_price_usd numeric DEFAULT 0,
  p_min_stock_alert numeric DEFAULT 0,
  p_quantity_decimals smallint DEFAULT 0,
  p_category_id uuid DEFAULT NULL::uuid
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_product_id uuid;
  v_sku text := NULLIF(btrim(p_sku), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para crear productos';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del producto es obligatorio';
  END IF;

  IF p_unit IS NULL OR btrim(p_unit) = '' THEN
    RAISE EXCEPTION 'La unidad del producto es obligatoria';
  END IF;

  IF p_cost_usd IS NULL OR p_cost_usd < 0
     OR p_price_usd IS NULL OR p_price_usd < 0 THEN
    RAISE EXCEPTION 'El costo y precio deben ser mayores o iguales a cero';
  END IF;

  IF p_min_stock_alert IS NULL OR p_min_stock_alert < 0 THEN
    RAISE EXCEPTION 'El stock mínimo no puede ser negativo';
  END IF;

  IF p_quantity_decimals IS NULL
     OR p_quantity_decimals NOT BETWEEN 0 AND 4 THEN
    RAISE EXCEPTION 'La precisión debe estar entre 0 y 4 decimales';
  END IF;

  IF p_min_stock_alert <> round(
    p_min_stock_alert,
    p_quantity_decimals
  ) THEN
    RAISE EXCEPTION
      'El stock mínimo supera la precisión configurada para el producto';
  END IF;

  IF p_category_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.product_categories
    WHERE id = p_category_id
      AND tenant_id = p_tenant_id
  ) THEN
    RAISE EXCEPTION 'La categoría seleccionada no pertenece a este negocio';
  END IF;

  INSERT INTO public.products (
    tenant_id,
    sku,
    name,
    unit,
    cost_usd,
    price_usd,
    stock_qty,
    min_stock_alert,
    quantity_decimals,
    category_id,
    is_active,
    updated_at
  )
  VALUES (
    p_tenant_id,
    v_sku,
    btrim(p_name),
    btrim(p_unit),
    p_cost_usd,
    p_price_usd,
    0,
    p_min_stock_alert,
    p_quantity_decimals,
    p_category_id,
    true,
    now()
  )
  RETURNING id INTO v_product_id;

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
    'product.created',
    'product',
    v_product_id,
    jsonb_build_object(
      'name', btrim(p_name),
      'sku', v_sku,
      'unit', btrim(p_unit),
      'cost_usd', p_cost_usd,
      'price_usd', p_price_usd,
      'min_stock_alert', p_min_stock_alert,
      'quantity_decimals', p_quantity_decimals,
      'category_id', p_category_id
    )
  );

  RETURN v_product_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_product(uuid, text, text, text, numeric, numeric, numeric, smallint, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_product(uuid, text, text, text, numeric, numeric, numeric, smallint, uuid)
  TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Update public.update_product with optional p_category_id
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_product(
  uuid, uuid, text, text, text, numeric, numeric, numeric, smallint
);

CREATE OR REPLACE FUNCTION public.update_product(
  p_tenant_id uuid,
  p_product_id uuid,
  p_name text,
  p_unit text,
  p_sku text,
  p_cost_usd numeric,
  p_price_usd numeric,
  p_min_stock_alert numeric,
  p_quantity_decimals smallint,
  p_category_id uuid DEFAULT NULL::uuid
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_product public.products%ROWTYPE;
  v_sku text := NULLIF(btrim(p_sku), '');
BEGIN
  PERFORM public.assert_tenant_feature_access(p_tenant_id, 'inventory');

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión';
  END IF;

  IF NOT public.has_tenant_role(
    p_tenant_id,
    ARRAY['owner', 'admin', 'almacen']
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para editar productos';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION 'El nombre del producto es obligatorio';
  END IF;

  IF p_unit IS NULL OR btrim(p_unit) = '' THEN
    RAISE EXCEPTION 'La unidad del producto es obligatoria';
  END IF;

  IF p_cost_usd IS NULL OR p_cost_usd < 0
     OR p_price_usd IS NULL OR p_price_usd < 0 THEN
    RAISE EXCEPTION 'El costo y precio deben ser mayores o iguales a cero';
  END IF;

  IF p_min_stock_alert IS NULL OR p_min_stock_alert < 0 THEN
    RAISE EXCEPTION 'El stock mínimo no puede ser negativo';
  END IF;

  IF p_quantity_decimals IS NULL
     OR p_quantity_decimals NOT BETWEEN 0 AND 4 THEN
    RAISE EXCEPTION 'La precisión debe estar entre 0 y 4 decimales';
  END IF;

  IF p_min_stock_alert <> round(
    p_min_stock_alert,
    p_quantity_decimals
  ) THEN
    RAISE EXCEPTION
      'El stock mínimo supera la precisión configurada para el producto';
  END IF;

  IF p_category_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.product_categories
    WHERE id = p_category_id
      AND tenant_id = p_tenant_id
  ) THEN
    RAISE EXCEPTION 'La categoría seleccionada no pertenece a este negocio';
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado en este negocio';
  END IF;

  UPDATE public.products
  SET
    name = btrim(p_name),
    unit = btrim(p_unit),
    sku = v_sku,
    cost_usd = p_cost_usd,
    price_usd = p_price_usd,
    min_stock_alert = p_min_stock_alert,
    quantity_decimals = p_quantity_decimals,
    category_id = p_category_id,
    updated_at = now()
  WHERE id = p_product_id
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
    'product.updated',
    'product',
    p_product_id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'name', v_product.name,
        'sku', v_product.sku,
        'unit', v_product.unit,
        'cost_usd', v_product.cost_usd,
        'price_usd', v_product.price_usd,
        'min_stock_alert', v_product.min_stock_alert,
        'quantity_decimals', v_product.quantity_decimals,
        'category_id', v_product.category_id
      ),
      'after', jsonb_build_object(
        'name', btrim(p_name),
        'sku', v_sku,
        'unit', btrim(p_unit),
        'cost_usd', p_cost_usd,
        'price_usd', p_price_usd,
        'min_stock_alert', p_min_stock_alert,
        'quantity_decimals', p_quantity_decimals,
        'category_id', p_category_id
      )
    )
  );

  RETURN p_product_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_product(uuid, uuid, text, text, text, numeric, numeric, numeric, smallint, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_product(uuid, uuid, text, text, text, numeric, numeric, numeric, smallint, uuid)
  TO authenticated;
