import type {
  AppRole,
  CashDeliveryNote,
  CashPayment,
  CashRefund,
  CashRegisterSession,
  ExpectedCashSummary,
} from '@kora/db';
import { normalizeSearchText } from '@/lib/search/normalize-search';

export type CashChannelKey = keyof ExpectedCashSummary;

export type CashChannelDescriptor = {
  key: CashChannelKey;
  label: string;
  shortLabel: string;
  currency: 'USD' | 'BS' | 'USDT';
  prefix: string;
  suffix: string;
  isCash: boolean;
  group: 'physical_cash' | 'digital';
};

export const CASH_CHANNELS: ReadonlyArray<CashChannelDescriptor> = [
  {
    key: 'cash_usd',
    label: 'Efectivo USD',
    shortLabel: 'Efectivo USD',
    currency: 'USD',
    prefix: '$',
    suffix: '',
    isCash: true,
    group: 'physical_cash',
  },
  {
    key: 'cash_bs',
    label: 'Efectivo Bs. (VES)',
    shortLabel: 'Efectivo Bs.',
    currency: 'BS',
    prefix: '',
    suffix: ' Bs.',
    isCash: true,
    group: 'physical_cash',
  },
  {
    key: 'pago_movil_bs',
    label: 'Pago móvil (Bs.)',
    shortLabel: 'Pago móvil',
    currency: 'BS',
    prefix: '',
    suffix: ' Bs.',
    isCash: false,
    group: 'digital',
  },
  {
    key: 'transfer_bs',
    label: 'Transferencia Bs.',
    shortLabel: 'Transferencia',
    currency: 'BS',
    prefix: '',
    suffix: ' Bs.',
    isCash: false,
    group: 'digital',
  },
  {
    key: 'card_usd',
    label: 'Tarjeta USD',
    shortLabel: 'Tarjeta USD',
    currency: 'USD',
    prefix: '$',
    suffix: '',
    isCash: false,
    group: 'digital',
  },
  {
    key: 'card_bs',
    label: 'Tarjeta Bs.',
    shortLabel: 'Tarjeta Bs.',
    currency: 'BS',
    prefix: '',
    suffix: ' Bs.',
    isCash: false,
    group: 'digital',
  },
  {
    key: 'usdt',
    label: 'USDT',
    shortLabel: 'USDT',
    currency: 'USDT',
    prefix: '',
    suffix: ' USDT',
    isCash: false,
    group: 'digital',
  },
];

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash_usd: 'Efectivo USD',
  cash_bs: 'Efectivo Bs.',
  pago_movil: 'Pago móvil (Bs.)',
  transfer_bs: 'Transferencia Bs.',
  card: 'Tarjeta',
  usdt: 'USDT',
};

export function formatCashPaymentMethodLabel(method: string, currency?: string | null): string {
  const normalizedMethod = String(method || '').toLowerCase();
  const normalizedCurrency = String(currency || '').toUpperCase();
  if (normalizedMethod === 'card') {
    if (normalizedCurrency === 'USD') return 'Tarjeta USD';
    if (normalizedCurrency === 'BS' || normalizedCurrency === 'VES') return 'Tarjeta Bs.';
    return 'Tarjeta';
  }
  return PAYMENT_METHOD_LABELS[normalizedMethod] ?? method;
}

export type CashViewState = 'no_session' | 'open' | 'closed';

export type DiffClassification = {
  kind: 'balanced' | 'surplus' | 'shortage';
  label: string;
  badgeVariant: 'success' | 'info' | 'danger';
  textToneClass: string;
};

