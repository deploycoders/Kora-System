import type { AppSupabaseClient } from '../client/server';
import type { Database, Json } from '../types/database';
import type { PostgrestError } from '@supabase/supabase-js';

export type CashRegisterSession = Database['public']['Tables']['cash_register_sessions']['Row'];
export type CashClosure = Database['public']['Tables']['cash_closures']['Row'];
export type CashPayment = Database['public']['Tables']['payments']['Row'];
export type CashRefund = Database['public']['Tables']['delivery_note_refunds']['Row'];
export type CashDeliveryNote = Database['public']['Tables']['delivery_notes']['Row'];

export type OpenCashRegisterInput = {
  openingCashBs: number;
  openingCashUsd: number;
  openingRateBcvUsd: number;
};

export type CloseCashRegisterInput = {
  sessionId: string;
  countedSummary: Json;
  closingRateBcvUsd: number;
  notes?: string;
};

export function getOpenCashRegister(client: AppSupabaseClient, tenantId: string) {
  return client.from('cash_register_sessions').select('*').eq('tenant_id', tenantId).is('closed_at', null).maybeSingle();
}

export function getCashRegisterSession(client: AppSupabaseClient, tenantId: string, sessionId: string) {
  return client.from('cash_register_sessions').select('*').eq('tenant_id', tenantId).eq('id', sessionId).maybeSingle();
}

export function getCashRegisterHistory(client: AppSupabaseClient, tenantId: string, limit = 50) {
  return client.from('cash_register_sessions').select('*').eq('tenant_id', tenantId).order('opened_at', { ascending: false }).limit(limit);
}

export function getCashClosureForSession(client: AppSupabaseClient, tenantId: string, sessionId: string) {
  return client.from('cash_closures').select('*').eq('tenant_id', tenantId).eq('session_id', sessionId).maybeSingle();
}

export function getCashPaymentsForSession(client: AppSupabaseClient, tenantId: string, sessionId: string) {
  return client.from('payments').select('*').eq('tenant_id', tenantId).eq('session_id', sessionId).order('created_at', { ascending: true });
}

export function getCashRefundsForSession(client: AppSupabaseClient, tenantId: string, sessionId: string) {
  return client.from('delivery_note_refunds').select('*').eq('tenant_id', tenantId).eq('session_id', sessionId).order('created_at', { ascending: true });
}

export function getCashSalesForSession(client: AppSupabaseClient, tenantId: string, sessionId: string) {
  return client.from('delivery_notes').select('*').eq('tenant_id', tenantId).eq('session_id', sessionId).order('created_at', { ascending: true });
}

export function openCashRegister(client: AppSupabaseClient, tenantId: string, input: OpenCashRegisterInput) {
  const args: Database['public']['Functions']['open_cash_register']['Args'] = {
    p_tenant_id: tenantId,
    p_opening_cash_bs: input.openingCashBs,
    p_opening_cash_usd: input.openingCashUsd,
    p_opening_rate_bcv_usd: input.openingRateBcvUsd,
  };
  return client.rpc('open_cash_register', args);
}

export async function closeCashRegister(
  client: AppSupabaseClient,
  tenantId: string,
  input: CloseCashRegisterInput
): Promise<{ data: string | null; error: PostgrestError | Error | null }> {
  const { data: session, error: sessionError } = await getCashRegisterSession(client, tenantId, input.sessionId);
  if (sessionError) return { data: null, error: sessionError };
  if (!session || session.closed_at !== null) {
    return { data: null, error: new Error('Cash register session is not open for this tenant') };
  }

  const args: Database['public']['Functions']['close_cash_register']['Args'] = {
    p_tenant_id: tenantId,
    p_session_id: input.sessionId,
    p_counted_summary: input.countedSummary,
    p_closing_rate_bcv_usd: input.closingRateBcvUsd,
    p_notes: input.notes,
  };
  return client.rpc('close_cash_register', args);
}

