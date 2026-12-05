import {
  getCashClosures,
  getCashRegisterHistory,
  getCommercialReport,
  getCustomers,
  getInventoryMovements,
  getProducts,
  getProductStockAlerts,
  getTenantCustomerPurchaseSummaries,
  type AppSupabaseClient,
  type CashClosure,
  type CashRegisterSession,
  type CommercialReport,
  type CommercialReportPaymentMethodRow,
  type CommercialReportTopProductRow,
  type CustomerPurchaseSummaryRow,
  type CustomerRow,
  type ProductRow,
  type ProductStockAlertRow,
} from '@kora/db';
import { DEFAULT_PRODUCT_UNIT, getCaracasDayBoundsIso } from '@kora/domain';

export type ReportPresetKey =
  | 'today'
  | '7d'
  | '30d'
  | 'this_month'
  | 'prev_month'
  | '90d'
  | 'custom';

export type ReportCurrencyFilter = 'all' | 'USD' | 'BS' | 'USDT';
export type ReportMethodFilter =
  | 'all'
  | 'cash_usd'
  | 'cash_bs'
  | 'pago_movil'
  | 'transfer_bs'
  | 'card'
  | 'usdt';

export type ReportSectionKey =
  | 'summary'
  | 'sales'
  | 'payments'
  | 'products'
  | 'cash'
  | 'customers';

export interface ReportFilterInput {
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  compare?: boolean;
  currency?: string | null;
  method?: string | null;
}

export interface ResolvedReportRange {
  preset: ReportPresetKey;
  fromDate: string;
  toDate: string;
  fromIso: string;
  toIso: string;
  dayCount: number;
  prevFromDate: string;
  prevToDate: string;
  prevFromIso: string;
  prevToIso: string;
}

export interface ReportDailyPoint {
  day: string;
  shortLabel: string;
  completedCount: number;
  voidedCount: number;
  completedUsd: number;
  voidedUsd: number;
}

export interface ReportCurrencyTotal {
  currency: 'USD' | 'BS' | 'USDT' | string;
  paymentsCount: number;
  collectedOriginal: number;
  refundsCount: number;
  refundedOriginal: number;
  netOriginal: number;
  netUsdEquivalent: number;
}

export interface ReportPeriodComparison {
  salesDeltaPct: number | null;
  completedCountDeltaPct: number | null;
  avgTicketDeltaPct: number | null;
  cashNetDeltaPct: number | null;
  refundsDeltaPct: number | null;
}

export interface ReportMovedProductRow {
  productId: string;
  productName: string;
  sku: string | null;
  unit: string;
  quantityDecimals?: number;
  movementsCount: number;
  totalIn: number;
  totalOut: number;
  netDelta: number;
}

export interface ReportInventorySnapshot {
  totalActiveProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  inventoryCostValueUsd: number;
}

export interface ReportCashSessionRow {
  id: string;
  openedAt: string;
  closedAt: string | null;
  status: 'open' | 'closed';
  openingCashUsd: number;
  openingCashBs: number;
  openingRateBcvUsd: number;
  closingRateBcvUsd: number | null;
  expectedUsd: number | null;
  countedUsd: number | null;
  diffUsd: number | null;
  notes: string | null;
}

export interface ReportCashSummary {
  sessionsCount: number;
  openCount: number;
  closedCount: number;
  closuresCount: number;
  totalExpectedUsd: number;
  totalCountedUsd: number;
  totalDiffUsd: number;
  closuresWithDiffCount: number;
}

export interface ReportTopCustomerRow {
  id: string;
  name: string;
  documentId: string | null;
  completedPurchases: number;
  totalSpentUsd: number;
  averageTicketUsd: number;
  lastPurchaseAt: string | null;
}

export interface ReportCustomersSummary {
  totalCustomers: number;
  activeCustomers: number;
  newInPeriodCount: number;
  activeBuyersCount: number;
  totalHistoricalRevenueUsd: number;
}

export interface ReportCustomerRegistrationMonth {
  month: string;
  label: string;
  count: number;
}