export function roundMoney2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatAmount(value: number, decimals = 2): string {
  return Number(value || 0).toLocaleString('es-VE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatCurrencyAmount(currency: string, value: number): string {
  const absFormatted = formatAmount(Math.abs(value));
  const sign = value < 0 ? '-' : '';
  if (currency === 'USD') return `${sign}$${absFormatted}`;
  if (currency === 'BS' || currency === 'VES') return `${sign}${absFormatted} Bs.`;
  if (currency === 'USDT') return `${sign}${absFormatted} USDT`;
  return `${sign}${absFormatted} ${currency}`;
}

export function formatChannelAmount(channel: CashChannelDescriptor, value: number): string {
  return `${channel.prefix}${formatAmount(value)}${channel.suffix}`;
}

export function formatSignedDiff(channel: CashChannelDescriptor, value: number): string {
  const rounded = roundMoney2(value);
  if (rounded === 0) return `${channel.prefix}0,00${channel.suffix}`;
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}${channel.prefix}${formatAmount(Math.abs(rounded))}${channel.suffix}`;
}

export function formatSignedUsdDiff(value: number): string {
  const rounded = roundMoney2(value);
  if (rounded === 0) return '$0,00';
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}$${formatAmount(Math.abs(rounded))}`;
}

export function classifyDiffState(diff: number): DiffClassification {
  const rounded = roundMoney2(diff);
  if (rounded === 0) {
    return {
      kind: 'balanced',
      label: 'Sin diferencia',
      badgeVariant: 'success',
      textToneClass: 'text-(--success-fg)',
    };
  }
  if (rounded > 0) {
    return {
      kind: 'surplus',
      label: 'Sobrante',
      badgeVariant: 'info',
      textToneClass: 'text-(--info-fg)',
    };
  }
  return {
    kind: 'shortage',
    label: 'Faltante',
    badgeVariant: 'danger',
    textToneClass: 'text-(--danger-fg)',
  };
}

export function formatCashDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Caracas',
  });
}

export function formatCashTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Caracas',
  });
}

export function formatElapsedDuration(
  openedAtIso: string | null | undefined,
  endAtIsoOrMs?: string | number | null
): string | null {
  if (!openedAtIso) return null;
  const startMs = Date.parse(openedAtIso);
  if (!Number.isFinite(startMs)) return null;

  const endMs =
    typeof endAtIsoOrMs === 'number'
      ? endAtIsoOrMs
      : typeof endAtIsoOrMs === 'string'
        ? Date.parse(endAtIsoOrMs)
        : Date.now();
  if (!Number.isFinite(endMs)) return null;

  const diffMs = endMs - startMs;
  if (diffMs < 0) return null;

  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 1) return 'Menos de 1 min';
  if (totalMinutes < 60) return `${totalMinutes} min`;

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours} h ${remMinutes} min` : `${totalHours} h`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days} d ${remHours} h` : `${days} d`;
}

export function parseCashSummaryJson(raw: unknown): ExpectedCashSummary {
  const record =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const readNum = (key: CashChannelKey) => {
    const num = Number(record[key] ?? 0);
    return Number.isFinite(num) ? roundMoney2(num) : 0;
  };
  return {
    cash_usd: readNum('cash_usd'),
    cash_bs: readNum('cash_bs'),
    pago_movil_bs: readNum('pago_movil_bs'),
    transfer_bs: readNum('transfer_bs'),
    card_usd: readNum('card_usd'),
    card_bs: readNum('card_bs'),
    usdt: readNum('usdt'),
  };
}

/**
 * Vista previa informativa del arqueo (idéntica a la fórmula de `close_cash_register`
 * en PostgreSQL). El servidor siempre recalcula y persiste los totales autoritativos.
 */
