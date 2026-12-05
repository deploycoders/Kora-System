import type { AppSupabaseClient } from '../client/server';
import type { Database, ProductRow } from '../types/database';

export const INVENTORY_MOVEMENT_TYPES = [
  'purchase_in',
  'internal_use',
  'waste',
  'adjustment',
  'sale_out',
  'sale_void_in',
] as const;

export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const MANUAL_INVENTORY_MOVEMENT_TYPES = [
  'purchase_in',
  'internal_use',
  'waste',
  'adjustment',
] as const;

export type ManualInventoryMovementType = (typeof MANUAL_INVENTORY_MOVEMENT_TYPES)[number];

export type ProductListOptions = {
  activeOnly?: boolean;
  search?: string;
  categoryId?: string | null;
};

export type InventoryMovementListOptions = {
  productId?: string;
  movementType?: InventoryMovementType;
  limit?: number;
};

export type CreateProductInput = {
  name: string;
  sku?: string | null;
  unit?: string;
  costUsd?: number;
  priceUsd?: number;
  minStockAlert?: number;
  quantityDecimals?: number;
  categoryId?: string | null;
};

export type UpdateProductInput = {
  productId: string;
  name: string;
  sku: string | null;
  unit: string;
  costUsd: number;
  priceUsd: number;
  minStockAlert: number;
  quantityDecimals: number;
  categoryId?: string | null;
};

export type CreateProductCategoryInput = {
  name: string;
  description?: string | null;
};

export type UpdateProductCategoryInput = {
  categoryId: string;
  name: string;
  description?: string | null;
};

export type RegisterInventoryMovementInput = {
  productId: string;
  movementType: InventoryMovementType;
  qty: number;
  notes?: string | null;
  supplierId?: string | null;
  unitCostUsd?: number | null;
};

function sanitizeSearchTerm(value: string) {
  return value.replace(/[%_,()]/g, ' ').trim();
}

/**
 * Catálogo de productos del tenant. El stock vigente vive en `products.stock_qty`.
 */
export async function getProducts(
  client: AppSupabaseClient,
  tenantId: string,
  options: ProductListOptions = {}
) {
  let query = client
    .from('products')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });

  if (options.activeOnly) {
    query = query.eq('is_active', true);
  }

  if (options.categoryId === null) {
    query = query.is('category_id', null);
  } else if (options.categoryId) {
    query = query.eq('category_id', options.categoryId);
  }

  if (options.search) {
    const term = sanitizeSearchTerm(options.search);
    if (term) {
      query = query.or(`name.ilike.%${term}%,sku.ilike.%${term}%`);
    }
  }

  return query;
}

export async function getProductCategories(client: AppSupabaseClient, tenantId: string) {
  return client
    .from('product_categories')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });
}

export async function createProductCategory(
  client: AppSupabaseClient,
  tenantId: string,
  input: CreateProductCategoryInput
) {
  const args: Database['public']['Functions']['create_product_category']['Args'] = {
    p_tenant_id: tenantId,
    p_name: input.name,
  };
  if (input.description !== undefined) {
    args.p_description = input.description;
  }
  return client.rpc('create_product_category', args);
}

export async function updateProductCategory(
  client: AppSupabaseClient,
  tenantId: string,
  input: UpdateProductCategoryInput
) {
  const args: Database['public']['Functions']['update_product_category']['Args'] = {
    p_tenant_id: tenantId,
    p_category_id: input.categoryId,
    p_name: input.name,
  };
  if (input.description !== undefined) {
    args.p_description = input.description;
  }
  return client.rpc('update_product_category', args);
}

export async function deleteProductCategory(
  client: AppSupabaseClient,
  tenantId: string,
  categoryId: string
) {
  const args: Database['public']['Functions']['delete_product_category']['Args'] = {
    p_tenant_id: tenantId,
    p_category_id: categoryId,
  };
  return client.rpc('delete_product_category', args);
}

/**
 * Compatibilidad con el nombre antiguo: el catálogo ya no está en `inventory_items`.
 */
export async function getInventoryItems(
  client: AppSupabaseClient,
  tenantId: string,
  options: ProductListOptions = {}
) {
  return getProducts(client, tenantId, options);
}

export async function getProductById(
  client: AppSupabaseClient,
  tenantId: string,
  productId: string
) {
  return client
    .from('products')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('id', productId)
    .maybeSingle();
}

