import type { Database } from '../../../../supabase/database.types.generated';

export type { Database } from '../../../../supabase/database.types.generated';
export type Json = import('../../../../supabase/database.types.generated').Json;

// Application-level aliases; database table and RPC contracts live only in generated types.
export type CurrencyCode = 'USD' | 'VES' | 'EUR' | 'USDT';
export type AppRole = 'owner' | 'admin' | 'cajero' | 'almacen';
export type PaymentMethod =
  | 'CASH_USD'
  | 'CASH_VES'
  | 'PAGO_MOVIL'
  | 'TRANSFER_VES'
  | 'USDT_BINANCE';

export type TenantRow = Database['public']['Tables']['tenants']['Row'];
export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type ProductRow = Database['public']['Tables']['products']['Row'];
export type InventoryMovementRow = Database['public']['Tables']['inventory_movements']['Row'];
export type ProductStockAlertRow = Database['public']['Views']['product_stock_alerts']['Row'];
export type DeliveryNoteRow = Database['public']['Tables']['delivery_notes']['Row'];
export type DeliveryNoteItemRow = Database['public']['Tables']['delivery_note_items']['Row'];
export type DeliveryNoteRefundRow = Database['public']['Tables']['delivery_note_refunds']['Row'];
export type PaymentRow = Database['public']['Tables']['payments']['Row'];
