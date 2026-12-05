import type {
  InventoryMovementRow,
  InventoryMovementType,
  ManualInventoryMovementType,
  ProductCategoryRow,
  ProductRow,
  ProductStockAlertRow,
  SupplierRow,
} from '@kora/db';
import {
  SUGGESTED_PRODUCT_UNITS,
  countQuantityDecimals,
  formatProductQuantityValue,
} from '@kora/domain';
import type { BadgeVariant } from '@/components/ui';
import { matchesNormalizedQuery } from '@/lib/search/normalize-search';

export type InventoryStockStatus = 'inactive' | 'out_of_stock' | 'low_stock' | 'ok';
export type InventoryStatusFilter = 'all' | 'active' | 'inactive';
export type InventoryStockLevelFilter = 'all' | 'available' | 'low' | 'out';
export type InventorySortKey =
  | 'name_asc'
  | 'name_desc'
  | 'stock_asc'
  | 'stock_desc'
  | 'price_asc'
  | 'price_desc'
  | 'updated_desc';

export type InventoryMovementWithRelations = InventoryMovementRow & {
  products:
    | (Pick<ProductRow, 'id' | 'name' | 'sku' | 'unit' | 'stock_qty'> & {
        quantity_decimals?: number | null;
      })
    | null;
  suppliers: Pick<SupplierRow, 'id' | 'name'> | null;
};

export interface InventoryMetrics {
  totalProducts: number;
  activeProducts: number;
  inactiveProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  alertsTotalCount: number;
  inventoryCostValueUsd: number;
  inventoryRetailValueUsd: number;
  valuedProductsCount: number;
}

export interface MovementTypeMeta {
  label: string;
  shortLabel: string;
  description: string;
  direction: 'in' | 'out' | 'adjust';
  badgeVariant: BadgeVariant;
  isManual: boolean;
}

export const MOVEMENT_TYPE_META: Record<InventoryMovementType, MovementTypeMeta> = {
  purchase_in: {
    label: 'Compra / entrada',
    shortLabel: 'Entrada',
    description: 'Suma existencias al inventario por compra o reposición.',
    direction: 'in',
    badgeVariant: 'success',
    isManual: true,
  },
  internal_use: {
    label: 'Uso interno',
    shortLabel: 'Uso interno',
    description: 'Descuenta existencias consumidas por operación interna.',
    direction: 'out',
    badgeVariant: 'warning',
    isManual: true,
  },
  waste: {
    label: 'Merma / pérdida',
    shortLabel: 'Merma',
    description: 'Descuenta producto dañado, vencido o extraviado.',
    direction: 'out',
    badgeVariant: 'danger',
    isManual: true,
  },
  adjustment: {
    label: 'Ajuste de inventario',
    shortLabel: 'Ajuste',
    description: 'Corrige existencias por conteo físico (+ suma, - resta).',
    direction: 'adjust',
    badgeVariant: 'info',
    isManual: true,
  },
  sale_out: {
    label: 'Salida por venta',
    shortLabel: 'Venta',
    description: 'Descuento automático generado al confirmar una nota de entrega.',
    direction: 'out',
    badgeVariant: 'neutral',
    isManual: false,
  },
  sale_void_in: {
    label: 'Reposición por anulación',
    shortLabel: 'Anulación',
    description: 'Reingreso automático generado al anular una nota de entrega.',
    direction: 'in',
    badgeVariant: 'info',
    isManual: false,
  },
};

export function getMovementTypeMeta(type: string): MovementTypeMeta {
  if (type in MOVEMENT_TYPE_META) {
    return MOVEMENT_TYPE_META[type as InventoryMovementType];
  }
  return {
    label: type,
    shortLabel: type,
    description: 'Movimiento de inventario.',
    direction: 'adjust',
    badgeVariant: 'neutral',
    isManual: false,
  };
}

export const MANUAL_MOVEMENT_OPTIONS: readonly ManualInventoryMovementType[] = [
  'purchase_in',
  'internal_use',
  'waste',
  'adjustment',
] as const;

export const COMMON_PRODUCT_UNITS = SUGGESTED_PRODUCT_UNITS.map((item) => item.code);