export type ProductPricingSummary = Pick<ProductRow, 'id' | 'name' | 'price_usd' | 'is_active'> & {
  quantity_decimals?: number | null;
};

export async function getProductsByIds(
  client: AppSupabaseClient,
  tenantId: string,
  productIds: string[]
): Promise<{ data: ProductPricingSummary[] | null; error: unknown }> {
  if (productIds.length === 0) {
    return { data: [], error: null };
  }

  const { data, error } = await client
    .from('products')
    .select('id, name, price_usd, is_active, quantity_decimals')
    .eq('tenant_id', tenantId)
    .in('id', productIds);

  return {
    data: (data as ProductPricingSummary[] | null) ?? null,
    error,
  };
}

/**
 * Productos por debajo de `min_stock_alert`. No sustituye el stock actual del catálogo.
 */
export async function getProductStockAlerts(client: AppSupabaseClient, tenantId: string) {
  return client
    .from('product_stock_alerts')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('missing_quantity', { ascending: false });
}

/**
 * Kardex: historial de movimientos. El saldo actual no se deriva aquí.
 */
export async function getInventoryMovements(
  client: AppSupabaseClient,
  tenantId: string,
  options: InventoryMovementListOptions = {}
) {
  let query = client
    .from('inventory_movements')
    .select(
      `
      *,
      products!fk_inventory_movements_tenant_product (
        id,
        name,
        sku,
        unit,
        stock_qty,
        quantity_decimals
      ),
      suppliers!fk_inventory_movements_tenant_supplier (
        id,
        name
      )
    `
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (options.productId) {
    query = query.eq('product_id', options.productId);
  }

  if (options.movementType) {
    query = query.eq('movement_type', options.movementType);
  }

  if (options.limit) {
    query = query.limit(options.limit);
  }

  return query;
}

export async function createProduct(
  client: AppSupabaseClient,
  tenantId: string,
  input: CreateProductInput
) {
  const args: Database['public']['Functions']['create_product']['Args'] = {
    p_tenant_id: tenantId,
    p_name: input.name,
  };

  if (input.sku !== undefined) args.p_sku = input.sku ?? undefined;
  if (input.unit !== undefined) args.p_unit = input.unit;
  if (input.costUsd !== undefined) args.p_cost_usd = input.costUsd;
  if (input.priceUsd !== undefined) args.p_price_usd = input.priceUsd;
  if (input.minStockAlert !== undefined) args.p_min_stock_alert = input.minStockAlert;
  if (input.quantityDecimals !== undefined) args.p_quantity_decimals = input.quantityDecimals;
  if (input.categoryId !== undefined) args.p_category_id = input.categoryId;

  return client.rpc('create_product', args);
}

export async function updateProduct(
  client: AppSupabaseClient,
  tenantId: string,
  input: UpdateProductInput
) {
  const args: Database['public']['Functions']['update_product']['Args'] = {
    p_tenant_id: tenantId,
    p_product_id: input.productId,
    p_name: input.name,
    p_sku: input.sku ?? '',
    p_unit: input.unit,
    p_cost_usd: input.costUsd,
    p_price_usd: input.priceUsd,
    p_min_stock_alert: input.minStockAlert,
    p_quantity_decimals: input.quantityDecimals,
  };
  if (input.categoryId !== undefined) args.p_category_id = input.categoryId;

  return client.rpc('update_product', args);
}

export async function setProductActive(
  client: AppSupabaseClient,
  tenantId: string,
  productId: string,
  isActive: boolean
) {
  const args: Database['public']['Functions']['set_product_active']['Args'] = {
    p_tenant_id: tenantId,
    p_product_id: productId,
    p_is_active: isActive,
  };

  return client.rpc('set_product_active', args);
}

export async function registerInventoryMovement(
  client: AppSupabaseClient,
  tenantId: string,
  input: RegisterInventoryMovementInput
) {
  const args: Database['public']['Functions']['register_inventory_movement']['Args'] = {
    p_tenant_id: tenantId,
    p_product_id: input.productId,
    p_movement_type: input.movementType,
    p_qty: input.qty,
  };

  if (input.notes != null && input.notes !== '') args.p_notes = input.notes;
  if (input.supplierId) args.p_supplier_id = input.supplierId;
  if (input.unitCostUsd != null) args.p_unit_cost_usd = input.unitCostUsd;

  return client.rpc('register_inventory_movement', args);
}
