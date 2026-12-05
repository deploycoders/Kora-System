import {
  SQL_PAYMENT_METHOD_CURRENCY,
  type CustomerRow,
  type DeliveryNoteRow,
  type ProductRow,
  type SqlPaymentCurrency,
  type SqlPaymentMethod,
} from '@kora/db';
import {
  formatProductQuantityValue,
  getCaracasDayBoundsIso,
  getQuantityInputStep,
  roundMoney,
  stepQuantityByPrecision,
  validateQuantityPrecision,
} from '@kora/domain';
import {
  filterItemsByNormalizedQuery,
  normalizeSearchText,
} from '@/lib/search/normalize-search';

export type DeliveryNoteListRow = DeliveryNoteRow & {
  customers: Pick<CustomerRow, 'id' | 'name' | 'document_id'> | null;
};

export type SalesStatusFilter = 'all' | 'completed' | 'voided';
export type SalesPeriodFilter = 'all' | 'today' | '7d' | '30d';

export const PAYMENT_METHOD_OPTIONS: ReadonlyArray<{
  value: SqlPaymentMethod;
  label: string;
  shortLabel: string;
  currency: SqlPaymentCurrency;
  allowedCurrencies: readonly SqlPaymentCurrency[];
  supportsReference: boolean;
}> = [
  {
    value: 'cash_usd',
    label: 'Efectivo USD',
    shortLabel: 'Efectivo $',
    currency: 'USD',
    allowedCurrencies: ['USD'],
    supportsReference: false,
  },
  {
    value: 'cash_bs',
    label: 'Efectivo Bs.',
    shortLabel: 'Efectivo Bs.',
    currency: 'BS',
    allowedCurrencies: ['BS'],
    supportsReference: false,
  },
  {
    value: 'pago_movil',
    label: 'Pago móvil (Bs.)',
    shortLabel: 'Pago móvil',
    currency: 'BS',
    allowedCurrencies: ['BS'],
    supportsReference: true,
  },
  {
    value: 'transfer_bs',
    label: 'Transferencia Bs.',
    shortLabel: 'Transferencia',
    currency: 'BS',
    allowedCurrencies: ['BS'],
    supportsReference: true,
  },
  {
    value: 'card',
    label: 'Tarjeta',
    shortLabel: 'Tarjeta',
    currency: 'BS',
    allowedCurrencies: ['BS', 'USD'],
    supportsReference: true,
  },
  {
    value: 'usdt',
    label: 'USDT',
    shortLabel: 'USDT',
    currency: 'USDT',
    allowedCurrencies: ['USDT'],
    supportsReference: true,
  },
];

export function formatPaymentMethodLabel(method: string, currency?: string | null): string {
  const normalizedMethod = String(method || '').toLowerCase();
  const normalizedCurrency = String(currency || '').toUpperCase();
  if (normalizedMethod === 'card') {
    if (normalizedCurrency === 'USD') return 'Tarjeta USD';
    if (normalizedCurrency === 'BS' || normalizedCurrency === 'VES') return 'Tarjeta Bs.';
    return 'Tarjeta';
  }
  const found = PAYMENT_METHOD_OPTIONS.find((opt) => opt.value === normalizedMethod);
  if (found) return found.label;
  return method;
}