function roundQuantity(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function classifyProductStock(
  product: Pick<ProductRow, 'is_active' | 'stock_qty' | 'min_stock_alert'>
): InventoryStockStatus {
  if (!product.is_active) return 'inactive';
  const stock = Number(product.stock_qty ?? 0);
  const minAlert = Number(product.min_stock_alert ?? 0);
  if (stock <= 0) return 'out_of_stock';
  if (minAlert > 0 && stock <= minAlert) return 'low_stock';
  return 'ok';
}

export function getStockStatusMeta(status: InventoryStockStatus): {
  label: string;
  badgeVariant: BadgeVariant;
} {
  switch (status) {
    case 'inactive':
      return { label: 'Inactivo', badgeVariant: 'neutral' };
    case 'out_of_stock':
      return { label: 'Sin existencias', badgeVariant: 'danger' };
    case 'low_stock':
      return { label: 'Stock bajo', badgeVariant: 'warning' };
    case 'ok':
      return { label: 'Disponible', badgeVariant: 'success' };
  }
}

export function computeInventoryMetrics(
  products: readonly Pick<
    ProductRow,
    'is_active' | 'stock_qty' | 'min_stock_alert' | 'cost_usd' | 'price_usd'
  >[]
): InventoryMetrics {
  let activeProducts = 0;
  let inactiveProducts = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let inventoryCostValueUsd = 0;
  let inventoryRetailValueUsd = 0;
  let valuedProductsCount = 0;

  for (const product of products) {
    const stock = Number(product.stock_qty ?? 0);
    const minAlert = Number(product.min_stock_alert ?? 0);
    const cost = Number(product.cost_usd ?? 0);
    const price = Number(product.price_usd ?? 0);

    if (product.is_active) {
      activeProducts += 1;
      if (stock <= 0) {
        outOfStockCount += 1;
      } else if (minAlert > 0 && stock <= minAlert) {
        lowStockCount += 1;
      }

      if (stock > 0) {
        if (cost > 0) {
          inventoryCostValueUsd += stock * cost;
          valuedProductsCount += 1;
        }
        if (price > 0) {
          inventoryRetailValueUsd += stock * price;
        }
      }
    } else {
      inactiveProducts += 1;
    }
  }

  return {
    totalProducts: products.length,
    activeProducts,
    inactiveProducts,
    lowStockCount,
    outOfStockCount,
    alertsTotalCount: lowStockCount + outOfStockCount,
    inventoryCostValueUsd: Math.round(inventoryCostValueUsd * 100) / 100,
    inventoryRetailValueUsd: Math.round(inventoryRetailValueUsd * 100) / 100,
    valuedProductsCount,
  };
}

export interface CatalogFilterOptions {
  query?: string;
  status?: InventoryStatusFilter;
  stockLevel?: InventoryStockLevelFilter;
  category?: string; // '' | 'all' | 'uncategorized' | category UUID
  sort?: InventorySortKey;
  categoryNameById?: ReadonlyMap<string, string>;
}

export function filterAndSortInventoryCatalog<T extends ProductRow>(
  products: readonly T[],
  options: CatalogFilterOptions
): T[] {
  const {
    query = '',
    status = 'all',
    stockLevel = 'all',
    category = 'all',
    sort = 'name_asc',
    categoryNameById,
  } = options;

  const filtered = products.filter((product) => {
    if (status === 'active' && !product.is_active) return false;
    if (status === 'inactive' && product.is_active) return false;

    if (category && category !== 'all') {
      if (category === 'uncategorized') {
        if (product.category_id !== null) return false;
      } else if (product.category_id !== category) {
        return false;
      }
    }

    const stock = Number(product.stock_qty ?? 0);
    const minAlert = Number(product.min_stock_alert ?? 0);
    if (stockLevel === 'available') {
      if (!product.is_active || stock <= 0) return false;
    } else if (stockLevel === 'low') {
      if (!product.is_active || minAlert <= 0 || stock <= 0 || stock > minAlert) return false;
    } else if (stockLevel === 'out') {
      if (stock > 0) return false;
    }

    if (query.trim()) {
      const catName = product.category_id ? categoryNameById?.get(product.category_id) ?? '' : '';
      const haystack = `${product.name} ${product.sku ?? ''} ${product.unit} ${catName}`;
      if (!matchesNormalizedQuery(haystack, query)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sort) {
      case 'name_asc':
        return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
      case 'name_desc':
        return b.name.localeCompare(a.name, 'es', { sensitivity: 'base' });
      case 'stock_asc':
        return Number(a.stock_qty) - Number(b.stock_qty) || a.name.localeCompare(b.name, 'es');
      case 'stock_desc':
        return Number(b.stock_qty) - Number(a.stock_qty) || a.name.localeCompare(b.name, 'es');
      case 'price_asc':
        return Number(a.price_usd) - Number(b.price_usd) || a.name.localeCompare(b.name, 'es');
      case 'price_desc':
        return Number(b.price_usd) - Number(a.price_usd) || a.name.localeCompare(b.name, 'es');
      case 'updated_desc':
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      default:
        return 0;
    }
  });

  return sorted;
}

export function countDecimalPlaces(rawValue: string): number {
  return countQuantityDecimals(rawValue);
}

export interface MovementStockPreview {
  valid: boolean;
  delta: number | null;
  resultingStock: number | null;
  insufficientStock: boolean;
  error: string | null;
}

export function computeMovementStockPreview(
  currentStock: number,
  movementType: ManualInventoryMovementType,
  qtyRaw: string,
  quantityDecimals: number
): MovementStockPreview {
  const trimmed = qtyRaw.trim().replace(',', '.');
  if (!trimmed) {
    return {
      valid: false,
      delta: null,
      resultingStock: null,
      insufficientStock: false,
      error: null,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      valid: false,
      delta: null,
      resultingStock: null,
      insufficientStock: false,
      error: 'Ingresa una cantidad numérica válida.',
    };
  }

  const maxDecimals = Math.max(0, Math.min(4, Math.trunc(quantityDecimals || 0)));
  const enteredDecimals = countDecimalPlaces(trimmed);
  if (enteredDecimals > maxDecimals) {
    return {
      valid: false,
      delta: null,
      resultingStock: null,
      insufficientStock: false,
      error:
        maxDecimals === 0
          ? 'Este producto solo permite cantidades enteras (0 decimales).'
          : `Este producto permite máximo ${maxDecimals} ${maxDecimals === 1 ? 'decimal' : 'decimales'}.`,
    };
  }

  let delta: number;
  if (movementType === 'adjustment') {
    if (parsed === 0) {
      return {
        valid: false,
        delta: null,
        resultingStock: null,
        insufficientStock: false,
        error: 'El ajuste debe ser distinto de cero (positivo para sumar, negativo para restar).',
      };
    }
    delta = parsed;
  } else {
    if (parsed <= 0) {
      return {
        valid: false,
        delta: null,
        resultingStock: null,
        insufficientStock: false,
        error: 'La cantidad debe ser mayor que cero.',
      };
    }
    delta = movementType === 'purchase_in' ? parsed : -parsed;
  }

  const resultingStock = roundQuantity(currentStock + delta, 4);
  if (resultingStock < 0) {
    return {
      valid: false,
      delta: roundQuantity(delta, 4),
      resultingStock,
      insufficientStock: true,
      error: `Stock insuficiente: el saldo resultaría negativo (${formatStockQty(resultingStock, maxDecimals)}).`,
    };
  }

  return {
    valid: true,
    delta: roundQuantity(delta, 4),
    resultingStock,
    insufficientStock: false,
    error: null,
  };
}

export function formatUsd(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '$0.00';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatStockQty(value: number | null | undefined, quantityDecimals = 0): string {
  return formatProductQuantityValue(value, quantityDecimals, 'es-VE');
}

export function formatSignedStockQty(value: number | null | undefined, quantityDecimals = 0): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  const formatted = formatStockQty(Math.abs(num), quantityDecimals);
  if (num > 0) return `+${formatted}`;
  if (num < 0) return `-${formatted}`;
  return '0';
}

export function computeMarginPct(costUsd: number, priceUsd: number): number | null {
  if (!Number.isFinite(costUsd) || !Number.isFinite(priceUsd) || priceUsd <= 0 || costUsd <= 0) {
    return null;
  }
  return Math.round(((priceUsd - costUsd) / priceUsd) * 1000) / 10;
}

export function formatInventoryDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function splitStockAlerts(alerts: readonly ProductStockAlertRow[]): {
  outOfStock: ProductStockAlertRow[];
  lowStock: ProductStockAlertRow[];
} {
  const outOfStock: ProductStockAlertRow[] = [];
  const lowStock: ProductStockAlertRow[] = [];

  for (const alert of alerts) {
    if (Number(alert.stock_qty ?? 0) <= 0) {
      outOfStock.push(alert);
    } else {
      lowStock.push(alert);
    }
  }

  return { outOfStock, lowStock };
}

export function countProductsByCategory(
  products: readonly Pick<ProductRow, 'category_id'>[],
  categories: readonly Pick<ProductCategoryRow, 'id'>[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const cat of categories) {
    counts[cat.id] = 0;
  }
  for (const prod of products) {
    if (prod.category_id && prod.category_id in counts) {
      counts[prod.category_id] = (counts[prod.category_id] ?? 0) + 1;
    }
  }
  return counts;
}
