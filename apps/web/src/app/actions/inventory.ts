'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  createProduct,
  registerInventoryMovement,
  setProductActive,
  updateProduct,
  type ManualInventoryMovementType,
  MANUAL_INVENTORY_MOVEMENT_TYPES,
} from '@kora/db';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export type InventoryActionState = {
  success?: boolean;
  error?: string;
};

const INVENTORY_ROLES = ['owner', 'admin', 'almacen'] as const;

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

function parsePositiveNumber(raw: FormDataEntryValue | null, label: string) {
  const value = parseFloat(String(raw ?? ''));
  if (!Number.isFinite(value) || value <= 0) {
    return { error: `${label} debe ser un número positivo` as const };
  }
  return { value };
}

function parseNonNegativeNumber(raw: FormDataEntryValue | null, label: string) {
  const value = parseFloat(String(raw ?? ''));
  if (!Number.isFinite(value) || value < 0) {
    return { error: `${label} debe ser un número mayor o igual a 0` as const };
  }
  return { value };
}

export async function createProductAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const name = String(formData.get('name') ?? '').trim();
  if (!name) {
    return { error: 'El nombre del producto es obligatorio' };
  }

  const sku = String(formData.get('sku') ?? '').trim() || null;
  const unit = String(formData.get('unit') ?? '').trim() || 'und';

  const cost = parseNonNegativeNumber(formData.get('cost_usd'), 'El costo');
  if ('error' in cost) return { error: cost.error };

  const price = parseNonNegativeNumber(formData.get('price_usd'), 'El precio');
  if ('error' in price) return { error: price.error };

  const minStock = parseNonNegativeNumber(formData.get('min_stock_alert'), 'La alerta de stock');
  if ('error' in minStock) return { error: minStock.error };

  const decimalsRaw = String(formData.get('quantity_decimals') ?? '0');
  const quantityDecimals = Number.parseInt(decimalsRaw, 10);
  if (!Number.isInteger(quantityDecimals) || quantityDecimals < 0 || quantityDecimals > 4) {
    return { error: 'Los decimales de cantidad deben estar entre 0 y 4' };
  }

  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const { error } = await createProduct(resolved.supabase, resolved.tenantId, {
    name,
    sku,
    unit,
    costUsd: cost.value,
    priceUsd: price.value,
    minStockAlert: minStock.value,
    quantityDecimals,
  });

  if (error) {
    console.error('[inventory-action] Could not create product', error);
    return { error: 'No se pudo crear el producto. Intenta nuevamente.' };
  }

  revalidatePath('/inventario');
  revalidatePath('/ventas');
  return { success: true };
}

export async function updateProductAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const productId = String(formData.get('product_id') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim();
  if (!productId || !name) {
    return { error: 'Faltan el identificador o el nombre del producto' };
  }

  const sku = String(formData.get('sku') ?? '').trim() || null;
  const unit = String(formData.get('unit') ?? '').trim();
  if (!unit) {
    return { error: 'La unidad es obligatoria' };
  }

  const cost = parseNonNegativeNumber(formData.get('cost_usd'), 'El costo');
  if ('error' in cost) return { error: cost.error };

  const price = parseNonNegativeNumber(formData.get('price_usd'), 'El precio');
  if ('error' in price) return { error: price.error };

  const minStock = parseNonNegativeNumber(formData.get('min_stock_alert'), 'La alerta de stock');
  if ('error' in minStock) return { error: minStock.error };

  const decimalsRaw = String(formData.get('quantity_decimals') ?? '0');
  const quantityDecimals = Number.parseInt(decimalsRaw, 10);
  if (!Number.isInteger(quantityDecimals) || quantityDecimals < 0 || quantityDecimals > 4) {
    return { error: 'Los decimales de cantidad deben estar entre 0 y 4' };
  }

  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const { error } = await updateProduct(resolved.supabase, resolved.tenantId, {
    productId,
    name,
    sku,
    unit,
    costUsd: cost.value,
    priceUsd: price.value,
    minStockAlert: minStock.value,
    quantityDecimals,
  });

  if (error) {
    console.error('[inventory-action] Could not update product', error);
    return { error: 'No se pudo actualizar el producto. Intenta nuevamente.' };
  }

  revalidatePath('/inventario');
  return { success: true };
}

export async function setProductActiveAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const productId = String(formData.get('product_id') ?? '').trim();
  const activeRaw = String(formData.get('is_active') ?? '');
  if (!productId || !['true', 'false'].includes(activeRaw)) {
    return { error: 'Identificador y estado válido del producto son obligatorios' };
  }
  const isActive = activeRaw === 'true';

  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

  const { error } = await setProductActive(
    resolved.supabase,
    resolved.tenantId,
    productId,
    isActive
  );

  if (error) {
    console.error('[inventory-action] Could not change product status', error);
    return { error: 'No se pudo cambiar el estado del producto.' };
  }

  revalidatePath('/inventario');
  revalidatePath('/ventas');
  return { success: true };
}

export async function registerInventoryMovementAction(
  _prevState: InventoryActionState | null,
  formData: FormData
): Promise<InventoryActionState> {
  const productId = String(formData.get('product_id') ?? '').trim();
  const movementType = String(formData.get('movement_type') ?? '').trim();
  const notes = String(formData.get('notes') ?? '').trim() || null;
  const supplierId = String(formData.get('supplier_id') ?? '').trim() || null;

  if (!productId) {
    return { error: 'Debes seleccionar un producto' };
  }
  if (!isManualMovementType(movementType)) {
    return { error: 'El tipo de movimiento no es válido para registro manual' };
  }

  let qtyValue: number;
  if (movementType === 'adjustment') {
    const parsedQty = parseFloat(String(formData.get('qty') ?? ''));
    if (!Number.isFinite(parsedQty) || parsedQty === 0) {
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

  const resolved = await resolveInventoryContext();
  if ('error' in resolved) return { error: resolved.error };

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
    return { error: 'No se pudo registrar el movimiento de inventario.' };
  }

  revalidatePath('/inventario');
  return { success: true };
}