export function computeClosingPreview(
  expected: ExpectedCashSummary,
  counted: ExpectedCashSummary,
  closingRateBcvUsd: number,
  totalExpectedUsd: number
) {
  const expCardUsd = Number(expected.card_usd ?? 0);
  const expCardBs = Number(expected.card_bs ?? 0);
  const cntCardUsd = Number(counted.card_usd ?? 0);
  const cntCardBs = Number(counted.card_bs ?? 0);

  const diff: ExpectedCashSummary = {
    cash_usd: roundMoney2(counted.cash_usd - expected.cash_usd),
    cash_bs: roundMoney2(counted.cash_bs - expected.cash_bs),
    pago_movil_bs: roundMoney2(counted.pago_movil_bs - expected.pago_movil_bs),
    transfer_bs: roundMoney2(counted.transfer_bs - expected.transfer_bs),
    card_usd: roundMoney2(cntCardUsd - expCardUsd),
    card_bs: roundMoney2(cntCardBs - expCardBs),
    usdt: roundMoney2(counted.usdt - expected.usdt),
  };

  const validRate = Number.isFinite(closingRateBcvUsd) && closingRateBcvUsd > 0;
  const totalCountedUsd = validRate
    ? roundMoney2(
        counted.cash_usd +
          cntCardUsd +
          (counted.cash_bs + counted.pago_movil_bs + counted.transfer_bs + cntCardBs) /
            closingRateBcvUsd +
          counted.usdt
      )
    : null;

  const totalDiffUsd =
    totalCountedUsd !== null ? roundMoney2(totalCountedUsd - totalExpectedUsd) : null;

  return {
    diff,
    totalCountedUsd,
    totalDiffUsd,
  };
}

export type SessionFinancialOverview = {
  opening: {
    usd: number;
    bs: number;
    rateBcvUsd: number;
  };
  inflows: {
    usd: number;
    bs: number;
    usdt: number;
    totalUsdEquivalent: number;
    paymentCount: number;
    salesCount: number;
  };
  outflows: {
    usd: number;
    bs: number;
    usdt: number;
    changeUsd: number;
    changeBs: number;
    refundUsd: number;
    refundBs: number;
    refundUsdt: number;
    totalUsdEquivalent: number;
    refundCount: number;
  };
  expected: {
    cashUsd: number;
    cardUsd: number;
    cashBs: number;
    digitalBs: number;
    totalBs: number;
    usdt: number;
    totalExpectedUsd: number;
  };
};

/**
 * Agrupación estrictamente presentacional de los datos reales retornados por
 * `getCashRegisterSessionSummary`, manteniendo separadas las monedas (USD, Bs., USDT)
 * sin alterar ningún cálculo financiero del backend.
 */
