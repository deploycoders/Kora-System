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
      total.amountOriginal += row.amount_original;
      total.amountUsdEquivalent += row.amount_usd_equivalent;
      total.count += 1;
      totals.set(key, total);
    }
    return [...totals.values()];
  };

  const cashPayments = (paymentResult.data ?? []).filter((payment) => !payment.is_voided);
  const cashRefunds = refundResult.data ?? [];

  return {
    data: {
      session: sessionResult.data,
      payments: cashPayments,
      refunds: cashRefunds,
      sales: salesResult.data ?? [],
      closure: closureResult.data,
      paymentsByMethodCurrency: sumByMethodAndCurrency(cashPayments),
      refundsByMethodCurrency: sumByMethodAndCurrency(cashRefunds),
    },
    error: null,
  };
}