export function formatUsd(value: number): string {
  return `$${Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatBs(value: number): string {
  return `${Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Bs.`;
}

export function formatOriginalAmount(value: number, currency: string): string {
  const upper = String(currency || '').toUpperCase();
  const formatted = Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (upper === 'USD') return `$${formatted}`;
  if (upper === 'BS' || upper === 'VES') return `${formatted} Bs.`;
  return `${formatted} ${upper}`;
}

export function formatSalesDateTime(isoValue: string): string {
  return new Date(isoValue).toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Caracas',
  });
}

export function formatProductQuantity(qty: number, decimals: number = 0): string {
  return formatProductQuantityValue(qty, decimals);
}

/**
 * Incrementa o decrementa la cantidad en un delta arbitrario respetando `quantity_decimals`.
 */
export function stepProductQuantity(
  currentRaw: string,
  delta: number,
  quantityDecimals: number = 0
): string {
  const safeDecimals = Math.max(0, Math.min(4, Math.floor(Number(quantityDecimals) || 0)));
  const current = Number(currentRaw);
  const base = Number.isFinite(current) && current >= 0 ? current : 0;
  const next = base + delta;
  const factor = Math.pow(10, safeDecimals);
  const rounded = Math.round((Math.max(0, next) + Number.EPSILON) * factor) / factor;
  if (rounded <= 0) return '0';
  return safeDecimals === 0 ? String(Math.round(rounded)) : String(rounded);
}

/**
 * Incrementa o decrementa la cantidad usando el paso mínimo de precisión del producto:
 * 0 -> ±1, 1 -> ±0.1, 2 -> ±0.01, 3 -> ±0.001, 4 -> ±0.0001.
 */
export function stepProductQuantityByPrecision(
  currentRaw: string,
  direction: 1 | -1,
  quantityDecimals: number = 0
): string {
  return stepQuantityByPrecision(currentRaw, direction, quantityDecimals);
}

export function getProductQuantityInputStep(quantityDecimals: number = 0): string {
  return getQuantityInputStep(quantityDecimals);
}

export function validatePosItemQuantity(
  rawQty: string,
  quantityDecimals: number = 0,
  productName?: string
): string | null {
  const result = validateQuantityPrecision(rawQty, quantityDecimals, {
    allowZero: false,
    label: productName ? `La cantidad de "${productName}"` : 'La cantidad',
  });
  return result.ok ? null : result.error;
}

/**
 * Filtra el catálogo POS excluyendo productos inactivos y aplicando búsqueda normalizada
 * (sin acentos ni mayúsculas) sobre nombre, SKU y unidad.
 */
export function filterPosCatalogProducts(
  products: readonly ProductRow[],
  query: string,
  categoryId: string = 'all'
): ProductRow[] {
  const active = products.filter((product) => {
    if (!product.is_active) return false;
    if (categoryId === 'all') return true;
    if (categoryId === 'uncategorized') return !product.category_id;
    return product.category_id === categoryId;
  });

  const matched = normalizeSearchText(query)
    ? filterItemsByNormalizedQuery(
        active,
        query,
        (product) => `${product.name} ${product.sku ?? ''} ${product.unit ?? ''}`
      )
    : active;

  // Ordenar con disponibles primero y luego alfabético
  return [...matched].sort((a, b) => {
    const aInStock = Number(a.stock_qty) > 0 ? 1 : 0;
    const bInStock = Number(b.stock_qty) > 0 ? 1 : 0;
    if (aInStock !== bInStock) return bInStock - aInStock;
    return a.name.localeCompare(b.name, 'es');
  });
}

const CARACAS_OFFSET_MS = 4 * 60 * 60 * 1000;

function resolvePeriodStartMs(period: SalesPeriodFilter, now: Date): number | null {
  if (period === 'all') return null;
  const today = getCaracasDayBoundsIso(now);
  const [y, m, d] = today.dateStr.split('-').map(Number);
  const daysBack = period === 'today' ? 0 : period === '7d' ? 6 : 29;
  const startUtc = new Date(Date.UTC(y, m - 1, d - daysBack, 0, 0, 0, 0) + CARACAS_OFFSET_MS);
  return startUtc.getTime();
}

/**
 * Filtra el historial de notas de entrega usando únicamente campos reales disponibles.
 */
export function filterDeliveryNotesList(
  notes: readonly DeliveryNoteListRow[],
  filters: {
    query: string;
    status: SalesStatusFilter;
    period: SalesPeriodFilter;
    customerId: string;
    now?: Date;
  }
): DeliveryNoteListRow[] {
  const startMs = resolvePeriodStartMs(filters.period, filters.now ?? new Date());

  const narrowed = notes.filter((note) => {
    if (filters.status !== 'all' && note.status !== filters.status) {
      return false;
    }
    if (filters.customerId && filters.customerId !== 'all') {
      if (filters.customerId === 'occasional') {
        if (note.customer_id !== null) return false;
      } else if (note.customer_id !== filters.customerId) {
        return false;
      }
    }
    if (startMs !== null) {
      const noteMs = new Date(note.created_at).getTime();
      if (!Number.isFinite(noteMs) || noteMs < startMs) return false;
    }
    return true;
  });

  if (!normalizeSearchText(filters.query)) {
    return narrowed;
  }

  return filterItemsByNormalizedQuery(
    narrowed,
    filters.query,
    (note) =>
      `#${note.correlative_number} ${note.correlative_number} ${
        note.customers?.name ?? 'Consumidor ocasional'
      } ${note.customers?.document_id ?? ''} ${note.notes ?? ''} ${
        note.status === 'voided' ? 'anulada' : 'completada'
      }`
  );
}

/**
 * Calcula indicadores operativos reales a partir del listado cargado (sin consultas extra).
 */
export function computeSalesListMetrics(
  notes: readonly DeliveryNoteListRow[],
  now: Date = new Date()
) {
  const todayBounds = getCaracasDayBoundsIso(now);
  const todayStartMs = new Date(todayBounds.fromIso).getTime();
  const todayEndMs = new Date(todayBounds.toIso).getTime();

  let todayCount = 0;
  let todayTotalUsd = 0;
  let completedCount = 0;
  let completedTotalUsd = 0;
  let voidedCount = 0;

  for (const note of notes) {
    const noteTotal = Number(note.total_usd ?? 0);
    if (note.status === 'voided') {
      voidedCount += 1;
      continue;
    }
    completedCount += 1;
    completedTotalUsd = roundMoney(completedTotalUsd + noteTotal);

    const ts = new Date(note.created_at).getTime();
    if (ts >= todayStartMs && ts <= todayEndMs) {
      todayCount += 1;
      todayTotalUsd = roundMoney(todayTotalUsd + noteTotal);
    }
  }

  return {
    todayDateStr: todayBounds.dateStr,
    todayCount,
    todayTotalUsd,
    completedCount,
    completedTotalUsd,
    voidedCount,
    totalLoaded: notes.length,
  };
}

/**
 * Calcula el monto exacto faltante en la moneda de un método de pago dado.
 */
export function computeRemainingForPaymentMethod(
  remainingUsd: number,
  method: SqlPaymentMethod,
  exchangeRateRaw: string,
  currencyOverride?: SqlPaymentCurrency
): string {
  if (!Number.isFinite(remainingUsd) || remainingUsd <= 0) return '';
  const currency = currencyOverride ?? SQL_PAYMENT_METHOD_CURRENCY[method];
  if (currency === 'USD' || currency === 'USDT') {
    return roundMoney(remainingUsd).toFixed(2);
  }
  const rate = Number(exchangeRateRaw);
  if (!Number.isFinite(rate) || rate <= 0) return '';
  return roundMoney(remainingUsd * rate).toFixed(2);
}