export type ExpectedCashSummary = {
  cash_usd: number;
  cash_bs: number;
  pago_movil_bs: number;
  transfer_bs: number;
  card_usd: number;
  card_bs: number;
  usdt: number;
};

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function getCashRegisterSessionSummary(client: AppSupabaseClient, tenantId: string, sessionId: string) {
  const [sessionResult, paymentResult, refundResult, salesResult, closureResult] = await Promise.all([
    getCashRegisterSession(client, tenantId, sessionId),
    getCashPaymentsForSession(client, tenantId, sessionId),
    getCashRefundsForSession(client, tenantId, sessionId),
    getCashSalesForSession(client, tenantId, sessionId),
    getCashClosureForSession(client, tenantId, sessionId),
  ]);

  const error = sessionResult.error ?? paymentResult.error ?? refundResult.error ?? salesResult.error ?? closureResult.error;
  if (error) return { data: null, error };
  if (!sessionResult.data) return { data: null, error: new Error('Cash register session not found') };

  const sumByMethodAndCurrency = (rows: Array<Pick<CashPayment, 'method' | 'currency' | 'amount_original' | 'amount_usd_equivalent'>>) => {
    const totals = new Map<string, { method: string; currency: string; amountOriginal: number; amountUsdEquivalent: number; count: number }>();
    for (const row of rows) {
      const key = `${row.method}\u0000${row.currency}`;
      const total = totals.get(key) ?? {
        method: row.method,
        currency: row.currency,
        amountOriginal: 0,
        amountUsdEquivalent: 0,
        count: 0,
      };
      total.amountOriginal = round2(total.amountOriginal + Number(row.amount_original ?? 0));
      total.amountUsdEquivalent = round2(total.amountUsdEquivalent + Number(row.amount_usd_equivalent ?? 0));
      total.count += 1;
      totals.set(key, total);
    }
    return [...totals.values()];
  };

  // Coherente exactamente con public.close_cash_register (00001:1502-1670):
  // - Se incluyen TODOS los pagos con payment_kind = 'sale_payment' de la sesión,
  //   AUNQUE is_voided = true (el dinero sí ingresó originalmente).
  // - Los egresos reales por ventas anuladas se descuentan vía delivery_note_refunds.
  // - El cambio entregado físicamente (delivery_notes.change_amount_original / change_usd)
  //   también se descuenta aunque la nota haya sido anulada posteriormente.
  const salePayments = (paymentResult.data ?? []).filter(
    (payment) => (payment.payment_kind ?? 'sale_payment') === 'sale_payment'
  );
  const cashRefunds = refundResult.data ?? [];
  const sales = salesResult.data ?? [];
  const session = sessionResult.data;

  let payCashUsd = 0;
  let payCashBs = 0;
  let payPagoMovil = 0;
  let payTransferBs = 0;
  let payCardUsd = 0;
  let payCardBs = 0;
  let payUsdt = 0;
  let totalPaymentsUsd = 0;

  for (const payment of salePayments) {
    const amountOriginal = Number(payment.amount_original ?? 0);
    totalPaymentsUsd += Number(payment.amount_usd_equivalent ?? 0);
    if (payment.method === 'cash_usd' && payment.currency === 'USD') payCashUsd += amountOriginal;
    else if (payment.method === 'cash_bs' && payment.currency === 'BS') payCashBs += amountOriginal;
    else if (payment.method === 'pago_movil' && payment.currency === 'BS') payPagoMovil += amountOriginal;
    else if (payment.method === 'transfer_bs' && payment.currency === 'BS') payTransferBs += amountOriginal;
    else if (payment.method === 'card' && payment.currency === 'USD') payCardUsd += amountOriginal;
    else if (payment.method === 'card' && payment.currency === 'BS') payCardBs += amountOriginal;
    else if (payment.method === 'usdt' && payment.currency === 'USDT') payUsdt += amountOriginal;
  }

  let refundCashUsd = 0;
  let refundCashBs = 0;
  let refundPagoMovil = 0;
  let refundTransferBs = 0;
  let refundCardUsd = 0;
  let refundCardBs = 0;
  let refundUsdt = 0;
  let totalRefundsUsd = 0;

  for (const refund of cashRefunds) {
    const amountOriginal = Number(refund.amount_original ?? 0);
    totalRefundsUsd += Number(refund.amount_usd_equivalent ?? 0);
    if (refund.method === 'cash_usd' && refund.currency === 'USD') refundCashUsd += amountOriginal;
    else if (refund.method === 'cash_bs' && refund.currency === 'BS') refundCashBs += amountOriginal;
    else if (refund.method === 'pago_movil' && refund.currency === 'BS') refundPagoMovil += amountOriginal;
    else if (refund.method === 'transfer_bs' && refund.currency === 'BS') refundTransferBs += amountOriginal;
    else if (refund.method === 'card' && refund.currency === 'USD') refundCardUsd += amountOriginal;
    else if (refund.method === 'card' && refund.currency === 'BS') refundCardBs += amountOriginal;
    else if (refund.method === 'usdt' && refund.currency === 'USDT') refundUsdt += amountOriginal;
  }

  let changeUsd = 0;
  let changeBs = 0;
  let totalChangeUsdEquivalent = 0;

  for (const note of sales) {
    const changeOriginal = Number(note.change_amount_original ?? 0);
    totalChangeUsdEquivalent += Number(note.change_usd ?? 0);
    if (note.change_currency === 'USD') changeUsd += changeOriginal;
    else if (note.change_currency === 'BS') changeBs += changeOriginal;
  }

  const openingCashUsd = Number(session.opening_cash_usd ?? 0);
  const openingCashBs = Number(session.opening_cash_bs ?? 0);
  const openingRateBcvUsd = Number(session.opening_rate_bcv_usd ?? 0);

  const expectedSummary: ExpectedCashSummary = {
    cash_usd: round2(openingCashUsd + payCashUsd - changeUsd - refundCashUsd),
    cash_bs: round2(openingCashBs + payCashBs - changeBs - refundCashBs),
    pago_movil_bs: round2(payPagoMovil - refundPagoMovil),
    transfer_bs: round2(payTransferBs - refundTransferBs),
    card_usd: round2(payCardUsd - refundCardUsd),
    card_bs: round2(payCardBs - refundCardBs),
    usdt: round2(payUsdt - refundUsdt),
  };

  const openingBsInUsd = openingRateBcvUsd > 0 ? openingCashBs / openingRateBcvUsd : 0;
  const totalExpectedUsd = round2(
    openingCashUsd + openingBsInUsd + totalPaymentsUsd - totalChangeUsdEquivalent - totalRefundsUsd
  );

  return {
    data: {
      session,
      payments: salePayments,
      refunds: cashRefunds,
      sales,
      closure: closureResult.data,
      paymentsByMethodCurrency: sumByMethodAndCurrency(salePayments),
      refundsByMethodCurrency: sumByMethodAndCurrency(cashRefunds),
      changeDelivered: {
        usd: round2(changeUsd),
        bs: round2(changeBs),
        totalUsdEquivalent: round2(totalChangeUsdEquivalent),
      },
      expectedSummary,
      totalExpectedUsd,
    },
    error: null,
  };
}
