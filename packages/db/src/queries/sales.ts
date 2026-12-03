import type { AppSupabaseClient } from '../client/server';
import type { Database, Json, SqlPaymentCurrency, SqlPaymentMethod } from '../types/database';

export type DeliveryNoteListOptions = {
  status?: string;
  customerId?: string;
  limit?: number;
};

export type DeliveryNoteItemInput = {
  productId: string;
  qty: number;
  unitPriceUsd?: number;
};

export type DeliveryNotePaymentInput = {
  method: SqlPaymentMethod;
  currency: SqlPaymentCurrency;
  amountOriginal: number;
  exchangeRateUsed?: number;
  referenceCode?: string | null;
};

export type CreateDeliveryNoteInput = {
  customerId?: string | null;
  items: DeliveryNoteItemInput[];
  payments?: DeliveryNotePaymentInput[];
  ivaRate?: number;
  notes?: string | null;
  rateBcvUsd?: number | null;
  rateEuro?: number | null;
  rateUsdt?: number | null;
};

export type RegisterDeliveryNoteRefundInput = {
  deliveryNoteId: string;
  amountOriginal: number;
  currency: SqlPaymentCurrency;
  method: SqlPaymentMethod;
  exchangeRateUsed: number;
  reason: string;
};

function jsonObject(entries: Record<string, Json | undefined>): { [key: string]: Json | undefined } {
  const object: { [key: string]: Json | undefined } = {};
  for (const key of Object.keys(entries)) {
    const value = entries[key];
    if (value !== undefined) {
      object[key] = value;
    }
  }
  return object;
}

function itemsToJson(items: DeliveryNoteItemInput[]): Json {
  return items.map((item) =>
    jsonObject({
      product_id: item.productId,
      qty: item.qty,
      unit_price_usd: item.unitPriceUsd,
    })
  );
}

function paymentsToJson(payments: DeliveryNotePaymentInput[]): Json {
  return payments.map((payment) =>
    jsonObject({
      method: payment.method,
      currency: payment.currency,
      amount_original: payment.amountOriginal,
      exchange_rate_used: payment.exchangeRateUsed,
      reference_code: payment.referenceCode ?? undefined,
    })
  );
}

const DELIVERY_NOTE_DETAIL_SELECT = `
  *,
  customers!fk_delivery_notes_tenant_customer (
    id,
    name,
    document_id,
    phone
  ),
  delivery_note_items!fk_delivery_note_items_tenant_note (*),
  payments!fk_payments_tenant_delivery_note (*),
  delivery_note_refunds!fk_delivery_note_refunds_tenant_note (*)
`;

const DELIVERY_NOTE_LIST_SELECT = `
  *,
  customers!fk_delivery_notes_tenant_customer (
    id,
    name,
    document_id
  )
`;

/**
 * Notas de entrega del tenant. Equivalente funcional al antiguo listado de `sales`.
 */
export async function getDeliveryNotes(
  client: AppSupabaseClient,
  tenantId: string,
  options: DeliveryNoteListOptions = {}
) {
  let query = client
    .from('delivery_notes')
    .select(DELIVERY_NOTE_LIST_SELECT)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (options.status) {
    query = query.eq('status', options.status);
  }

  if (options.customerId) {
    query = query.eq('customer_id', options.customerId);
  }

  if (options.limit) {
    query = query.limit(options.limit);
  }

  return query;
}

/**
 * Compatibilidad con el nombre antiguo: las ventas viven en `delivery_notes`.
 */
export async function getSales(
  client: AppSupabaseClient,
  tenantId: string,
  options: DeliveryNoteListOptions = {}
) {
  return getDeliveryNotes(client, tenantId, options);
}

export async function getDeliveryNoteById(
  client: AppSupabaseClient,
  tenantId: string,
  deliveryNoteId: string
) {
  return client
    .from('delivery_notes')
    .select(DELIVERY_NOTE_DETAIL_SELECT)
    .eq('tenant_id', tenantId)
    .eq('id', deliveryNoteId)
    .maybeSingle();
}

export async function getDeliveryNoteItems(
  client: AppSupabaseClient,
  tenantId: string,
  deliveryNoteId: string
) {
  return client
    .from('delivery_note_items')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('delivery_note_id', deliveryNoteId)
    .order('created_at', { ascending: true });
}

export async function getDeliveryNotePayments(
  client: AppSupabaseClient,
  tenantId: string,
  deliveryNoteId: string
) {
  return client
    .from('payments')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('delivery_note_id', deliveryNoteId)
    .order('created_at', { ascending: true });
}

export async function getDeliveryNoteRefunds(
  client: AppSupabaseClient,
  tenantId: string,
  deliveryNoteId: string
) {
  return client
    .from('delivery_note_refunds')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('delivery_note_id', deliveryNoteId)
    .order('created_at', { ascending: false });
}

export async function createDeliveryNote(
  client: AppSupabaseClient,
  tenantId: string,
  input: CreateDeliveryNoteInput
) {
  const args: Database['public']['Functions']['create_delivery_note']['Args'] = {
    p_tenant_id: tenantId,
    p_items: itemsToJson(input.items),
  };

  if (input.customerId) args.p_customer_id = input.customerId;
  if (input.payments && input.payments.length > 0) {
    args.p_payments = paymentsToJson(input.payments);
  }
  if (input.ivaRate !== undefined) args.p_iva_rate = input.ivaRate;
  if (input.notes) args.p_notes = input.notes;
  if (input.rateBcvUsd != null) args.p_rate_bcv_usd = input.rateBcvUsd;
  if (input.rateEuro != null) args.p_rate_euro = input.rateEuro;
  if (input.rateUsdt != null) args.p_rate_usdt = input.rateUsdt;

  return client.rpc('create_delivery_note', args);
}

export async function voidDeliveryNote(
  client: AppSupabaseClient,
  tenantId: string,
  deliveryNoteId: string,
  voidReason: string
) {
  const args: Database['public']['Functions']['void_delivery_note']['Args'] = {
    p_tenant_id: tenantId,
    p_delivery_note_id: deliveryNoteId,
    p_void_reason: voidReason,
  };

  return client.rpc('void_delivery_note', args);
}

export async function registerDeliveryNoteRefund(
  client: AppSupabaseClient,
  tenantId: string,
  input: RegisterDeliveryNoteRefundInput
) {
  const args: Database['public']['Functions']['register_delivery_note_refund']['Args'] = {
    p_tenant_id: tenantId,
    p_delivery_note_id: input.deliveryNoteId,
    p_amount_original: input.amountOriginal,
    p_currency: input.currency,
    p_method: input.method,
    p_exchange_rate_used: input.exchangeRateUsed,
    p_reason: input.reason,
  };

  return client.rpc('register_delivery_note_refund', args);
}
