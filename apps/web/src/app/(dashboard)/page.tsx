import Link from 'next/link';
import { cookies } from 'next/headers';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Package,
  PackageCheck,
  Plus,
  Wallet,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getCashClosureForSession,
  getCashRegisterHistory,
  getCashRegisterSessionSummary,
  getCommercialReport,
  getDeliveryNotes,
  getOpenCashRegister,
  getProductStockAlerts,
  type CashClosure,
  type CashRegisterSession,
  type CustomerRow,
  type DeliveryNoteRow,
  type ProductStockAlertRow,
} from '@kora/db';
import { formatProductQuantityValue } from '@kora/domain';
import { loadTenantEffectiveRates } from '@/lib/rates/tenant-rates-resolver';
import {
  Badge,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
} from '@/components/ui';
import DashboardActivitySection, {
  type DashboardRecentNote,
} from './_components/DashboardActivitySection';
import DashboardInsightsCard from './_components/DashboardInsightsCard';
import {
  buildDashboardDailySeries,
  formatDashboardRateCard,
  resolveDashboardCashStatus,
  resolveDashboardPeriodBounds,
  resolveDashboardTodayBounds,
  resolveDashboardTodaySalesMetric,
} from './_lib/dashboard-helpers';

type RecentNoteRow = DeliveryNoteRow & {
  customers: Pick<CustomerRow, 'id' | 'name' | 'document_id'> | null;
};

