'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import {
  createProduct,
  createProductCategory,
  deleteProductCategory,
  registerInventoryMovement,
  setProductActive,
  updateProduct,
  updateProductCategory,
  type ManualInventoryMovementType,
  MANUAL_INVENTORY_MOVEMENT_TYPES,
} from '@kora/db';
import {
  validateProductUnit,
  validateQuantityDecimals,
  validateQuantityPrecision,
} from '@kora/domain';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export type InventoryActionState = {
  success?: boolean;
  error?: string;
};

const INVENTORY_ROLES = ['owner', 'admin', 'almacen'] as const;
const uuidSchema = z.string().uuid();

function isManualMovementType(value: string): value is ManualInventoryMovementType {
  return (MANUAL_INVENTORY_MOVEMENT_TYPES as readonly string[]).includes(value);
}

async function resolveInventoryContext() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return { error: 'No se encontró una empresa activa seleccionada' as const };
  }

  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, INVENTORY_ROLES, tenantId);
    return { supabase, tenantId: context.tenant.id };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[inventory-action] Could not validate tenant context', error);
    }
    return { error: backendError.message };
  }
}

const STRICT_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

function parseStrictNumeric(raw: FormDataEntryValue | null): number | null {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (!text || !STRICT_NUMBER_RE.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function parsePositiveNumber(raw: FormDataEntryValue | null, label: string) {
  const value = parseStrictNumeric(raw);
  if (value === null || value <= 0) {
    return { error: `${label} debe ser un número positivo` as const };
  }
  return { value };
}

function parseNonNegativeNumber(raw: FormDataEntryValue | null, label: string) {
  const value = parseStrictNumeric(raw);
  if (value === null || value < 0) {
    return { error: `${label} debe ser un número mayor o igual a 0` as const };
  }
  return { value };
}

function parseOptionalCategoryId(
  formData: FormData
): { categoryId: string | null | undefined } | { error: string } {
  if (!formData.has('category_id')) {
    return { categoryId: undefined };
  }
  const raw = String(formData.get('category_id') ?? '').trim();
  if (!raw) {
    return { categoryId: null };
  }
  if (!uuidSchema.safeParse(raw).success) {
    return { error: 'Identificador de categoría inválido' };
  }
  return { categoryId: raw };
}

export async function createProductCategoryAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const name = String(formData.get('name') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim() || null;

  if (!name) {
    return { error: 'El nombre de la categoría es obligatorio' };
  }
  if (name.length > 80) {
    return { error: 'El nombre de la categoría no puede superar los 80 caracteres' };
  }

  const { error } = await createProductCategory(resolved.supabase, resolved.tenantId, {
    name,
    description,
  });

  if (error) {
    console.error('[inventory-action] Could not create category', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/inventario');
  return { success: true };
}

export async function updateProductCategoryAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const categoryId = String(formData.get('category_id') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim() || null;

  if (!uuidSchema.safeParse(categoryId).success) {
    return { error: 'Identificador de categoría inválido' };
  }
  if (!name) {
    return { error: 'El nombre de la categoría es obligatorio' };
  }
  if (name.length > 80) {
    return { error: 'El nombre de la categoría no puede superar los 80 caracteres' };
  }

  const { error } = await updateProductCategory(resolved.supabase, resolved.tenantId, {
    categoryId,
    name,
    description,
  });

  if (error) {
    console.error('[inventory-action] Could not update category', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/inventario');
  return { success: true };
}

export async function deleteProductCategoryAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const categoryId = String(formData.get('category_id') ?? '').trim();
  if (!uuidSchema.safeParse(categoryId).success) {
    return { error: 'Identificador de categoría inválido' };
  }

  const { error } = await deleteProductCategory(
    resolved.supabase,
    resolved.tenantId,
    categoryId
  );

  if (error) {
    console.error('[inventory-action] Could not delete category', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/inventario');
  return { success: true };
}

export async function createProductAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const name = String(formData.get('name') ?? '').trim();
  if (!name) {
    return { error: 'El nombre del producto es obligatorio' };
  }

  const sku = String(formData.get('sku') ?? '').trim() || null;
  const parsedUnit = validateProductUnit(String(formData.get('unit') ?? ''), {
    fallbackToDefault: true,
  });
  if (!parsedUnit.ok) {
    return { error: parsedUnit.error };
  }
  const unit = parsedUnit.unit;

  const cost = parseNonNegativeNumber(formData.get('cost_usd'), 'El costo');
  if ('error' in cost) return { error: cost.error };

  const price = parseNonNegativeNumber(formData.get('price_usd'), 'El precio');
  if ('error' in price) return { error: price.error };

  const parsedDecimals = validateQuantityDecimals(formData.get('quantity_decimals') ?? '0');
  if (!parsedDecimals.ok) {
    return { error: parsedDecimals.error };
  }
  const quantityDecimals = parsedDecimals.decimals;

  const minStock = validateQuantityPrecision(
    String(formData.get('min_stock_alert') ?? '0'),
    quantityDecimals,
    { allowZero: true, label: 'La alerta de stock mínimo' }
  );
  if (!minStock.ok) {
    return { error: minStock.error };
  }

  const parsedCategory = parseOptionalCategoryId(formData);
  if ('error' in parsedCategory) return { error: parsedCategory.error };

  const { error } = await createProduct(resolved.supabase, resolved.tenantId, {
    name,
    sku,
    unit,
    costUsd: cost.value,
    priceUsd: price.value,
    minStockAlert: minStock.value,
    quantityDecimals,
    categoryId: parsedCategory.categoryId,
  });

  if (error) {
    console.error('[inventory-action] Could not create product', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/inventario');
  revalidatePath('/ventas');
  return { success: true };
}

export async function updateProductAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const productId = String(formData.get('product_id') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim();
  if (!uuidSchema.safeParse(productId).success || !name) {
    return { error: 'Faltan el identificador o el nombre del producto' };
  }

  const sku = String(formData.get('sku') ?? '').trim() || null;
  const parsedUnit = validateProductUnit(String(formData.get('unit') ?? ''), {
    fallbackToDefault: false,
  });
  if (!parsedUnit.ok) {
    return { error: parsedUnit.error };
  }
  const unit = parsedUnit.unit;

  const cost = parseNonNegativeNumber(formData.get('cost_usd'), 'El costo');
  if ('error' in cost) return { error: cost.error };

  const price = parseNonNegativeNumber(formData.get('price_usd'), 'El precio');
  if ('error' in price) return { error: price.error };

  const parsedDecimals = validateQuantityDecimals(formData.get('quantity_decimals') ?? '0');
  if (!parsedDecimals.ok) {
    return { error: parsedDecimals.error };
  }
  const quantityDecimals = parsedDecimals.decimals;

  const minStock = validateQuantityPrecision(
    String(formData.get('min_stock_alert') ?? '0'),
    quantityDecimals,
    { allowZero: true, label: 'La alerta de stock mínimo' }
  );
  if (!minStock.ok) {
    return { error: minStock.error };
  }

  const parsedCategory = parseOptionalCategoryId(formData);
  if ('error' in parsedCategory) return { error: parsedCategory.error };

  const { error } = await updateProduct(resolved.supabase, resolved.tenantId, {
    productId,
    name,
    sku,
    unit,
    costUsd: cost.value,
    priceUsd: price.value,
    minStockAlert: minStock.value,
    quantityDecimals,
    categoryId: parsedCategory.categoryId,
  });

  if (error) {
    console.error('[inventory-action] Could not update product', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/inventario');
  revalidatePath('/ventas');
  revalidatePath('/');
  return { success: true };
}

export async function setProductActiveAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const productId = String(formData.get('product_id') ?? '').trim();
  const activeRaw = String(formData.get('is_active') ?? '');
  if (!uuidSchema.safeParse(productId).success || !['true', 'false'].includes(activeRaw)) {
    return { error: 'Identificador y estado válido del producto son obligatorios' };
  }
  const isActive = activeRaw === 'true';

  const { error } = await setProductActive(
    resolved.supabase,
    resolved.tenantId,
    productId,
    isActive
  );

  if (error) {
    console.error('[inventory-action] Could not change product status', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/inventario');
  revalidatePath('/ventas');
  return { success: true };
}

export async function registerInventoryMovementAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const productId = String(formData.get('product_id') ?? '').trim();
  const movementType = String(formData.get('movement_type') ?? '').trim();
  const notes = String(formData.get('notes') ?? '').trim() || null;
  const supplierId = String(formData.get('supplier_id') ?? '').trim() || null;

  if (!uuidSchema.safeParse(productId).success) {
    return { error: 'Debes seleccionar un producto válido' };
  }
  if (supplierId && !uuidSchema.safeParse(supplierId).success) {
    return { error: 'Identificador de proveedor inválido' };
  }
  if (!isManualMovementType(movementType)) {
    return { error: 'El tipo de movimiento no es válido para registro manual' };
  }

  let qtyValue: number;
  if (movementType === 'adjustment') {
    const parsedQty = parseStrictNumeric(formData.get('qty'));
    if (parsedQty === null || parsedQty === 0) {
      return { error: 'La cantidad del ajuste debe ser un número distinto de cero' };
    }
    qtyValue = parsedQty;
  } else {
    const qty = parsePositiveNumber(formData.get('qty'), 'La cantidad');
    if ('error' in qty) return { error: qty.error };
    qtyValue = qty.value;
  }

  const unitCostRaw = String(formData.get('unit_cost_usd') ?? '').trim();
  let unitCostUsd: number | null = null;
  if (unitCostRaw) {
    const parsed = parseNonNegativeNumber(unitCostRaw, 'El costo unitario');
    if ('error' in parsed) return { error: parsed.error };
    unitCostUsd = parsed.value;
  }

  const { error } = await registerInventoryMovement(resolved.supabase, resolved.tenantId, {
    productId,
    movementType,
    qty: qtyValue,
    notes,
    supplierId,
    unitCostUsd,
  });

  if (error) {
    console.error('[inventory-action] Could not register movement', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/inventario');
  revalidatePath('/');
  return { success: true };
}