export function computeSessionFinancialOverview(input: {
  session: Pick<CashRegisterSession, 'opening_cash_usd' | 'opening_cash_bs' | 'opening_rate_bcv_usd'>;
  payments: ReadonlyArray<Pick<CashPayment, 'currency' | 'amount_original' | 'amount_usd_equivalent'>>;
  refunds: ReadonlyArray<Pick<CashRefund, 'currency' | 'amount_original' | 'amount_usd_equivalent'>>;
  salesCount: number;
  changeDelivered: { usd: number; bs: number; totalUsdEquivalent: number };
  expectedSummary: ExpectedCashSummary;
  totalExpectedUsd: number;
}): SessionFinancialOverview {
  let inflowUsd = 0;
  let inflowBs = 0;
  let inflowUsdt = 0;
  let inflowUsdEq = 0;

  for (const payment of input.payments) {
    const amount = Number(payment.amount_original ?? 0);
    inflowUsdEq += Number(payment.amount_usd_equivalent ?? 0);
    if (payment.currency === 'USD') inflowUsd += amount;
    else if (payment.currency === 'BS') inflowBs += amount;
    else if (payment.currency === 'USDT') inflowUsdt += amount;
  }

  let refundUsd = 0;
  let refundBs = 0;
  let refundUsdt = 0;
  let refundUsdEq = 0;

  for (const refund of input.refunds) {
    const amount = Number(refund.amount_original ?? 0);
    refundUsdEq += Number(refund.amount_usd_equivalent ?? 0);
    if (refund.currency === 'USD') refundUsd += amount;
    else if (refund.currency === 'BS') refundBs += amount;
    else if (refund.currency === 'USDT') refundUsdt += amount;
  }

  const changeUsd = Number(input.changeDelivered.usd ?? 0);
  const changeBs = Number(input.changeDelivered.bs ?? 0);
  const changeUsdEq = Number(input.changeDelivered.totalUsdEquivalent ?? 0);

  const expectedCardUsd = Number(input.expectedSummary.card_usd ?? 0);
  const expectedCardBs = Number(input.expectedSummary.card_bs ?? 0);
  const digitalBs = roundMoney2(
    input.expectedSummary.pago_movil_bs +
      input.expectedSummary.transfer_bs +
      expectedCardBs
  );
  const totalBs = roundMoney2(input.expectedSummary.cash_bs + digitalBs);

  return {
    opening: {
      usd: roundMoney2(Number(input.session.opening_cash_usd ?? 0)),
      bs: roundMoney2(Number(input.session.opening_cash_bs ?? 0)),
      rateBcvUsd: Number(input.session.opening_rate_bcv_usd ?? 0),
    },
    inflows: {
      usd: roundMoney2(inflowUsd),
      bs: roundMoney2(inflowBs),
      usdt: roundMoney2(inflowUsdt),
      totalUsdEquivalent: roundMoney2(inflowUsdEq),
      paymentCount: input.payments.length,
      salesCount: input.salesCount,
    },
    outflows: {
      usd: roundMoney2(changeUsd + refundUsd),
      bs: roundMoney2(changeBs + refundBs),
      usdt: roundMoney2(refundUsdt),
      changeUsd: roundMoney2(changeUsd),
      changeBs: roundMoney2(changeBs),
      refundUsd: roundMoney2(refundUsd),
      refundBs: roundMoney2(refundBs),
      refundUsdt: roundMoney2(refundUsdt),
      totalUsdEquivalent: roundMoney2(changeUsdEq + refundUsdEq),
      refundCount: input.refunds.length,
    },
    expected: {
      cashUsd: roundMoney2(input.expectedSummary.cash_usd),
      cardUsd: roundMoney2(expectedCardUsd),
      cashBs: roundMoney2(input.expectedSummary.cash_bs),
      digitalBs,
      totalBs,
      usdt: roundMoney2(input.expectedSummary.usdt),
      totalExpectedUsd: roundMoney2(input.totalExpectedUsd),
    },
  };
}

export type CashMovementKind = 'inflow' | 'outflow';

export type CashMovementRow = {
  id: string;
  kind: CashMovementKind;
  typeLabel: string;
  method: string;
  methodLabel: string;
  currency: 'USD' | 'BS' | 'USDT' | string;
  amountOriginal: number;
  exchangeRateUsed: number;
  amountUsdEquivalent: number;
  createdAt: string;
  actorName: string;
  description: string;
  referenceCode: string | null;
  deliveryNoteId: string | null;
  noteNumber: number | null;
  isVoided: boolean;
};