export interface TenantReportBundle {
  business: {
    id: string;
    name: string;
    rif: string | null;
    defaultIva: number;
    logoUrl: string | null;
  };
  generatedAt: string;
  filters: {
    preset: ReportPresetKey;
    fromDate: string;
    toDate: string;
    fromIso: string;
    toIso: string;
    dayCount: number;
    compare: boolean;
    prevFromDate: string;
    prevToDate: string;
    currency: ReportCurrencyFilter;
    method: ReportMethodFilter;
    activeFiltersSummary: string;
  };
  capabilities: {
    inventoryEnabled: boolean;
    cashEnabled: boolean;
    customersEnabled: boolean;
  };
  commercial: CommercialReport;
  previousCommercial: CommercialReport | null;
  averageTicketUsd: number | null;
  previousAverageTicketUsd: number | null;
  comparison: ReportPeriodComparison | null;
  dailySeries: ReportDailyPoint[];
  payments: {
    allRows: CommercialReportPaymentMethodRow[];
    filteredRows: CommercialReportPaymentMethodRow[];
    totalsByCurrency: ReportCurrencyTotal[];
  };
  products: {
    topSelling: CommercialReportTopProductRow[];
    topMovedInPeriod: ReportMovedProductRow[];
    inventorySnapshot: ReportInventorySnapshot | null;
  };
  cash: {
    summary: ReportCashSummary;
    sessions: ReportCashSessionRow[];
  };
  customers: {
    summary: ReportCustomersSummary;
    topCustomers: ReportTopCustomerRow[];
    registrationsByMonth: ReportCustomerRegistrationMonth[];
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CARACAS_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const VALID_CURRENCIES = new Set<ReportCurrencyFilter>(['all', 'USD', 'BS', 'USDT']);
const VALID_METHODS = new Set<ReportMethodFilter>([
  'all',
  'cash_usd',
  'cash_bs',
  'pago_movil',
  'transfer_bs',
  'card',
  'usdt',
]);
const VALID_PRESETS = new Set<ReportPresetKey>([
  'today',
  '7d',
  '30d',
  'this_month',
  'prev_month',
  '90d',
  'custom',
]);

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateStrToUtcMidnight(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, 0, 0, 0, 0));
}