function formatUsd(value: number) {
  return `$${Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatBs(value: number) {
  return `${Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Bs.`;
}

function formatSignedUsd(value: number) {
  if (Math.abs(value) < 0.005) return '$0,00';
  const prefix = value > 0 ? '+' : '-';
  return `${prefix}${formatUsd(Math.abs(value))}`;
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Caracas',
  });
}

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para consultar el resumen operativo."
          action={
            <Link
              href="/select-tenant"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Seleccionar negocio
            </Link>
          }
        />
      </Card>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);
  const activeTenantId = context.tenant.id;
  const canViewCommercial =
    context.role === 'owner' || context.role === 'admin' || context.role === 'cajero';

  const now = new Date();
  const todayBounds = resolveDashboardTodayBounds(now);
  const weekBounds = resolveDashboardPeriodBounds(7, now);

  const [
    todayReportRes,
    weekReportRes,
    openSessionRes,
    historyRes,
    ratesBundle,
    stockAlertsRes,
    recentNotesRes,
  ] = await Promise.all([
    canViewCommercial
      ? getCommercialReport(supabase, activeTenantId, {
        from: todayBounds.fromIso,
        to: todayBounds.toIso,
        topLimit: 5,
      })
      : Promise.resolve({ data: null, error: null }),
    canViewCommercial
      ? getCommercialReport(supabase, activeTenantId, {
        from: weekBounds.fromIso,
        to: weekBounds.toIso,
        topLimit: 5,
      })
      : Promise.resolve({ data: null, error: null }),
    getOpenCashRegister(supabase, activeTenantId),
    getCashRegisterHistory(supabase, activeTenantId, 1),
    loadTenantEffectiveRates(supabase, activeTenantId, now),
    getProductStockAlerts(supabase, activeTenantId),
    canViewCommercial
      ? getDeliveryNotes(supabase, activeTenantId, { limit: 10 })
      : Promise.resolve({ data: [] as RecentNoteRow[], error: null }),
  ]);

  const openSession = (openSessionRes.data ?? null) as CashRegisterSession | null;
  const latestHistory = ((historyRes.data ?? []) as CashRegisterSession[])[0] ?? null;

  // Lectura complementaria única y eficiente para enriquecer el widget de Caja
  const [openSummaryRes, latestClosureRes] = await Promise.all([
    canViewCommercial && openSession
      ? getCashRegisterSessionSummary(supabase, activeTenantId, openSession.id)
      : Promise.resolve({ data: null, error: null }),
    canViewCommercial && !openSession && latestHistory?.closed_at
      ? getCashClosureForSession(supabase, activeTenantId, latestHistory.id)
      : Promise.resolve({ data: null, error: null }),
  ]);

  const todaySales = resolveDashboardTodaySalesMetric({
    summary: todayReportRes.data?.summary ?? null,
    hasError: Boolean(todayReportRes.error) || !canViewCommercial,
  });

  const sevenDaySeries = buildDashboardDailySeries(
    weekBounds.orderedDates,
    weekReportRes.data?.sales_by_day ?? null,
    todayBounds.dateStr
  );

  const cashStatus = resolveDashboardCashStatus({
    openSession,
    latestHistorySession: latestHistory,
  });

  const openSummary = openSummaryRes.data;
  const latestClosure = (latestClosureRes.data ?? null) as CashClosure | null;

  const bcvCard = formatDashboardRateCard(ratesBundle.bcvUsdRate);
  const euroCard = formatDashboardRateCard(ratesBundle.euroRate);
  const usdtCard = formatDashboardRateCard(ratesBundle.usdtRate);

  const stockAlerts = (stockAlertsRes.data ?? []) as ProductStockAlertRow[];
  const outOfStockCount = stockAlerts.filter((item) => Number(item.stock_qty ?? 0) <= 0).length;

  const recentNotes = (recentNotesRes.data ?? []) as RecentNoteRow[];
  const serializedNotes: DashboardRecentNote[] = recentNotes.map((note) => ({
    id: note.id,
    correlative_number: note.correlative_number,
    created_at_label: formatDateTime(note.created_at),
    customer_name: note.customers?.name ?? 'Consumidor ocasional',
    status: note.status,
    total_usd: Number(note.total_usd),
    paid_usd: Number(note.paid_usd),
  }));

  const cashBadgeVariant =
    cashStatus.state === 'open'
      ? 'success'
      : cashStatus.state === 'closed'
        ? 'neutral'
        : 'warning';

  const todayBsEquivalent =
    todaySales.available && todaySales.totalSoldUsd !== null && bcvCard.numericValue
      ? todaySales.totalSoldUsd * bcvCard.numericValue
      : null;

  return (
    <div className="space-y-5">
      {/* Barra operativa superior */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary) sm:text-[22px]">
              Resumen operativo
            </h1>
            <Badge variant={cashBadgeVariant} dot>
              {cashStatus.state === 'open'
                ? 'Caja activa'
                : cashStatus.state === 'closed'
                  ? 'Caja cerrada'
                  : 'Sin apertura'}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-(--fg-secondary)">
            {context.tenant.name} · Jornada Venezuela ({todayBounds.dateStr})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewCommercial && (
            <Link
              href="/ventas?modo=nueva"
              className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary) shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:bg-(--bg-primary-hover)"
            >
              <Plus className="size-3.5" strokeWidth={2.2} />
              Nueva venta
            </Link>
          )}
          {canViewCommercial && (
            <Link
              href="/caja"
              className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary) hover:bg-(--bg-surface-subtle)"
            >
              <Wallet className="size-3.5 text-(--fg-muted)" strokeWidth={1.85} />
              {cashStatus.state === 'open' ? 'Gestionar caja' : 'Abrir caja'}
            </Link>
          )}
          <Link
            href="/inventario"
            className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
          >
            <Package className="size-3.5 text-(--fg-muted)" strokeWidth={1.85} />
            Inventario
          </Link>
        </div>
      </div>

      {/* Banda principal asimétrica (12 columnas fluidas) */}
      <section
        aria-label="Centro de control operativo"
        className="grid grid-cols-1 gap-4 xl:grid-cols-12"
      >
        {/* Bloque protagonista: Ventas de hoy + Evolución real 7 días */}
        <Card
          variant="hero"
          className="xl:col-span-5 2xl:col-span-6 p-5 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-medium text-(--fg-hero-muted)">
                Ventas de hoy
              </span>
              <div className="mt-1.5 font-mono text-[2rem] font-bold leading-none tracking-[-0.03em] tabular-nums text-(--fg-hero)">
                {todaySales.available && todaySales.totalSoldUsd !== null
                  ? formatUsd(todaySales.totalSoldUsd)
                  : canViewCommercial
                    ? 'No disponible'
                    : 'Acceso comercial'}
              </div>

              {todaySales.available ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-(--fg-hero-muted)">
                  <span className="tabular-nums">
                    <strong className="font-semibold text-(--fg-hero)">
                      {todaySales.completedCount ?? 0}
                    </strong>{' '}
                    {todaySales.completedCount === 1
                      ? 'nota completada'
                      : 'notas completadas'}
                  </span>
                  {todaySales.avgTicketUsd !== null && (
                    <span className="tabular-nums">
                      Ticket prom.:{' '}
                      <strong className="font-mono font-semibold text-(--fg-hero)">
                        {formatUsd(todaySales.avgTicketUsd)}
                      </strong>
                    </span>
                  )}
                  {todayBsEquivalent !== null && (
                    <span className="font-mono tabular-nums">
                      ≈ {formatBs(todayBsEquivalent)}
                    </span>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs text-(--fg-hero-muted)">
                  {canViewCommercial
                    ? 'No se pudo consultar el resumen de ventas de hoy.'
                    : 'Las cifras de facturación están reservadas para roles comerciales.'}
                </p>
              )}
            </div>

            {canViewCommercial && (
              <Link
                href="/reportes"
                className="kora-pressable inline-flex shrink-0 items-center gap-1 rounded-lg border border-(--border-hero) bg-(--bg-hero-subtle) px-2.5 py-1.5 text-xs font-medium text-(--fg-hero) hover:bg-white/15"
              >
                Ver reportes
                <ArrowUpRight className="size-3.5" />
              </Link>
            )}
          </div>

          {/* Mini-gráfico real de barras: últimos 7 días Venezuela */}
          {canViewCommercial && (
            <div className="border-t border-(--border-hero) pt-4">
              <div className="mb-3 flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-(--fg-hero-muted)">
                  Evolución diaria · últimos 7 días
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-(--fg-hero)">
                  {formatUsd(sevenDaySeries.totalUsd)}
                  <span className="ml-1.5 font-sans text-[11px] font-normal text-(--fg-hero-muted)">
                    ({sevenDaySeries.totalCount}{' '}
                    {sevenDaySeries.totalCount === 1 ? 'venta' : 'ventas'})
                  </span>
                </span>
              </div>

              <div
                className="grid grid-cols-7 items-end gap-2 border-b border-(--border-hero) pb-2"
                role="img"
                aria-label={`Ventas de los últimos 7 días: total ${formatUsd(sevenDaySeries.totalUsd)}`}
              >
                {sevenDaySeries.bars.map((bar) => (
                  <div
                    key={bar.day}
                    title={`${bar.day}: ${formatUsd(bar.completedUsd)} (${bar.completedCount} notas)`}
                    className="flex flex-col items-center gap-1"
                  >
                    <span className="h-3.5 font-mono text-[11px] leading-none tabular-nums text-(--fg-hero-muted)">
                      {bar.completedUsd > 0 ? `$${Math.round(bar.completedUsd)}` : ''}
                    </span>
                    <div className="flex h-14 w-full max-w-6.5 items-end justify-center rounded-t-sm-(--bg-hero-subtle)">
                      <div
                        className={
                          bar.completedUsd > 0
                            ? bar.isToday
                              ? 'w-full rounded-t-sm bg-(--fg-hero)'
                              : 'w-full rounded-t-sm bg-(--fg-hero)/65'
                            : 'w-full h-0.5 rounded-t-xs bg-(--fg-hero)/20'
                        }
                        style={
                          bar.completedUsd > 0 ? { height: `${bar.heightPct}%` } : undefined
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-7 gap-2 text-center">
                {sevenDaySeries.bars.map((bar) => (
                  <span
                    key={`${bar.day}-lbl`}
                    className={
                      bar.isToday
                        ? 'text-[11px] font-semibold text-(--fg-hero)'
                        : 'text-[11px] text-(--fg-hero-muted)'
                    }
                  >
                    {bar.shortLabel}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Bloque 2: Widget operativo de Caja (estructura tipo libro/arqueo, distinta al Hero) */}
        <Card className="xl:col-span-4 2xl:col-span-3 p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-medium text-(--fg-secondary)">
                  Caja y arqueo
                </span>
                <div className="mt-1 text-lg font-semibold tracking-tight text-(--fg-primary)">
                  {cashStatus.label}
                </div>
              </div>
              <Badge variant={cashBadgeVariant} dot>
                {cashStatus.state === 'open'
                  ? 'Activa'
                  : cashStatus.state === 'closed'
                    ? 'Cerrada'
                    : 'Pendiente'}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-(--fg-muted)">{cashStatus.detail}</p>
          </div>

          {/* Desglose real de la sesión activa o del último arqueo persistido */}
          {canViewCommercial && openSummary ? (
            <dl className="divide-y divide-(--border-subtle) border-y border-(--border-subtle) text-xs">
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">Efectivo USD</dt>
                <dd className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                  {formatUsd(openSummary.expectedSummary.cash_usd)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">Efectivo Bs.</dt>
                <dd className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                  {formatBs(openSummary.expectedSummary.cash_bs)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">Total esperado (USD eq.)</dt>
                <dd className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                  {formatUsd(openSummary.totalExpectedUsd)}
                </dd>
              </div>
            </dl>
          ) : canViewCommercial && latestClosure ? (
            <dl className="divide-y divide-(--border-subtle) border-y border-(--border-subtle) text-xs">
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">Esperado en cierre</dt>
                <dd className="font-mono font-medium tabular-nums text-(--fg-primary)">
                  {formatUsd(Number(latestClosure.total_expected_usd ?? 0))}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">Contado declarado</dt>
                <dd className="font-mono font-medium tabular-nums text-(--fg-primary)">
                  {formatUsd(Number(latestClosure.total_counted_usd ?? 0))}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">Diferencia de arqueo</dt>
                <dd
                  className={
                    Number(latestClosure.total_diff_usd ?? 0) === 0
                      ? 'font-mono font-semibold tabular-nums text-(--success-fg)'
                      : Number(latestClosure.total_diff_usd ?? 0) > 0
                        ? 'font-mono font-semibold tabular-nums text-(--info-fg)'
                        : 'font-mono font-semibold tabular-nums text-(--danger-fg)'
                  }
                >
                  {formatSignedUsd(Number(latestClosure.total_diff_usd ?? 0))}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="rounded-lg border border-dashed border-(--border-strong) bg-(--bg-surface-subtle)/60 px-3.5 py-3 text-xs text-(--fg-secondary)">
              {canViewCommercial
                ? 'Abre un turno de caja para registrar cobros y emitir notas de entrega.'
                : 'El control de apertura y cierre de caja corresponde al equipo comercial.'}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-(--fg-muted)">
              {cashStatus.state === 'open'
                ? 'Turno en curso'
                : latestClosure
                  ? 'Último arqueo persistido'
                  : 'Listo para abrir turno'}
            </span>
            {canViewCommercial && (
              <Link
                href="/caja"
                className="inline-flex shrink-0 items-center gap-1 font-medium text-(--fg-primary) hover:underline"
              >
                {cashStatus.state === 'open' ? 'Ir a caja' : 'Abrir caja'}
                <ArrowUpRight className="size-3.5" />
              </Link>
            )}
          </div>
        </Card>

        {/* Bloque 3: Tiras compactas apiladas de telemetría (Tasa BCV + Salud de inventario) */}
        <div className="xl:col-span-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1">
          {/* Tira 1: Tasa BCV y referencias */}
          <Card className="p-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-(--fg-secondary)">
                Tasa BCV (USD)
              </span>
              <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-secondary)">
                <ArrowLeftRight className="size-3.5" strokeWidth={1.85} aria-hidden="true" />
              </span>
            </div>

            <div>
              <div className="font-mono text-xl font-bold tracking-tight tabular-nums text-(--fg-primary)">
                {bcvCard.displayValue}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-(--fg-muted)" title={bcvCard.subtitle}>
                {bcvCard.subtitle}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-(--border-subtle) pt-2.5 text-[11px]">
              <div className="flex min-w-0 items-center gap-2.5 truncate font-mono tabular-nums text-(--fg-muted)">
                {euroCard.available && <span>EUR {euroCard.displayValue}</span>}
                {usdtCard.available && <span>USDT {usdtCard.displayValue}</span>}
                {!euroCard.available && !usdtCard.available && (
                  <span className="font-sans">Referencia principal</span>
                )}
              </div>
              <Link
                href="/tasas"
                className="shrink-0 font-medium text-(--fg-primary) hover:underline"
              >
                Tasas
              </Link>
            </div>
          </Card>

          {/* Tira 2: Salud de inventario */}
          <Card className="p-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-(--fg-secondary)">
                Salud de inventario
              </span>
              <span
                className={
                  stockAlerts.length > 0
                    ? 'grid size-7 shrink-0 place-items-center rounded-lg border border-(--warning-border) bg-(--warning-bg) text-(--warning-fg)'
                    : 'grid size-7 shrink-0 place-items-center rounded-lg border border-(--success-border) bg-(--success-bg) text-(--success-fg)'
                }
              >
                {stockAlerts.length > 0 ? (
                  <AlertTriangle className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <PackageCheck className="size-3.5" strokeWidth={1.9} aria-hidden="true" />
                )}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold tracking-tight tabular-nums text-(--fg-primary)">
                {stockAlertsRes.error ? '—' : stockAlerts.length}
              </span>
              <span className="text-xs text-(--fg-muted)">
                {stockAlerts.length === 1 ? 'producto bajo mínimo' : 'productos bajo mínimo'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-(--border-subtle) pt-2.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                {outOfStockCount > 0 ? (
                  <Badge variant="danger" dot>
                    {outOfStockCount} agotado{outOfStockCount === 1 ? '' : 's'}
                  </Badge>
                ) : (
                  <Badge variant={stockAlerts.length > 0 ? 'warning' : 'success'} dot>
                    {stockAlerts.length > 0 ? 'Requiere reposición' : 'Stock estable'}
                  </Badge>
                )}
              </div>
              <Link
                href="/inventario?stock=low"
                className="shrink-0 font-medium text-(--fg-primary) hover:underline"
              >
                Revisar
              </Link>
            </div>
          </Card>
        </div>
      </section>

      {/* Banda secundaria fluida de 12 columnas */}
      <section
        aria-label="Actividad comercial, alertas y canales de cobro"
        className="grid grid-cols-1 gap-5 xl:grid-cols-12"
      >
        {/* Columna principal: Actividad comercial reciente */}
        <div className="xl:col-span-7 2xl:col-span-8 min-w-0">
          <DashboardActivitySection
            notes={serializedNotes}
            canViewCommercial={canViewCommercial}
            hasError={Boolean(recentNotesRes.error)}
          />
        </div>

        {/* Carril derecho: Alertas de stock + Canales de cobro y top productos */}
        <div className="xl:col-span-5 2xl:col-span-4 min-w-0 space-y-5">
          {/* Alertas de stock bajo */}
          <Card className="overflow-hidden">
            <CardHeader className="flex-nowrap items-start">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <CardTitle className="truncate">Alertas de stock bajo</CardTitle>
                  {stockAlerts.length > 0 && (
                    <Badge variant="warning">{stockAlerts.length}</Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-(--fg-muted)">
                  Productos activos en o por debajo del mínimo
                </p>
              </div>
              <Link
                href="/inventario?stock=low"
                className="kora-pressable inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 py-1.5 text-xs font-medium text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
              >
                Inventario
                <ArrowUpRight className="size-3.5 shrink-0" />
              </Link>
            </CardHeader>

            {stockAlertsRes.error ? (
              <div className="p-4">
                <ErrorState
                  title="No se pudieron consultar las alertas"
                  description="Intenta revisar directamente desde la pantalla de Inventario."
                />
              </div>
            ) : stockAlerts.length > 0 ? (
              <ul className="divide-y divide-(--border-subtle)">
                {stockAlerts.slice(0, 6).map((alert) => {
                  const stockQty = Number(alert.stock_qty ?? 0);
                  const minQty = Number(alert.min_stock_alert ?? 0);
                  const missingQty = Number(alert.missing_quantity ?? 0);
                  const ratioPct =
                    minQty > 0
                      ? Math.max(0, Math.min(100, Math.round((stockQty / minQty) * 100)))
                      : 0;
                  const isOutOfStock = stockQty <= 0;

                  return (
                    <li
                      key={alert.product_id}
                      className="px-5 py-3.5 transition-colors hover:bg-(--bg-surface-subtle)/50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-(--fg-primary)">
                            {alert.name}
                          </div>
                          <div className="mt-0.5 text-[11px] text-(--fg-muted)">
                            Mínimo:{' '}
                            <span className="font-mono tabular-nums">
                              {formatProductQuantityValue(minQty, 4)}
                            </span>{' '}
                            {alert.unit} · Faltan{' '}
                            <span className="font-mono font-semibold tabular-nums text-(--danger-fg)">
                              {formatProductQuantityValue(missingQty, 4)} {alert.unit}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <Badge variant={isOutOfStock ? 'danger' : 'warning'}>
                            <span className="font-mono tabular-nums">
                              {formatProductQuantityValue(stockQty, 4)} {alert.unit}
                            </span>
                          </Badge>
                        </div>
                      </div>

                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-sm bg-(--bg-surface-subtle)">
                        <div
                          className={
                            isOutOfStock
                              ? 'h-full rounded-sm bg-(--danger-dot)'
                              : 'h-full rounded-sm bg-(--warning-dot)'
                          }
                          style={{ width: `${Math.max(ratioPct, isOutOfStock ? 4 : 8)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<PackageCheck className="size-4" />}
                title="Inventario en buen nivel"
                description="Todos los productos activos se encuentran por encima de su stock mínimo."
              />
            )}
          </Card>

          {/* Canales de cobro y productos destacados (datos reales de 7 días) */}
          {canViewCommercial && (
            <DashboardInsightsCard
              paymentsByMethod={weekReportRes.data?.payments_by_method ?? []}
              topProducts={weekReportRes.data?.top_products ?? []}
              hasError={Boolean(weekReportRes.error)}
            />
          )}
        </div>
      </section>
    </div>
  );
}
