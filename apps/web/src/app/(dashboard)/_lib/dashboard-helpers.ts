import { getCaracasDayBoundsIso, type ResolvedEffectiveRate } from '@kora/domain';
import type {
  CashRegisterSession,
  CommercialReportDayRow,
  CommercialReportSummary,
} from '@kora/db';

export type DashboardCashStatus = {
  state: 'open' | 'closed' | 'no_session';
  label: string;
  detail: string;
};

export type DashboardTodaySalesMetric = {
  available: boolean;
  totalSoldUsd: number | null;
  completedCount: number | null;
  voidedCount: number | null;
  netCashInflowUsd: number | null;
  avgTicketUsd: number | null;
};

export type DashboardDailyBar = {
  day: string;
  shortLabel: string;
  completedUsd: number;
  completedCount: number;
  isToday: boolean;
  heightPct: number;
};

const CARACAS_OFFSET_MS = 4 * 60 * 60 * 1000;

export function resolveDashboardTodayBounds(now: Date = new Date()) {
  return getCaracasDayBoundsIso(now);
}

/**
 * Calcula un rango inclusivo de `days` días calendario en zona horaria America/Caracas
 * terminando hoy, devolviendo los límites ISO y la lista ordenada de fechas `YYYY-MM-DD`.
 */
export function resolveDashboardPeriodBounds(days: number = 7, now: Date = new Date()) {
  const safeDays = Math.max(1, Math.min(31, Math.floor(days)));
  const today = getCaracasDayBoundsIso(now);
  const [y, m, d] = today.dateStr.split('-').map(Number);

  const orderedDates: string[] = [];
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(y, m - 1, d - offset));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    orderedDates.push(`${yy}-${mm}-${dd}`);
  }

  const firstDate = orderedDates[0];
  const [fy, fm, fd] = firstDate.split('-').map(Number);
  const fromUtc = new Date(Date.UTC(fy, fm - 1, fd, 0, 0, 0, 0) + CARACAS_OFFSET_MS);

  return {
    fromDateStr: firstDate,
    toDateStr: today.dateStr,
    fromIso: fromUtc.toISOString(),
    toIso: today.toIso,
    orderedDates,
  };
}

const WEEKDAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/**
 * Construye una serie diaria real de N días (sin inventar valores) para el mini-gráfico
 * de evolución de ventas del Dashboard.
 */
export function buildDashboardDailySeries(
  orderedDates: readonly string[],
  rows: readonly CommercialReportDayRow[] | null | undefined,
  todayDateStr: string
): {
  bars: DashboardDailyBar[];
  totalUsd: number;
  totalCount: number;
  maxUsd: number;
} {
  const byDay = new Map<string, CommercialReportDayRow>();
  for (const row of rows ?? []) {
    if (row?.day) {
      byDay.set(String(row.day).slice(0, 10), row);
    }
  }

  let maxUsd = 0;
  let totalUsd = 0;
  let totalCount = 0;

  const raw = orderedDates.map((dateStr) => {
    const match = byDay.get(dateStr);
    const completedUsd = match ? Number(match.completed_usd ?? 0) : 0;
    const completedCount = match ? Number(match.completed_count ?? 0) : 0;
    if (completedUsd > maxUsd) maxUsd = completedUsd;
    totalUsd += completedUsd;
    totalCount += completedCount;

    const [yy, mm, dd] = dateStr.split('-').map(Number);
    const weekday = WEEKDAY_SHORT[new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay()] ?? '';
    return {
      day: dateStr,
      shortLabel: dateStr === todayDateStr ? 'Hoy' : weekday,
      completedUsd: Math.round((completedUsd + Number.EPSILON) * 100) / 100,
      completedCount,
      isToday: dateStr === todayDateStr,
    };
  });

  const bars: DashboardDailyBar[] = raw.map((item) => ({
    ...item,
    heightPct:
      maxUsd > 0 && item.completedUsd > 0
        ? Math.max(12, Math.round((item.completedUsd / maxUsd) * 100))
        : 0,
  }));

  return {
    bars,
    totalUsd: Math.round((totalUsd + Number.EPSILON) * 100) / 100,
    totalCount,
    maxUsd: Math.round((maxUsd + Number.EPSILON) * 100) / 100,
  };
}