export function buildSessionMovements(input: {
  payments: ReadonlyArray<CashPayment>;
  refunds: ReadonlyArray<CashRefund>;
  sales: ReadonlyArray<Pick<CashDeliveryNote, 'id' | 'correlative_number' | 'created_by'>>;
  actorNames: Record<string, string>;
}): CashMovementRow[] {
  const salesById = new Map<
    string,
    Pick<CashDeliveryNote, 'id' | 'correlative_number' | 'created_by'>
  >();
  for (const sale of input.sales) {
    salesById.set(sale.id, sale);
  }

  const resolveActor = (userId: string | null | undefined) => {
    if (!userId) return '—';
    return input.actorNames[userId] ?? `${userId.slice(0, 8)}…`;
  };

  const rows: CashMovementRow[] = [];

  for (const payment of input.payments) {
    const linkedSale = payment.delivery_note_id ? salesById.get(payment.delivery_note_id) : undefined;
    const actorId = payment.created_by ?? linkedSale?.created_by ?? null;
    const noteNumber = linkedSale?.correlative_number ?? null;
    const descriptionParts: string[] = [];
    if (noteNumber !== null) descriptionParts.push(`Nota #${noteNumber}`);
    if (payment.reference_code) descriptionParts.push(`Ref. ${payment.reference_code}`);

    rows.push({
      id: `pay-${payment.id}`,
      kind: 'inflow',
      typeLabel: 'Cobro de venta',
      method: payment.method,
      methodLabel: formatCashPaymentMethodLabel(payment.method, payment.currency),
      currency: payment.currency,
      amountOriginal: roundMoney2(Number(payment.amount_original ?? 0)),
      exchangeRateUsed: Number(payment.exchange_rate_used ?? 0),
      amountUsdEquivalent: roundMoney2(Number(payment.amount_usd_equivalent ?? 0)),
      createdAt: payment.created_at,
      actorName: resolveActor(actorId),
      description:
        descriptionParts.length > 0
          ? descriptionParts.join(' · ')
          : formatCashPaymentMethodLabel(payment.method, payment.currency),
      referenceCode: payment.reference_code ?? null,
      deliveryNoteId: payment.delivery_note_id ?? null,
      noteNumber,
      isVoided: Boolean(payment.is_voided),
    });
  }

  for (const refund of input.refunds) {
    const linkedSale = refund.delivery_note_id ? salesById.get(refund.delivery_note_id) : undefined;
    const noteNumber = linkedSale?.correlative_number ?? null;
    const prefix = noteNumber !== null ? `Nota #${noteNumber} · ` : '';

    rows.push({
      id: `ref-${refund.id}`,
      kind: 'outflow',
      typeLabel: 'Reembolso',
      method: refund.method,
      methodLabel: formatCashPaymentMethodLabel(refund.method, refund.currency),
      currency: refund.currency,
      amountOriginal: roundMoney2(Number(refund.amount_original ?? 0)),
      exchangeRateUsed: Number(refund.exchange_rate_used ?? 0),
      amountUsdEquivalent: roundMoney2(Number(refund.amount_usd_equivalent ?? 0)),
      createdAt: refund.created_at,
      actorName: resolveActor(refund.created_by),
      description: `${prefix}${refund.reason}`,
      referenceCode: null,
      deliveryNoteId: refund.delivery_note_id ?? null,
      noteNumber,
      isVoided: false,
    });
  }

  // Más recientes primero para lectura operativa rápida
  rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return rows;
}

export type CashMovementFilter = {
  query: string;
  kind: 'all' | CashMovementKind;
  currency: 'all' | 'USD' | 'BS' | 'USDT';
  method: 'all' | string;
};

export function filterSessionMovements(
  rows: ReadonlyArray<CashMovementRow>,
  filter: CashMovementFilter
): CashMovementRow[] {
  const normalizedQuery = normalizeSearchText(filter.query);

  return rows.filter((row) => {
    if (filter.kind !== 'all' && row.kind !== filter.kind) return false;
    if (filter.currency !== 'all' && row.currency !== filter.currency) return false;
    if (filter.method !== 'all' && row.method !== filter.method) return false;

    if (normalizedQuery) {
      const haystack = normalizeSearchText(
        [
          row.typeLabel,
          row.methodLabel,
          row.currency,
          row.description,
          row.referenceCode ?? '',
          row.actorName,
          row.noteNumber !== null ? `#${row.noteNumber} nota ${row.noteNumber}` : '',
        ].join(' ')
      );
      if (!haystack.includes(normalizedQuery)) return false;
    }

    return true;
  });
}

export function canUserCloseCashSession(
  session: { opened_by: string; status?: string | null; closed_at?: string | null },
  userId: string,
  role: AppRole
): boolean {
  if (session.status !== 'open' || session.closed_at !== null) return false;
  if (role === 'owner' || role === 'admin') return true;
  if (role === 'cajero' && session.opened_by === userId) return true;
  return false;
}

export function resolveCashViewState(params: {
  hasOpenSession: boolean;
  hasClosedHistory: boolean;
}): CashViewState {
  if (params.hasOpenSession) return 'open';
  if (params.hasClosedHistory) return 'closed';
  return 'no_session';
}
