import type { AppSupabaseClient } from '../client/server';
import type { Database } from '../types/database';

export type CommercialReportOptions = {
  from?: string;
  to?: string;
  topLimit?: number;
};

export type CommercialReportSummary = {
  total_notes_count: number;
  completed_count: number;
  voided_count: number;
  gross_completed_sales_usd: number;
  voided_sales_usd: number;
  refunds_count: number;
  refunds_usd: number;
  payments_collected_usd: number;
  change_delivered_usd: number;
  cash_net_inflow_usd: number;
};

export type CommercialReportDayRow = {
  day: string;
  completed_count: number;
  voided_count: number;
  completed_usd: number;
  voided_usd: number;
};

export type CommercialReportPaymentMethodRow = {
  method: string;
  currency: string;
  payments_count: number;
  collected_original: number;
  collected_usd: number;
  refunds_count: number;
  refunded_original: number;
  refunded_usd: number;
  net_original: number;
  net_usd: number;
};

export type CommercialReportTopProductRow = {
  product_id: string;
  product_name: string;
  unit: string;
  qty_sold: number;
  revenue_usd: number;
  sales_count: number;
};

export type CommercialReport = {
  period: {
    from: string;
    to: string;
  };
  summary: CommercialReportSummary;
  sales_by_day: CommercialReportDayRow[];
  payments_by_method: CommercialReportPaymentMethodRow[];
  top_products: CommercialReportTopProductRow[];
};

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round4(value: number) {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Consulta el reporte comercial agregado en PostgreSQL (sin N+1 ni truncamiento de filas).
 */
export async function getCommercialReport(
  client: AppSupabaseClient,
  tenantId: string,
  options: CommercialReportOptions = {}
): Promise<{ data: CommercialReport | null; error: unknown }> {
  const args: Database['public']['Functions']['get_commercial_report']['Args'] = {
    p_tenant_id: tenantId,
  };
  if (options.from) args.p_from = options.from;
  if (options.to) args.p_to = options.to;
  if (options.topLimit !== undefined) args.p_top_limit = options.topLimit;

  const { data, error } = await client.rpc('get_commercial_report', args);
  return {
    data: (data as unknown as CommercialReport | null) ?? null,
    error,
  };
}

/**
 * Agregador determinista equivalente a `public.get_commercial_report` (00012),
 * útil para pruebas de coherencia contra ventas y cierre de caja sin duplicar datos.
 */
export function buildCommercialReportFromRows(input: {
  from: string;
  to: string;
  topLimit?: number;
  notes: Array<{
    id: string;
    status: string;
    total_usd: number;
    change_usd: number;
    created_at: string;
  }>;
  items: Array<{
    delivery_note_id: string;
    product_id: string;
    product_name_snapshot: string;
    unit_snapshot: string;
    qty: number;
    line_total_usd: number;
  }>;
  payments: Array<{
    payment_kind: string;
    method: string;
    currency: string;
    amount_original: number;
    amount_usd_equivalent: number;
    created_at: string;
  }>;
  refunds: Array<{
    method: string;
    currency: string;
    amount_original: number;
    amount_usd_equivalent: number;
    created_at: string;
  }>;
}): CommercialReport {
  const fromMs = Date.parse(input.from);
  const toMs = Date.parse(input.to);
  const inRange = (iso: string) => {
    const ms = Date.parse(iso);
    return ms >= fromMs && ms < toMs;
  };
  const topLimit = Math.min(Math.max(input.topLimit ?? 10, 1), 50);

  const rangeNotes = input.notes.filter((n) => inRange(n.created_at));
  const completedNoteIds = new Set<string>();

  let completedCount = 0;
  let voidedCount = 0;
  let grossCompletedUsd = 0;
  let voidedSalesUsd = 0;
  let changeDeliveredUsd = 0;

  const dayMap = new Map<string, CommercialReportDayRow>();

  for (const note of rangeNotes) {
    const day = new Date(note.created_at).toISOString().slice(0, 10);
    const bucket = dayMap.get(day) ?? {
      day,
      completed_count: 0,
      voided_count: 0,
      completed_usd: 0,
      voided_usd: 0,
    };
    changeDeliveredUsd += Number(note.change_usd ?? 0);
    if (note.status === 'completed') {
      completedNoteIds.add(note.id);
      completedCount += 1;
      grossCompletedUsd += Number(note.total_usd ?? 0);
      bucket.completed_count += 1;
      bucket.completed_usd = round2(bucket.completed_usd + Number(note.total_usd ?? 0));
    } else if (note.status === 'voided') {
      voidedCount += 1;
      voidedSalesUsd += Number(note.total_usd ?? 0);
      bucket.voided_count += 1;
      bucket.voided_usd = round2(bucket.voided_usd + Number(note.total_usd ?? 0));
    }
    dayMap.set(day, bucket);
  }

  const methodMap = new Map<string, CommercialReportPaymentMethodRow>();
  let paymentsCollectedUsd = 0;
  for (const payment of input.payments) {
    if (payment.payment_kind !== 'sale_payment' || !inRange(payment.created_at)) continue;
    paymentsCollectedUsd += Number(payment.amount_usd_equivalent ?? 0);
    const key = `${payment.method}\u0000${payment.currency}`;
    const row = methodMap.get(key) ?? {
      method: payment.method,
      currency: payment.currency,
      payments_count: 0,
      collected_original: 0,
      collected_usd: 0,
      refunds_count: 0,
      refunded_original: 0,
      refunded_usd: 0,
      net_original: 0,
      net_usd: 0,
    };
    row.payments_count += 1;
    row.collected_original = round2(row.collected_original + Number(payment.amount_original ?? 0));
    row.collected_usd = round2(row.collected_usd + Number(payment.amount_usd_equivalent ?? 0));
    methodMap.set(key, row);
  }

  let refundsCount = 0;
  let refundsUsd = 0;
  for (const refund of input.refunds) {
    if (!inRange(refund.created_at)) continue;
    refundsCount += 1;
    refundsUsd += Number(refund.amount_usd_equivalent ?? 0);
    const key = `${refund.method}\u0000${refund.currency}`;
    const row = methodMap.get(key) ?? {
      method: refund.method,
      currency: refund.currency,
      payments_count: 0,
      collected_original: 0,
      collected_usd: 0,
      refunds_count: 0,
      refunded_original: 0,
      refunded_usd: 0,
      net_original: 0,
      net_usd: 0,
    };
    row.refunds_count += 1;
    row.refunded_original = round2(row.refunded_original + Number(refund.amount_original ?? 0));
    row.refunded_usd = round2(row.refunded_usd + Number(refund.amount_usd_equivalent ?? 0));
    methodMap.set(key, row);
  }

  const paymentsByMethod = [...methodMap.values()]
    .map((row) => ({
      ...row,
      net_original: round2(row.collected_original - row.refunded_original),
      net_usd: round2(row.collected_usd - row.refunded_usd),
    }))
    .sort((a, b) => a.method.localeCompare(b.method) || a.currency.localeCompare(b.currency));

  const productMap = new Map<
    string,
    {
      product_id: string;
      product_name: string;
      unit: string;
      qty_sold: number;
      revenue_usd: number;
      noteIds: Set<string>;
    }
  >();

  for (const item of input.items) {
    if (!completedNoteIds.has(item.delivery_note_id)) continue;
    const entry = productMap.get(item.product_id) ?? {
      product_id: item.product_id,
      product_name: item.product_name_snapshot,
      unit: item.unit_snapshot,
      qty_sold: 0,
      revenue_usd: 0,
      noteIds: new Set<string>(),
    };
    entry.qty_sold = round4(entry.qty_sold + Number(item.qty ?? 0));
    entry.revenue_usd = round2(entry.revenue_usd + Number(item.line_total_usd ?? 0));
    entry.noteIds.add(item.delivery_note_id);
    productMap.set(item.product_id, entry);
  }

  const topProducts = [...productMap.values()]
    .map(({ noteIds, ...rest }) => ({ ...rest, sales_count: noteIds.size }))
    .sort(
      (a, b) =>
        b.revenue_usd - a.revenue_usd ||
        b.qty_sold - a.qty_sold ||
        a.product_name.localeCompare(b.product_name)
    )
    .slice(0, topLimit);

  return {
    period: { from: input.from, to: input.to },
    summary: {
      total_notes_count: completedCount + voidedCount,
      completed_count: completedCount,
      voided_count: voidedCount,
      gross_completed_sales_usd: round2(grossCompletedUsd),
      voided_sales_usd: round2(voidedSalesUsd),
      refunds_count: refundsCount,
      refunds_usd: round2(refundsUsd),
      payments_collected_usd: round2(paymentsCollectedUsd),
      change_delivered_usd: round2(changeDeliveredUsd),
      cash_net_inflow_usd: round2(paymentsCollectedUsd - changeDeliveredUsd - refundsUsd),
    },
    sales_by_day: [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)),
    payments_by_method: paymentsByMethod,
    top_products: topProducts,
  };
}