export function formatDashboardPaymentMethod(method: string, currency: string): string {
  const normalizedMethod = String(method || '').toLowerCase();
  const normalizedCurrency = String(currency || '').toUpperCase();

  if (normalizedMethod === 'cash_usd' || (normalizedMethod === 'cash' && normalizedCurrency === 'USD')) {
    return 'Efectivo USD';
  }
  if (
    normalizedMethod === 'cash_bs' ||
    (normalizedMethod === 'cash' && (normalizedCurrency === 'BS' || normalizedCurrency === 'VES'))
  ) {
    return 'Efectivo Bs.';
  }
  if (normalizedMethod === 'pago_movil' || normalizedMethod === 'pago_movil_bs') {
    return 'Pago móvil';
  }
  if (normalizedMethod === 'transfer' || normalizedMethod === 'transfer_bs') {
    return 'Transferencia Bs.';
  }
  if (
    normalizedMethod === 'card' ||
    normalizedMethod === 'card_usd' ||
    normalizedMethod === 'card_bs' ||
    normalizedMethod === 'pos'
  ) {
    if (normalizedMethod === 'card_usd' || normalizedCurrency === 'USD') {
      return 'Tarjeta USD';
    }
    if (
      normalizedMethod === 'card_bs' ||
      normalizedCurrency === 'BS' ||
      normalizedCurrency === 'VES'
    ) {
      return 'Tarjeta Bs.';
    }
    return 'Tarjeta';
  }
  if (normalizedMethod === 'usdt') {
    return 'USDT';
  }
  if (normalizedMethod === 'zelle') {
    return 'Zelle';
  }
  return `${method}${currency ? ` (${normalizedCurrency})` : ''}`;
}

/**
 * Resuelve el estado real de caja para el dashboard, distinguiendo explícitamente:
 * - Caja abierta
 * - Caja cerrada (existe al menos un cierre previo)
 * - Sin caja abierta (negocio nuevo sin sesiones)
 */
export function resolveDashboardCashStatus(input: {
  openSession: CashRegisterSession | null;
  latestHistorySession: CashRegisterSession | null;
}): DashboardCashStatus {
  if (input.openSession) {
    const openedLabel = new Date(input.openSession.opened_at).toLocaleString('es-VE', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'America/Caracas',
    });
    return {
      state: 'open',
      label: 'Caja abierta',
      detail: `Abierta el ${openedLabel}`,
    };
  }

  if (input.latestHistorySession && input.latestHistorySession.closed_at) {
    const closedLabel = new Date(input.latestHistorySession.closed_at).toLocaleString('es-VE', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'America/Caracas',
    });
    return {
      state: 'closed',
      label: 'Caja cerrada',
      detail: `Último cierre: ${closedLabel}`,
    };
  }

  return {
    state: 'no_session',
    label: 'Sin caja abierta',
    detail: 'No se han abierto sesiones de caja todavía.',
  };
}

/**
 * Distingue explícitamente entre `0` (valor real de un día sin ventas) y
 * `no disponible` (error de consulta o rol sin acceso comercial).
 */
export function resolveDashboardTodaySalesMetric(input: {
  summary: CommercialReportSummary | null;
  hasError: boolean;
}): DashboardTodaySalesMetric {
  if (input.hasError || !input.summary) {
    return {
      available: false,
      totalSoldUsd: null,
      completedCount: null,
      voidedCount: null,
      netCashInflowUsd: null,
      avgTicketUsd: null,
    };
  }

  const totalSoldUsd = Number(input.summary.gross_completed_sales_usd ?? 0);
  const completedCount = Number(input.summary.completed_count ?? 0);

  return {
    available: true,
    totalSoldUsd,
    completedCount,
    voidedCount: Number(input.summary.voided_count ?? 0),
    netCashInflowUsd: Number(input.summary.cash_net_inflow_usd ?? 0),
    avgTicketUsd:
      completedCount > 0
        ? Math.round((totalSoldUsd / completedCount + Number.EPSILON) * 100) / 100
        : null,
  };
}

/**
 * Formatea la tasa BCV activa distinguiendo "No disponible" de un valor numérico válido.
 */
export function formatDashboardRateCard(rate: ResolvedEffectiveRate | null): {
  available: boolean;
  numericValue: number | null;
  displayValue: string;
  subtitle: string;
} {
  if (!rate || !Number.isFinite(rate.rate_value) || rate.rate_value <= 0) {
    return {
      available: false,
      numericValue: null,
      displayValue: 'No disponible',
      subtitle: 'Sin tasa BCV USD registrada todavía',
    };
  }

  const formatted = rate.rate_value.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });

  const originText =
    rate.origin === 'official_global'
      ? `Oficial BCV${rate.effective_date ? ` · ${rate.effective_date}` : ''}`
      : rate.origin === 'tenant_manual_override'
        ? 'Ajuste manual del negocio'
        : 'Tasa manual del negocio';

  return {
    available: true,
    numericValue: rate.rate_value,
    displayValue: `${formatted} Bs.`,
    subtitle: originText,
  };
}
