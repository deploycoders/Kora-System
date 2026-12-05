import type { Database } from '../../../../supabase/database.types.generated';

export type { Database } from '../../../../supabase/database.types.generated';
export type Json = import('../../../../supabase/database.types.generated').Json;

// Canonical PostgreSQL contracts (enforced by CHECK constraints and business RPCs).
export const SQL_PAYMENT_METHODS = [
  'cash_usd',
  'cash_bs',
  'pago_movil',
  'transfer_bs',
  'usdt',
  'card',
] as const;
export type SqlPaymentMethod = (typeof SQL_PAYMENT_METHODS)[number];

export const SQL_PAYMENT_CURRENCIES = ['USD', 'BS', 'USDT'] as const;
export type SqlPaymentCurrency = (typeof SQL_PAYMENT_CURRENCIES)[number];

export const SQL_PAYMENT_METHOD_ALLOWED_CURRENCIES: Record<
  SqlPaymentMethod,
  readonly SqlPaymentCurrency[]
> = {
  cash_usd: ['USD'],
  cash_bs: ['BS'],
  pago_movil: ['BS'],
  transfer_bs: ['BS'],
  usdt: ['USDT'],
  card: ['BS', 'USD'],
};

/**
 * Moneda predeterminada por método de pago canónico.
 * Para validar si un par método/moneda es permitido, usar `isAllowedSqlPaymentCurrency`.
 */
export const SQL_PAYMENT_METHOD_CURRENCY: Record<SqlPaymentMethod, SqlPaymentCurrency> = {
  cash_usd: 'USD',
  cash_bs: 'BS',
  pago_movil: 'BS',
  transfer_bs: 'BS',
  usdt: 'USDT',
  card: 'BS',
};

export function isAllowedSqlPaymentCurrency(
  method: SqlPaymentMethod,
  currency: SqlPaymentCurrency
): boolean {
  const allowed = SQL_PAYMENT_METHOD_ALLOWED_CURRENCIES[method];
  return Boolean(allowed && allowed.includes(currency));
}

export const SQL_EXCHANGE_RATE_CODES = ['bcv_usd', 'euro', 'usdt'] as const;
export type SqlExchangeRateCode = (typeof SQL_EXCHANGE_RATE_CODES)[number];

// Application-level aliases preserved for domain compatibility.
export type CurrencyCode = 'USD' | 'VES' | 'EUR' | 'USDT';
export type AppRole = 'owner' | 'admin' | 'cajero' | 'almacen';
export type PaymentMethod =
  | 'CASH_USD'
  | 'CASH_VES'
  | 'PAGO_MOVIL'
  | 'TRANSFER_VES'
  | 'USDT_BINANCE'
  | 'CARD';

export type TenantRow = Database['public']['Tables']['tenants']['Row'];
export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type ProductCategoryRow = Database['public']['Tables']['product_categories']['Row'];
export type ProductRow = Database['public']['Tables']['products']['Row'];
export type InventoryMovementRow = Database['public']['Tables']['inventory_movements']['Row'];
export type ProductStockAlertRow = Database['public']['Views']['product_stock_alerts']['Row'];
export type DeliveryNoteRow = Database['public']['Tables']['delivery_notes']['Row'];
export type DeliveryNoteItemRow = Database['public']['Tables']['delivery_note_items']['Row'];
export type DeliveryNoteRefundRow = Database['public']['Tables']['delivery_note_refunds']['Row'];
export type PaymentRow = Database['public']['Tables']['payments']['Row'];
