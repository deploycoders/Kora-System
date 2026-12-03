import type { AppRole, ExpectedCashSummary } from '@kora/db';

export type CashChannelKey = keyof ExpectedCashSummary;

export type CashChannelDescriptor = {
  key: CashChannelKey;
  label: string;
  currency: 'USD' | 'BS' | 'USDT';
  prefix: string;
  suffix: string;
  isCash: boolean;
};

export const CASH_CHANNELS: ReadonlyArray<CashChannelDescriptor> = [
  {
    key: 'cash_usd',
    label: 'Efectivo USD',
    currency: 'USD',
    prefix: '$',
    suffix: '',
    isCash: true,
  },
  {
    key: 'cash_bs',
    label: 'Efectivo Bs. (VES)',
    currency: 'BS',
    prefix: '',
    suffix: ' Bs.',
    isCash: true,
  },
  {
    key: 'pago_movil_bs',
    label: 'Pago móvil (Bs.)',
    currency: 'BS',
    prefix: '',
    suffix: ' Bs.',
    isCash: false,
  },
  {
    key: 'transfer_bs',
    label: 'Transferencia Bs.',
    currency: 'BS',
    prefix: '',
    suffix: ' Bs.',
    isCash: false,
  },
  {
    key: 'usdt',
    label: 'USDT',
    currency: 'USDT',
    prefix: '',
    suffix: ' USDT',
    isCash: false,
  },
];

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash_usd: 'Efectivo USD',
  cash_bs: 'Efectivo Bs.',
  pago_movil: 'Pago móvil (Bs.)',
  transfer_bs: 'Transferencia Bs.',
  usdt: 'USDT',
};

export type CashViewState = 'no_session' | 'open' | 'closed';

export function roundMoney2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatAmount(value: number, decimals = 2): string {
  return Number(value || 0).toLocaleString('es-VE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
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
  const diff: ExpectedCashSummary = {
    cash_usd: roundMoney2(counted.cash_usd - expected.cash_usd),
    cash_bs: roundMoney2(counted.cash_bs - expected.cash_bs),
    pago_movil_bs: roundMoney2(counted.pago_movil_bs - expected.pago_movil_bs),
    transfer_bs: roundMoney2(counted.transfer_bs - expected.transfer_bs),
    usdt: roundMoney2(counted.usdt - expected.usdt),
  };

  const validRate = Number.isFinite(closingRateBcvUsd) && closingRateBcvUsd > 0;
  const totalCountedUsd = validRate
    ? roundMoney2(
        counted.cash_usd +
          (counted.cash_bs + counted.pago_movil_bs + counted.transfer_bs) / closingRateBcvUsd +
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