function addDaysUtc(dateStr: string, days: number): string {
  const dt = parseDateStrToUtcMidnight(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

function isFeatureEnabled(featuresSnapshot: unknown, key: string): boolean {
  if (!featuresSnapshot || typeof featuresSnapshot !== 'object' || Array.isArray(featuresSnapshot)) {
    return true;
  }
  const map = featuresSnapshot as Record<string, unknown>;
  if (key in map && map[key] === false) {
    return false;
  }
  return true;
}

export function normalizeCurrencyFilter(raw: string | null | undefined): ReportCurrencyFilter {
  const val = String(raw ?? '').trim().toUpperCase();
  if (val === 'USD' || val === 'BS' || val === 'USDT') return val;
  return 'all';
}

export function normalizeMethodFilter(raw: string | null | undefined): ReportMethodFilter {
  const val = String(raw ?? '').trim().toLowerCase() as ReportMethodFilter;
  return VALID_METHODS.has(val) ? val : 'all';
}

export function normalizePreset(raw: string | null | undefined): ReportPresetKey {
  const val = String(raw ?? '').trim().toLowerCase() as ReportPresetKey;
  return VALID_PRESETS.has(val) ? val : '30d';
}

export function resolveReportDateRange(
  input: Pick<ReportFilterInput, 'preset' | 'from' | 'to'>,
  now: Date = new Date()
): { ok: true; range: ResolvedReportRange } | { ok: false; error: string } {
  const todayStr = getCaracasDayBoundsIso(now).dateStr;
  const [ty, tm] = todayStr.split('-').map(Number);

  const hasCustomDates =
    Boolean(input.from && DATE_RE.test(input.from)) ||
    Boolean(input.to && DATE_RE.test(input.to));

  let preset: ReportPresetKey = input.preset
    ? normalizePreset(input.preset)
    : hasCustomDates
      ? 'custom'
      : '30d';

  let fromDate: string;
  let toDate: string;

  if (preset === 'custom') {
    const rawFrom = input.from?.trim() ?? '';
    const rawTo = input.to?.trim() ?? '';
    if (rawFrom && !DATE_RE.test(rawFrom)) {
      return { ok: false, error: 'La fecha de inicio no es válida (usa YYYY-MM-DD).' };
    }
    if (rawTo && !DATE_RE.test(rawTo)) {
      return { ok: false, error: 'La fecha de fin no es válida (usa YYYY-MM-DD).' };
    }
    toDate = rawTo || todayStr;
    fromDate = rawFrom || addDaysUtc(toDate, -29);
  } else if (preset === 'today') {
    fromDate = todayStr;
    toDate = todayStr;
  } else if (preset === '7d') {
    toDate = todayStr;
    fromDate = addDaysUtc(todayStr, -6);
  } else if (preset === '90d') {
    toDate = todayStr;
    fromDate = addDaysUtc(todayStr, -89);
  } else if (preset === 'this_month') {
    fromDate = `${ty}-${String(tm).padStart(2, '0')}-01`;
    toDate = todayStr;
  } else if (preset === 'prev_month') {
    const firstPrev = new Date(Date.UTC(ty!, tm! - 2, 1));
    const lastPrev = new Date(Date.UTC(ty!, tm! - 1, 0));
    fromDate = formatUtcDate(firstPrev);
    toDate = formatUtcDate(lastPrev);
  } else {
    preset = '30d';
    toDate = todayStr;
    fromDate = addDaysUtc(todayStr, -29);
  }

  const fromMidnight = parseDateStrToUtcMidnight(fromDate);
  const toMidnight = parseDateStrToUtcMidnight(toDate);

  if (Number.isNaN(fromMidnight.getTime()) || Number.isNaN(toMidnight.getTime())) {
    return { ok: false, error: 'El rango de fechas indicado no es válido.' };
  }
  if (fromMidnight.getTime() > toMidnight.getTime()) {
    return { ok: false, error: 'La fecha de inicio no puede ser posterior a la fecha de fin.' };
  }

  const dayCount = Math.round((toMidnight.getTime() - fromMidnight.getTime()) / DAY_MS) + 1;
  if (dayCount > 366) {
    return { ok: false, error: 'El rango máximo permitido por consulta es de 366 días.' };
  }

  // Límites en hora oficial de Venezuela (UTC-4) para coherencia con el Dashboard.
  const fromIso = new Date(fromMidnight.getTime() + CARACAS_OFFSET_MS).toISOString();
  const toIso = new Date(toMidnight.getTime() + DAY_MS + CARACAS_OFFSET_MS).toISOString();

  const prevToDate = addDaysUtc(fromDate, -1);
  const prevFromDate = addDaysUtc(fromDate, -dayCount);
  const prevFromIso = new Date(
    parseDateStrToUtcMidnight(prevFromDate).getTime() + CARACAS_OFFSET_MS
  ).toISOString();
  const prevToIso = fromIso;

  return {
    ok: true,
    range: {
      preset,
      fromDate,
      toDate,
      fromIso,
      toIso,
      dayCount,
      prevFromDate,
      prevToDate,
      prevFromIso,
      prevToIso,
    },
  };
}

const MONTH_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export function buildContinuousDailySeries(
  fromDate: string,
  toDate: string,
  rows: readonly CommercialReport['sales_by_day'][number][]
): ReportDailyPoint[] {
  const byDay = new Map<string, CommercialReport['sales_by_day'][number]>();
  for (const row of rows) {
    if (row?.day) {
      byDay.set(String(row.day).slice(0, 10), row);
    }
  }

  const startMs = parseDateStrToUtcMidnight(fromDate).getTime();
  const endMs = parseDateStrToUtcMidnight(toDate).getTime();
  const points: ReportDailyPoint[] = [];

  for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
    const dt = new Date(ms);
    const dayStr = formatUtcDate(dt);
    const match = byDay.get(dayStr);
    const dayNum = String(dt.getUTCDate()).padStart(2, '0');
    const monthLabel = MONTH_SHORT_ES[dt.getUTCMonth()] ?? '';

    points.push({
      day: dayStr,
      shortLabel: `${dayNum} ${monthLabel}`,
      completedCount: Number(match?.completed_count ?? 0),
      voidedCount: Number(match?.voided_count ?? 0),
      completedUsd: round2(Number(match?.completed_usd ?? 0)),
      voidedUsd: round2(Number(match?.voided_usd ?? 0)),
    });
  }

  return points;
}

export function filterPaymentRows(
  rows: readonly CommercialReportPaymentMethodRow[],
  currency: ReportCurrencyFilter,
  method: ReportMethodFilter
): CommercialReportPaymentMethodRow[] {
  return rows.filter((row) => {
    if (currency !== 'all' && String(row.currency).toUpperCase() !== currency) {
      return false;
    }
    if (method !== 'all' && String(row.method).toLowerCase() !== method) {
      return false;
    }
    return true;
  });
}

/**
 * Agrupa totales estrictamente por moneda original (USD, BS, USDT) sin sumar monedas distintas.
 */
export function aggregatePaymentsByCurrency(
  rows: readonly CommercialReportPaymentMethodRow[]
): ReportCurrencyTotal[] {
  const map = new Map<string, ReportCurrencyTotal>();
  for (const row of rows) {
    const currency = String(row.currency || '').toUpperCase() || 'USD';
    const existing = map.get(currency) ?? {
      currency,
      paymentsCount: 0,
      collectedOriginal: 0,
      refundsCount: 0,
      refundedOriginal: 0,
      netOriginal: 0,
      netUsdEquivalent: 0,
    };
    existing.paymentsCount += Number(row.payments_count ?? 0);
    existing.collectedOriginal = round2(
      existing.collectedOriginal + Number(row.collected_original ?? 0)
    );
    existing.refundsCount += Number(row.refunds_count ?? 0);
    existing.refundedOriginal = round2(
      existing.refundedOriginal + Number(row.refunded_original ?? 0)
    );
    existing.netOriginal = round2(existing.netOriginal + Number(row.net_original ?? 0));
    existing.netUsdEquivalent = round2(existing.netUsdEquivalent + Number(row.net_usd ?? 0));
    map.set(currency, existing);
  }

  const order = ['USD', 'BS', 'USDT'];
  return [...map.values()].sort((a, b) => {
    const ia = order.indexOf(a.currency);
    const ib = order.indexOf(b.currency);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.currency.localeCompare(b.currency);
  });
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computePeriodComparison(
  current: CommercialReport,
  previous: CommercialReport | null
): ReportPeriodComparison | null {
  if (!previous) return null;
  const curAvg =
    current.summary.completed_count > 0
      ? current.summary.gross_completed_sales_usd / current.summary.completed_count
      : 0;
  const prevAvg =
    previous.summary.completed_count > 0
      ? previous.summary.gross_completed_sales_usd / previous.summary.completed_count
      : 0;

  return {
    salesDeltaPct: computeDeltaPct(
      current.summary.gross_completed_sales_usd,
      previous.summary.gross_completed_sales_usd
    ),
    completedCountDeltaPct: computeDeltaPct(
      current.summary.completed_count,
      previous.summary.completed_count
    ),
    avgTicketDeltaPct: computeDeltaPct(curAvg, prevAvg),
    cashNetDeltaPct: computeDeltaPct(
      current.summary.cash_net_inflow_usd,
      previous.summary.cash_net_inflow_usd
    ),
    refundsDeltaPct: computeDeltaPct(current.summary.refunds_usd, previous.summary.refunds_usd),
  };
}

export function buildActiveFiltersSummary(params: {
  fromDate: string;
  toDate: string;
  currency: ReportCurrencyFilter;
  method: ReportMethodFilter;
  compare: boolean;
}): string {
  const parts: string[] = [`Período: ${params.fromDate} al ${params.toDate}`];
  if (params.currency !== 'all') {
    parts.push(`Moneda: ${params.currency}`);
  }
  if (params.method !== 'all') {
    parts.push(`Método: ${params.method}`);
  }
  if (params.compare) {
    parts.push('Con comparación de período anterior');
  }
  return parts.join(' · ');
}

type RawInventoryMovement = {
  product_id: string;
  qty_delta: number;
  created_at: string;
  products?: {
    id?: string;
    name?: string;
    sku?: string | null;
    unit?: string;
    quantity_decimals?: number | null;
  } | null;
};

export async function loadTenantReportBundle(params: {
  supabase: AppSupabaseClient;
  tenant: { id: string; name: string; rif: string | null; default_iva: number };
  featuresSnapshot: unknown;
  filters: ReportFilterInput;
  now?: Date;
}): Promise<{ ok: true; bundle: TenantReportBundle } | { ok: false; error: string }> {
  const now = params.now ?? new Date();
  const rangeResult = resolveReportDateRange(params.filters, now);
  if (!rangeResult.ok) {
    return { ok: false, error: rangeResult.error };
  }

  const { range } = rangeResult;
  const currency = normalizeCurrencyFilter(params.filters.currency);
  const method = normalizeMethodFilter(params.filters.method);
  const compare = Boolean(params.filters.compare);

  const inventoryEnabled = isFeatureEnabled(params.featuresSnapshot, 'inventory');
  const cashEnabled = isFeatureEnabled(params.featuresSnapshot, 'cash_register');
  const customersEnabled = isFeatureEnabled(params.featuresSnapshot, 'customers');

  const tenantId = params.tenant.id;

  const [
    commercialRes,
    prevCommercialRes,
    productsRes,
    alertsRes,
    movementsRes,
    sessionsRes,
    closuresRes,
    customersRes,
    customerSummariesRes,
  ] = await Promise.all([
    getCommercialReport(params.supabase, tenantId, {
      from: range.fromIso,
      to: range.toIso,
      topLimit: 50,
    }),
    compare
      ? getCommercialReport(params.supabase, tenantId, {
          from: range.prevFromIso,
          to: range.prevToIso,
          topLimit: 10,
        })
      : Promise.resolve({ data: null, error: null }),
    inventoryEnabled
      ? getProducts(params.supabase, tenantId)
      : Promise.resolve({ data: [] as ProductRow[], error: null }),
    inventoryEnabled
      ? getProductStockAlerts(params.supabase, tenantId)
      : Promise.resolve({ data: [] as ProductStockAlertRow[], error: null }),
    inventoryEnabled
      ? getInventoryMovements(params.supabase, tenantId, { limit: 250 })
      : Promise.resolve({ data: [], error: null }),
    cashEnabled
      ? getCashRegisterHistory(params.supabase, tenantId, 100)
      : Promise.resolve({ data: [] as CashRegisterSession[], error: null }),
    cashEnabled
      ? getCashClosures(params.supabase, tenantId)
      : Promise.resolve({ data: [] as CashClosure[], error: null }),
    customersEnabled
      ? getCustomers(params.supabase, tenantId)
      : Promise.resolve({ data: [] as CustomerRow[], error: null }),
    customersEnabled
      ? getTenantCustomerPurchaseSummaries(params.supabase, tenantId)
      : Promise.resolve({ data: [] as CustomerPurchaseSummaryRow[], error: null }),
  ]);

  if (commercialRes.error || !commercialRes.data) {
    return {
      ok: false,
      error: 'No se pudo cargar el reporte comercial para el período seleccionado.',
    };
  }

  const commercial = commercialRes.data;
  const previousCommercial = !prevCommercialRes.error ? prevCommercialRes.data : null;

  const averageTicketUsd =
    commercial.summary.completed_count > 0
      ? round2(commercial.summary.gross_completed_sales_usd / commercial.summary.completed_count)
      : null;

  const previousAverageTicketUsd =
    previousCommercial && previousCommercial.summary.completed_count > 0
      ? round2(
          previousCommercial.summary.gross_completed_sales_usd /
            previousCommercial.summary.completed_count
        )
      : null;

  const dailySeries = buildContinuousDailySeries(
    range.fromDate,
    range.toDate,
    commercial.sales_by_day
  );

  const filteredPayments = filterPaymentRows(commercial.payments_by_method, currency, method);
  const totalsByCurrency = aggregatePaymentsByCurrency(filteredPayments);

  // Inventario y productos con mayor movimiento en el período
  const fromMs = Date.parse(range.fromIso);
  const toMs = Date.parse(range.toIso);
  let inventorySnapshot: ReportInventorySnapshot | null = null;
  let topMovedInPeriod: ReportMovedProductRow[] = [];

  if (inventoryEnabled) {
    const productRows = (productsRes.data ?? []) as ProductRow[];
    const alertRows = (alertsRes.data ?? []) as ProductStockAlertRow[];
    let totalActiveProducts = 0;
    let outOfStockCount = 0;
    let inventoryCostValueUsd = 0;

    for (const p of productRows) {
      if (!p.is_active) continue;
      totalActiveProducts += 1;
      const stock = Number(p.stock_qty ?? 0);
      const cost = Number(p.cost_usd ?? 0);
      if (stock <= 0) outOfStockCount += 1;
      if (stock > 0 && cost > 0) {
        inventoryCostValueUsd += stock * cost;
      }
    }

    const lowStockCount = alertRows.filter((a) => Number(a.stock_qty ?? 0) > 0).length;

    inventorySnapshot = {
      totalActiveProducts,
      lowStockCount,
      outOfStockCount,
      inventoryCostValueUsd: round2(inventoryCostValueUsd),
    };

    const productDecimalsById = new Map<string, number>();
    for (const p of productRows) {
      productDecimalsById.set(p.id, Number(p.quantity_decimals ?? 0));
    }

    const rawMovements = (movementsRes.data ?? []) as unknown as RawInventoryMovement[];
    const movedMap = new Map<string, ReportMovedProductRow>();
    for (const mov of rawMovements) {
      const ts = Date.parse(mov.created_at);
      if (!Number.isFinite(ts) || ts < fromMs || ts >= toMs) continue;
      const pid = mov.product_id;
      const delta = Number(mov.qty_delta ?? 0);
      const existing = movedMap.get(pid) ?? {
        productId: pid,
        productName: mov.products?.name ?? 'Producto',
        sku: mov.products?.sku ?? null,
        unit: mov.products?.unit ?? DEFAULT_PRODUCT_UNIT,
        quantityDecimals:
          typeof mov.products?.quantity_decimals === 'number'
            ? mov.products.quantity_decimals
            : productDecimalsById.get(pid),
        movementsCount: 0,
        totalIn: 0,
        totalOut: 0,
        netDelta: 0,
      };
      existing.movementsCount += 1;
      if (delta > 0) existing.totalIn = round4(existing.totalIn + delta);
      if (delta < 0) existing.totalOut = round4(existing.totalOut + Math.abs(delta));
      existing.netDelta = round4(existing.netDelta + delta);
      movedMap.set(pid, existing);
    }

    topMovedInPeriod = [...movedMap.values()]
      .sort(
        (a, b) =>
          b.movementsCount - a.movementsCount ||
          b.totalOut + b.totalIn - (a.totalOut + a.totalIn)
      )
      .slice(0, 20);
  }

  // Caja y cierres dentro del período
  const cashSessions: ReportCashSessionRow[] = [];
  const cashSummary: ReportCashSummary = {
    sessionsCount: 0,
    openCount: 0,
    closedCount: 0,
    closuresCount: 0,
    totalExpectedUsd: 0,
    totalCountedUsd: 0,
    totalDiffUsd: 0,
    closuresWithDiffCount: 0,
  };

  if (cashEnabled) {
    const rawSessions = (sessionsRes.data ?? []) as CashRegisterSession[];
    const rawClosures = (closuresRes.data ?? []) as CashClosure[];
    const closureBySessionId = new Map<string, CashClosure>();
    for (const closure of rawClosures) {
      if (closure.session_id) {
        closureBySessionId.set(closure.session_id, closure);
      }
    }

    for (const session of rawSessions) {
      const openedMs = Date.parse(session.opened_at);
      const closedMs = session.closed_at ? Date.parse(session.closed_at) : null;
      const inRange =
        (Number.isFinite(openedMs) && openedMs >= fromMs && openedMs < toMs) ||
        (closedMs !== null && Number.isFinite(closedMs) && closedMs >= fromMs && closedMs < toMs);
      if (!inRange) continue;

      const closure = closureBySessionId.get(session.id) ?? null;
      const isOpen = session.closed_at === null;
      const expectedUsd = closure ? round2(Number(closure.total_expected_usd ?? 0)) : null;
      const countedUsd = closure ? round2(Number(closure.total_counted_usd ?? 0)) : null;
      const diffUsd = closure ? round2(Number(closure.total_diff_usd ?? 0)) : null;

      cashSummary.sessionsCount += 1;
      if (isOpen) cashSummary.openCount += 1;
      else cashSummary.closedCount += 1;

      if (closure) {
        cashSummary.closuresCount += 1;
        cashSummary.totalExpectedUsd = round2(cashSummary.totalExpectedUsd + (expectedUsd ?? 0));
        cashSummary.totalCountedUsd = round2(cashSummary.totalCountedUsd + (countedUsd ?? 0));
        cashSummary.totalDiffUsd = round2(cashSummary.totalDiffUsd + (diffUsd ?? 0));
        if (diffUsd !== null && Math.abs(diffUsd) >= 0.01) {
          cashSummary.closuresWithDiffCount += 1;
        }
      }

      cashSessions.push({
        id: session.id,
        openedAt: session.opened_at,
        closedAt: session.closed_at,
        status: isOpen ? 'open' : 'closed',
        openingCashUsd: round2(Number(session.opening_cash_usd ?? 0)),
        openingCashBs: round2(Number(session.opening_cash_bs ?? 0)),
        openingRateBcvUsd: Number(session.opening_rate_bcv_usd ?? 0),
        closingRateBcvUsd: closure?.closing_rate_bcv_usd
          ? Number(closure.closing_rate_bcv_usd)
          : null,
        expectedUsd,
        countedUsd,
        diffUsd,
        notes: closure?.notes ?? null,
      });
    }
  }

  // Clientes (actividad comercial histórica real + altas en el período)
  const customersSummary: ReportCustomersSummary = {
    totalCustomers: 0,
    activeCustomers: 0,
    newInPeriodCount: 0,
    activeBuyersCount: 0,
    totalHistoricalRevenueUsd: 0,
  };
  let topCustomers: ReportTopCustomerRow[] = [];
  let registrationsByMonth: ReportCustomerRegistrationMonth[] = [];

  if (customersEnabled) {
    const customerRows = (customersRes.data ?? []) as CustomerRow[];
    const summaryRows = (customerSummariesRes.data ?? []) as CustomerPurchaseSummaryRow[];
    const monthBuckets = new Map<string, number>();

    customersSummary.totalCustomers = customerRows.length;
    for (const c of customerRows) {
      if (c.is_active) customersSummary.activeCustomers += 1;
      const createdMs = Date.parse(c.created_at);
      if (Number.isFinite(createdMs)) {
        if (createdMs >= fromMs && createdMs < toMs) {
          customersSummary.newInPeriodCount += 1;
        }
        const monthKey = new Date(createdMs).toISOString().slice(0, 7);
        monthBuckets.set(monthKey, (monthBuckets.get(monthKey) ?? 0) + 1);
      }
    }

    const buyers: ReportTopCustomerRow[] = [];
    for (const row of summaryRows) {
      const completed = Number(row.completed_purchases ?? 0);
      const spent = round2(Number(row.total_spent_usd ?? 0));
      if (completed > 0 && row.customer_id) {
        customersSummary.activeBuyersCount += 1;
        customersSummary.totalHistoricalRevenueUsd = round2(
          customersSummary.totalHistoricalRevenueUsd + spent
        );
        buyers.push({
          id: row.customer_id,
          name: row.customer_name ?? 'Cliente',
          documentId: row.document_id ?? null,
          completedPurchases: completed,
          totalSpentUsd: spent,
          averageTicketUsd: round2(Number(row.average_ticket_usd ?? 0)),
          lastPurchaseAt: row.last_purchase_at ?? null,
        });
      }
    }

    topCustomers = buyers
      .sort((a, b) => b.totalSpentUsd - a.totalSpentUsd || b.completedPurchases - a.completedPurchases)
      .slice(0, 25);

    registrationsByMonth = [...monthBuckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, count]) => {
        const [yy, mm] = month.split('-').map(Number);
        const label = `${MONTH_SHORT_ES[(mm ?? 1) - 1] ?? ''} ${String(yy ?? '').slice(-2)}`;
        return { month, label, count };
      });
  }

  return {
    ok: true,
    bundle: {
      business: {
        id: params.tenant.id,
        name: params.tenant.name,
        rif: params.tenant.rif,
        defaultIva: Number(params.tenant.default_iva ?? 16),
        logoUrl: null,
      },
      generatedAt: now.toISOString(),
      filters: {
        preset: range.preset,
        fromDate: range.fromDate,
        toDate: range.toDate,
        fromIso: range.fromIso,
        toIso: range.toIso,
        dayCount: range.dayCount,
        compare,
        prevFromDate: range.prevFromDate,
        prevToDate: range.prevToDate,
        currency,
        method,
        activeFiltersSummary: buildActiveFiltersSummary({
          fromDate: range.fromDate,
          toDate: range.toDate,
          currency,
          method,
          compare,
        }),
      },
      capabilities: {
        inventoryEnabled,
        cashEnabled,
        customersEnabled,
      },
      commercial,
      previousCommercial,
      averageTicketUsd,
      previousAverageTicketUsd,
      comparison: computePeriodComparison(commercial, previousCommercial),
      dailySeries,
      payments: {
        allRows: commercial.payments_by_method,
        filteredRows: filteredPayments,
        totalsByCurrency,
      },
      products: {
        topSelling: commercial.top_products,
        topMovedInPeriod,
        inventorySnapshot,
      },
      cash: {
        summary: cashSummary,
        sessions: cashSessions,
      },
      customers: {
        summary: customersSummary,
        topCustomers,
        registrationsByMonth,
      },
    },
  };
}
