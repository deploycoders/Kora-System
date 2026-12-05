'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CreditCard,
  DollarSign,
  Download,
  Landmark,
  Loader2,
  Package,
  Receipt,
  RotateCcw,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Switch,
  Tooltip,
  notify,
} from '@/components/ui';
import { formatProductQuantityValue, hasHomogeneousUnits } from '@kora/domain';
import { formatDashboardPaymentMethod } from '../../_lib/dashboard-helpers';
import type {
  ReportCurrencyFilter,
  ReportMethodFilter,
  ReportPresetKey,
  TenantReportBundle,
} from '@/lib/reports/report-bundle';
import {
  CustomerRegistrationsChart,
  PaymentChannelsChart,
  SalesEvolutionChart,
} from './ReportsCharts';
import ExportReportModal from './ExportReportModal';

export type ReportTabKey = 'overview' | 'sales' | 'products' | 'cash' | 'customers';

const PRESETS: readonly { key: Exclude<ReportPresetKey, 'custom'>; label: string }[] = [
  { key: 'today', label: 'Hoy' },
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
  { key: 'this_month', label: 'Este mes' },
  { key: 'prev_month', label: 'Mes anterior' },
  { key: '90d', label: '90 días' },
];

function formatUsd(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '$0.00';
  return `$${num.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCurrencyOriginal(value: number, currency: string): string {
  const formatted = Number(value || 0).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const c = String(currency || '').toUpperCase();
  if (c === 'BS' || c === 'VES') return `${formatted} Bs.`;
  if (c === 'USDT') return `${formatted} USDT`;
  return `$${formatted}`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Caracas',
  }).format(date);
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Caracas',
  }).format(date);
}

function DeltaPill({ delta, inverted = false }: { delta: number | null | undefined; inverted?: boolean }) {
  if (delta === null || delta === undefined) return null;
  const isPositive = delta > 0;
  const isZero = Math.abs(delta) < 0.05;
  const variant = isZero
    ? 'neutral'
    : inverted
      ? isPositive
        ? 'danger'
        : 'success'
      : isPositive
        ? 'success'
        : 'danger';

  return (
    <Badge variant={variant}>
      {!isZero && (isPositive ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />)}
      {isPositive ? '+' : ''}
      {delta}%
    </Badge>
  );
}

interface ReportsWorkspaceProps {
  bundle: TenantReportBundle;
  initialTab?: ReportTabKey;
}

export default function ReportsWorkspace({
  bundle,
  initialTab = 'overview',
}: ReportsWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<ReportTabKey>(initialTab);
  const [customFrom, setCustomFrom] = useState(bundle.filters.fromDate);
  const [customTo, setCustomTo] = useState(bundle.filters.toDate);
  const [exportOpen, setExportOpen] = useState(false);

  const navigateWithFilters = (next: {
    preset?: ReportPresetKey;
    from?: string;
    to?: string;
    compare?: boolean;
    currency?: ReportCurrencyFilter;
    method?: ReportMethodFilter;
    tab?: ReportTabKey;
  }) => {
    const preset = next.preset ?? bundle.filters.preset;
    const compare = next.compare ?? bundle.filters.compare;
    const currency = next.currency ?? bundle.filters.currency;
    const method = next.method ?? bundle.filters.method;
    const tab = next.tab ?? activeTab;

    const qs = new URLSearchParams();
    qs.set('preset', preset);
    if (preset === 'custom') {
      const f = next.from ?? customFrom;
      const t = next.to ?? customTo;
      if (f) qs.set('from', f);
      if (t) qs.set('to', t);
    }
    if (compare) qs.set('compare', '1');
    if (currency !== 'all') qs.set('currency', currency);
    if (method !== 'all') qs.set('method', method);
    if (tab !== 'overview') qs.set('tab', tab);

    startTransition(() => {
      router.push(`/reportes?${qs.toString()}`);
    });
  };

  const handleApplyCustomDates = () => {
    if (!customFrom || !customTo) {
      notify.error('Selecciona fecha de inicio y fecha de fin.');
      return;
    }
    if (customFrom > customTo) {
      notify.error('La fecha de inicio no puede ser posterior a la fecha de fin.');
      return;
    }
    navigateWithFilters({ preset: 'custom', from: customFrom, to: customTo });
  };

  const handleClearFilters = () => {
    setCustomFrom(bundle.filters.fromDate);
    setCustomTo(bundle.filters.toDate);
    startTransition(() => {
      router.push('/reportes');
    });
  };

  const hasExtraFilters =
    bundle.filters.currency !== 'all' ||
    bundle.filters.method !== 'all' ||
    bundle.filters.compare ||
    bundle.filters.preset !== '30d';

  const s = bundle.commercial.summary;
  const comp = bundle.comparison;
  const activeDays = bundle.dailySeries.filter((d) => d.completedCount > 0 || d.voidedCount > 0);
  const periodLabel = `${bundle.filters.fromDate} al ${bundle.filters.toDate} (${bundle.filters.dayCount} ${bundle.filters.dayCount === 1 ? 'día' : 'días'})`;

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary)">
              Reportes
            </h1>
            {isPending && (
              <Badge variant="info">
                <Loader2 className="size-3 animate-spin" />
                Actualizando...
              </Badge>
            )}
          </div>
          <p className="text-xs text-(--fg-secondary)">
            Análisis comercial real de ventas, canales de cobro por moneda, productos, caja y clientes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="primary"
            disabled={isPending}
            onClick={() => setExportOpen(true)}
          >
            <Download className="size-3.5" />
            Exportar PDF / Excel
          </Button>
        </div>
      </div>

      {/* Panel de período y filtros */}
      <Card className="p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Presets rápidos */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Períodos predefinidos"
          >
            {PRESETS.map((preset) => {
              const active = bundle.filters.preset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  disabled={isPending}
                  onClick={() => navigateWithFilters({ preset: preset.key })}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-(--bg-primary) bg-(--bg-primary) text-(--fg-on-primary)'
                      : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="reports-compare-toggle"
              checked={bundle.filters.compare}
              disabled={isPending}
              onCheckedChange={(checked) => navigateWithFilters({ compare: checked })}
              label={
                <span className="text-xs font-medium text-(--fg-secondary)">
                  Comparar período anterior
                </span>
              }
            />
          </div>
        </div>

        {/* Rango personalizado + filtros de moneda y método */}
        <div className="flex flex-col gap-2.5 border-t border-(--border-subtle) pt-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <label
                htmlFor="report-from"
                className="block text-[11px] font-medium text-(--fg-muted)"
              >
                Desde
              </label>
              <Input
                id="report-from"
                type="date"
                value={customFrom}
                disabled={isPending}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-36 font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="report-to"
                className="block text-[11px] font-medium text-(--fg-muted)"
              >
                Hasta
              </label>
              <Input
                id="report-to"
                type="date"
                value={customTo}
                disabled={isPending}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-36 font-mono text-xs"
              />
            </div>

            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={handleApplyCustomDates}
            >
              <Calendar className="size-3.5" />
              Aplicar rango
            </Button>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <label
                htmlFor="report-currency"
                className="block text-[11px] font-medium text-(--fg-muted)"
              >
                Moneda (cobros)
              </label>
              <Select
                id="report-currency"
                value={bundle.filters.currency}
                disabled={isPending}
                onChange={(e) =>
                  navigateWithFilters({ currency: e.target.value as ReportCurrencyFilter })
                }
                className="w-36"
              >
                <option value="all">Todas</option>
                <option value="USD">USD</option>
                <option value="BS">Bolívares (Bs.)</option>
                <option value="USDT">USDT</option>
              </Select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="report-method"
                className="block text-[11px] font-medium text-(--fg-muted)"
              >
                Método (cobros)
              </label>
              <Select
                id="report-method"
                value={bundle.filters.method}
                disabled={isPending}
                onChange={(e) =>
                  navigateWithFilters({ method: e.target.value as ReportMethodFilter })
                }
                className="w-44"
              >
                <option value="all">Todos los métodos</option>
                <option value="cash_usd">Efectivo USD</option>
                <option value="cash_bs">Efectivo Bs.</option>
                <option value="card">Tarjeta (USD / Bs.)</option>
                <option value="pago_movil">Pago móvil</option>
                <option value="transfer_bs">Transferencia Bs.</option>
                <option value="usdt">USDT</option>
              </Select>
            </div>

            {hasExtraFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isPending}
                onClick={handleClearFilters}
                className="h-9"
              >
                <RotateCcw className="size-3.5" />
                Restablecer
              </Button>
            )}
          </div>
        </div>

        {/* Indicadores de filtros activos */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-(--fg-muted)">
          <span className="font-mono tabular-nums text-(--fg-secondary)">{periodLabel}</span>
          {bundle.filters.compare && (
            <Badge variant="info">
              Comparando vs {bundle.filters.prevFromDate} al {bundle.filters.prevToDate}
            </Badge>
          )}
          {bundle.filters.currency !== 'all' && (
            <Badge variant="neutral">Moneda: {bundle.filters.currency}</Badge>
          )}
          {bundle.filters.method !== 'all' && (
            <Badge variant="neutral">
              Método: {formatDashboardPaymentMethod(bundle.filters.method, '')}
            </Badge>
          )}
        </div>
      </Card>

      {/* Tarjetas KPI ejecutivas */}
      <section
        aria-label="Indicadores principales del período"
        className={`grid grid-cols-2 gap-3 lg:grid-cols-4 transition-opacity ${
          isPending ? 'opacity-65' : ''
        }`}
      >
        <Card variant="hero" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium opacity-80">Ventas completadas</span>
            <ShoppingBag className="size-4 opacity-75" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {formatUsd(s.gross_completed_sales_usd)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="opacity-80 tabular-nums">
              {s.completed_count} {s.completed_count === 1 ? 'venta' : 'ventas'}
            </span>
            {comp && <DeltaPill delta={comp.salesDeltaPct} />}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">Ticket promedio</span>
            <TrendingUp className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {bundle.averageTicketUsd !== null ? formatUsd(bundle.averageTicketUsd) : '—'}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-(--fg-muted)">
            <span>Promedio por venta completada</span>
            {comp && <DeltaPill delta={comp.avgTicketDeltaPct} />}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <Tooltip content="Cobrado en USD equivalente menos cambio entregado y reembolsos del período.">
              <span className="text-[11px] font-medium text-(--fg-secondary) underline decoration-dotted underline-offset-2">
                Flujo neto de caja
              </span>
            </Tooltip>
            <DollarSign className="size-4 text-(--success-fg)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {formatUsd(s.cash_net_inflow_usd)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-(--fg-muted) tabular-nums">
            <span>Cobrado {formatUsd(s.payments_collected_usd)} eq.</span>
            {comp && <DeltaPill delta={comp.cashNetDeltaPct} />}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Anulaciones y devoluciones
            </span>
            <AlertTriangle
              className={`size-4 ${
                s.voided_count + s.refunds_count > 0 ? 'text-(--warning-fg)' : 'text-(--fg-muted)'
              }`}
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {formatUsd(s.voided_sales_usd + s.refunds_usd)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-(--fg-muted) tabular-nums">
            <span>
              {s.voided_count} anul. · {s.refunds_count} reemb.
            </span>
            {comp && <DeltaPill delta={comp.refundsDeltaPct} inverted />}
          </div>
        </Card>
      </section>

      {/* Navegación temática por pestañas */}
      <div className="border-b border-(--border-subtle) pb-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-1"
          role="tablist"
          aria-label="Secciones de reportes"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            onClick={() => setActiveTab('overview')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'overview'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            <BarChart3 className="size-3.5" />
            Resumen
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sales'}
            onClick={() => setActiveTab('sales')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'sales'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            <CreditCard className="size-3.5" />
            Ventas y cobros
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'products'}
            onClick={() => setActiveTab('products')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'products'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            <Package className="size-3.5" />
            Productos
          </button>

          {bundle.capabilities.cashEnabled && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cash'}
              onClick={() => setActiveTab('cash')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'cash'
                  ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                  : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
              }`}
            >
              <Landmark className="size-3.5" />
              Caja
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                {bundle.cash.summary.sessionsCount}
              </span>
            </button>
          )}

          {bundle.capabilities.customersEnabled && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'customers'}
              onClick={() => setActiveTab('customers')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'customers'
                  ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                  : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
              }`}
            >
              <Users className="size-3.5" />
              Clientes
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: RESUMEN GENERAL                                                */}
      {/* ===================================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Totales estrictamente separados por moneda */}
          {bundle.payments.totalsByCurrency.length > 0 && (
            <section aria-label="Totales por moneda original" className="space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-(--fg-primary)">
                  Importes recibidos por moneda original
                </h2>
                <span className="text-[11px] text-(--fg-muted)">
                  Cada moneda se totaliza por separado sin mezclar divisas
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {bundle.payments.totalsByCurrency.map((cur) => (
                  <Card key={cur.currency} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="neutral">{cur.currency}</Badge>
                      <span className="text-[11px] text-(--fg-muted) tabular-nums">
                        {cur.paymentsCount} {cur.paymentsCount === 1 ? 'cobro' : 'cobros'}
                      </span>
                    </div>
                    <p className="font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                      {formatCurrencyOriginal(cur.netOriginal, cur.currency)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-(--fg-muted) tabular-nums">
                      <span>Cobrado: {formatCurrencyOriginal(cur.collectedOriginal, cur.currency)}</span>
                      {cur.refundedOriginal > 0 && (
                        <span className="text-(--danger-fg)">
                          Reemb.: {formatCurrencyOriginal(cur.refundedOriginal, cur.currency)}
                        </span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <SalesEvolutionChart points={bundle.dailySeries} periodLabel={periodLabel} />
            <PaymentChannelsChart rows={bundle.payments.filteredRows} />
          </div>

          {/* Vista rápida de top productos */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Productos más vendidos del período</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-muted)">
                  Top 5 por ingresos en notas completadas
                </p>
              </div>
              {bundle.products.topSelling.length > 5 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveTab('products')}
                >
                  Ver todos ({bundle.products.topSelling.length})
                </Button>
              )}
            </CardHeader>
            {bundle.products.topSelling.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Package className="size-5" />}
                  title="Sin productos vendidos en este período"
                  description="No se registraron ítems en notas completadas para el rango consultado."
                />
              </div>
            ) : (
              <ul className="divide-y divide-(--border-subtle)">
                {bundle.products.topSelling.slice(0, 5).map((item, idx) => (
                  <li
                    key={item.product_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-(--bg-surface-subtle) font-mono text-[11px] font-semibold text-(--fg-secondary)">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-(--fg-primary)">
                          {item.product_name}
                        </p>
                        <p className="text-[11px] text-(--fg-muted) tabular-nums">
                          {Number(item.qty_sold)} {item.unit} · {item.sales_count}{' '}
                          {item.sales_count === 1 ? 'venta' : 'ventas'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-(--fg-primary)">
                      {formatUsd(item.revenue_usd)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: VENTAS Y COBROS                                                */}
      {/* ===================================================================== */}
      {activeTab === 'sales' && (
        <div className="space-y-5">
          {/* Tabla de métodos de pago y moneda */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Desglose por método de pago y moneda</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-muted)">
                  Separación entre efectivo, tarjeta, pago móvil, transferencias y USDT
                </p>
              </div>
            </CardHeader>

            {bundle.payments.filteredRows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<CreditCard className="size-5" />}
                  title="Sin movimientos de cobro"
                  description="No existen cobros ni reembolsos que coincidan con el período y filtros seleccionados."
                />
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                        <th className="px-4 py-3">Método</th>
                        <th className="px-4 py-3">Moneda</th>
                        <th className="px-4 py-3 text-right">Cobros</th>
                        <th className="px-4 py-3 text-right">Cobrado (orig.)</th>
                        <th className="px-4 py-3 text-right">Reembolsado (orig.)</th>
                        <th className="px-4 py-3 text-right">Neto (orig.)</th>
                        <th className="px-4 py-3 text-right">Neto USD eq.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle)">
                      {bundle.payments.filteredRows.map((row) => (
                        <tr
                          key={`${row.method}-${row.currency}`}
                          className="transition-colors hover:bg-(--bg-surface-hover)"
                        >
                          <td className="px-4 py-3 font-semibold text-(--fg-primary)">
                            {formatDashboardPaymentMethod(row.method, row.currency)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="neutral">{row.currency}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {row.payments_count}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-primary)">
                            {formatCurrencyOriginal(row.collected_original, row.currency)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--danger-fg)">
                            {row.refunded_original > 0
                              ? formatCurrencyOriginal(row.refunded_original, row.currency)
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                            {formatCurrencyOriginal(row.net_original, row.currency)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                            {formatUsd(row.net_usd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-y divide-(--border-subtle) lg:hidden">
                  {bundle.payments.filteredRows.map((row) => (
                    <li key={`${row.method}-${row.currency}`} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-(--fg-primary)">
                          {formatDashboardPaymentMethod(row.method, row.currency)}
                        </span>
                        <Badge variant="neutral">{row.currency}</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-(--bg-surface-subtle) p-2.5 text-xs font-mono tabular-nums">
                        <div>
                          <span className="block font-sans text-[11px] text-(--fg-muted)">
                            Neto original
                          </span>
                          <span className="font-semibold text-(--fg-primary)">
                            {formatCurrencyOriginal(row.net_original, row.currency)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block font-sans text-[11px] text-(--fg-muted)">
                            Equivalente USD
                          </span>
                          <span className="font-semibold text-(--fg-primary)">
                            {formatUsd(row.net_usd)}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-(--fg-muted) tabular-nums">
                        {row.payments_count} cobros · Reembolsado:{' '}
                        {formatCurrencyOriginal(row.refunded_original, row.currency)}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          {/* Tabla de ventas por día */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Ventas diarias</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-muted)">
                  {activeDays.length} {activeDays.length === 1 ? 'día con actividad' : 'días con actividad'}
                </p>
              </div>
            </CardHeader>

            {activeDays.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Receipt className="size-5" />}
                  title="Sin notas de entrega en el período"
                  description="No se registraron ventas completadas ni anuladas en este rango de fechas."
                />
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                        <th className="px-4 py-3">Fecha</th>
                        <th className="px-4 py-3 text-right">Completadas</th>
                        <th className="px-4 py-3 text-right">Ventas USD</th>
                        <th className="px-4 py-3 text-right">Ticket promedio</th>
                        <th className="px-4 py-3 text-right">Anuladas</th>
                        <th className="px-4 py-3 text-right">Anulado USD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle)">
                      {activeDays.map((day) => (
                        <tr
                          key={day.day}
                          className="transition-colors hover:bg-(--bg-surface-hover)"
                        >
                          <td className="px-4 py-3 font-mono font-medium text-(--fg-primary)">
                            {day.day}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {day.completedCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                            {formatUsd(day.completedUsd)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {day.completedCount > 0
                              ? formatUsd(day.completedUsd / day.completedCount)
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {day.voidedCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--warning-fg)">
                            {day.voidedUsd > 0 ? formatUsd(day.voidedUsd) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-y divide-(--border-subtle) sm:hidden">
                  {activeDays.map((day) => (
                    <li key={day.day} className="p-4 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-mono font-semibold text-(--fg-primary)">{day.day}</p>
                        <p className="text-[11px] text-(--fg-muted) tabular-nums">
                          {day.completedCount} completadas
                          {day.voidedCount > 0 ? ` · ${day.voidedCount} anul.` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-(--fg-primary)">
                        {formatUsd(day.completedUsd)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: PRODUCTOS E INVENTARIO                                         */}
      {/* ===================================================================== */}
      {activeTab === 'products' && (
        <div className="space-y-5">
          {bundle.products.inventorySnapshot && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card className="p-4">
                <span className="text-[11px] font-medium text-(--fg-secondary)">
                  Productos activos
                </span>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                  {bundle.products.inventorySnapshot.totalActiveProducts}
                </p>
              </Card>
              <Card className="p-4">
                <span className="text-[11px] font-medium text-(--fg-secondary)">Stock bajo</span>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--warning-fg)">
                  {bundle.products.inventorySnapshot.lowStockCount}
                </p>
              </Card>
              <Card className="p-4">
                <span className="text-[11px] font-medium text-(--fg-secondary)">Agotados</span>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--danger-fg)">
                  {bundle.products.inventorySnapshot.outOfStockCount}
                </p>
              </Card>
              <Card className="p-4">
                <span className="text-[11px] font-medium text-(--fg-secondary)">
                  Valor inventario (costo)
                </span>
                <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                  {formatUsd(bundle.products.inventorySnapshot.inventoryCostValueUsd)}
                </p>
              </Card>
            </div>
          )}

          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Ranking de productos más vendidos</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-muted)">
                  Calculado sobre notas de entrega completadas del período
                </p>
              </div>
            </CardHeader>
            {bundle.products.topSelling.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Package className="size-5" />}
                  title="Sin productos vendidos en el período"
                  description="No se registraron ventas de productos en el rango seleccionado."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                      <th className="px-4 py-3">#</th>
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3 text-right">Cantidad</th>
                      <th className="px-4 py-3 text-right">Ventas</th>
                      <th className="px-4 py-3 text-right">Ingresos USD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {bundle.products.topSelling.map((prod, idx) => (
                      <tr
                        key={prod.product_id}
                        className="transition-colors hover:bg-(--bg-surface-hover)"
                      >
                        <td className="px-4 py-3 font-mono text-(--fg-muted)">{idx + 1}</td>
                        <td className="px-4 py-3">
                          <Link
                            href={`/inventario/${prod.product_id}`}
                            className="font-semibold text-(--fg-primary) hover:underline"
                          >
                            {prod.product_name}
                          </Link>
                          <span className="ml-1.5 text-[11px] text-(--fg-muted)">({prod.unit})</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-primary)">
                          {formatProductQuantityValue(Number(prod.qty_sold), 4)}{' '}
                          <span className="text-[11px] text-(--fg-muted)">{prod.unit}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                          {prod.sales_count}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                          {formatUsd(prod.revenue_usd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {(() => {
                    const homogeneous = hasHomogeneousUnits(
                      bundle.products.topSelling.map((p) => p.unit)
                    );
                    const totalQty = bundle.products.topSelling.reduce(
                      (acc, p) => acc + Number(p.qty_sold),
                      0
                    );
                    const totalSales = bundle.products.topSelling.reduce(
                      (acc, p) => acc + Number(p.sales_count),
                      0
                    );
                    const totalRevenue = bundle.products.topSelling.reduce(
                      (acc, p) => acc + Number(p.revenue_usd),
                      0
                    );
                    const commonUnit = bundle.products.topSelling[0]?.unit ?? '';
                    return (
                      <tfoot>
                        <tr className="border-t border-(--border-subtle) bg-(--bg-surface-subtle) font-semibold text-(--fg-primary)">
                          <td className="px-4 py-2.5" />
                          <td className="px-4 py-2.5 text-[11px] uppercase tracking-wider text-(--fg-secondary)">
                            Total listado ({bundle.products.topSelling.length})
                          </td>
                          <td
                            className="px-4 py-2.5 text-right font-mono tabular-nums"
                            title={
                              homogeneous
                                ? undefined
                                : 'No se suman cantidades de artículos con distintas unidades'
                            }
                          >
                            {homogeneous ? (
                              <>
                                {formatProductQuantityValue(totalQty, 4)}{' '}
                                <span className="text-[11px] font-normal text-(--fg-muted)">
                                  {commonUnit}
                                </span>
                              </>
                            ) : (
                              <span className="text-(--fg-muted)">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {totalSales}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatUsd(totalRevenue)}
                          </td>
                        </tr>
                      </tfoot>
                    );
                  })()}
                </table>
              </div>
            )}
          </Card>

          {bundle.products.topMovedInPeriod.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader>
                <div>
                  <CardTitle>Productos con mayor movimiento de inventario</CardTitle>
                  <p className="mt-0.5 text-xs text-(--fg-muted)">
                    Entradas, salidas y variación neta en kardex durante el período
                  </p>
                </div>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3 text-right">Movimientos</th>
                      <th className="px-4 py-3 text-right">Entradas</th>
                      <th className="px-4 py-3 text-right">Salidas</th>
                      <th className="px-4 py-3 text-right">Variación neta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {bundle.products.topMovedInPeriod.map((m) => (
                      <tr
                        key={m.productId}
                        className="transition-colors hover:bg-(--bg-surface-hover)"
                      >
                        <td className="px-4 py-3">
                          <Link
                            href={`/inventario/${m.productId}`}
                            className="font-semibold text-(--fg-primary) hover:underline"
                          >
                            {m.productName}
                          </Link>
                          <span className="ml-1.5 font-mono text-[11px] text-(--fg-muted)">
                            {m.sku || m.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                          {m.movementsCount}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--success-fg)">
                          +{formatProductQuantityValue(m.totalIn, m.quantityDecimals ?? 4)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--danger-fg)">
                          −{formatProductQuantityValue(m.totalOut, m.quantityDecimals ?? 4)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                          {m.netDelta > 0
                            ? `+${formatProductQuantityValue(m.netDelta, m.quantityDecimals ?? 4)}`
                            : formatProductQuantityValue(m.netDelta, m.quantityDecimals ?? 4)}{' '}
                          {m.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: CAJA Y CIERRES                                                 */}
      {/* ===================================================================== */}
      {activeTab === 'cash' && bundle.capabilities.cashEnabled && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Sesiones en período
              </span>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                {bundle.cash.summary.sessionsCount}
              </p>
              <p className="mt-0.5 text-[11px] text-(--fg-muted) tabular-nums">
                {bundle.cash.summary.closedCount} cerradas · {bundle.cash.summary.openCount} abiertas
              </p>
            </Card>
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Esperado acumulado
              </span>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                {formatUsd(bundle.cash.summary.totalExpectedUsd)}
              </p>
            </Card>
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Contado acumulado
              </span>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                {formatUsd(bundle.cash.summary.totalCountedUsd)}
              </p>
            </Card>
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Diferencia acumulada
              </span>
              <p
                className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
                  Math.abs(bundle.cash.summary.totalDiffUsd) < 0.01
                    ? 'text-(--success-fg)'
                    : bundle.cash.summary.totalDiffUsd < 0
                      ? 'text-(--danger-fg)'
                      : 'text-(--warning-fg)'
                }`}
              >
                {bundle.cash.summary.totalDiffUsd > 0 ? '+' : ''}
                {formatUsd(bundle.cash.summary.totalDiffUsd)}
              </p>
              <p className="mt-0.5 text-[11px] text-(--fg-muted) tabular-nums">
                {bundle.cash.summary.closuresWithDiffCount} cierres con diferencia
              </p>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Sesiones y cierres de caja del período</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-muted)">
                  Aperturas, cierres y diferencias registradas en cada arqueo
                </p>
              </div>
              <Link
                href="/caja"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-xs font-medium text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)"
              >
                Ir a Caja
              </Link>
            </CardHeader>

            {bundle.cash.sessions.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Landmark className="size-5" />}
                  title="Sin sesiones de caja en este período"
                  description="No se abrieron ni cerraron sesiones de caja dentro de las fechas consultadas."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                      <th className="px-4 py-3">Apertura</th>
                      <th className="px-4 py-3">Cierre</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Esperado USD</th>
                      <th className="px-4 py-3 text-right">Contado USD</th>
                      <th className="px-4 py-3 text-right">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {bundle.cash.sessions.map((sess) => {
                      const diff = sess.diffUsd;
                      const diffBadge =
                        diff === null
                          ? null
                          : Math.abs(diff) < 0.01
                            ? { variant: 'success' as const, label: 'Cuadrada' }
                            : diff < 0
                              ? { variant: 'danger' as const, label: 'Faltante' }
                              : { variant: 'warning' as const, label: 'Sobrante' };

                      return (
                        <tr
                          key={sess.id}
                          className="transition-colors hover:bg-(--bg-surface-hover)"
                        >
                          <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-(--fg-primary)">
                            {formatDateTime(sess.openedAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums text-(--fg-secondary)">
                            {sess.closedAt ? formatDateTime(sess.closedAt) : 'En curso'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge variant={sess.status === 'open' ? 'info' : 'neutral'}>
                              {sess.status === 'open' ? 'Abierta' : 'Cerrada'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {sess.expectedUsd !== null ? formatUsd(sess.expectedUsd) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-primary)">
                            {sess.countedUsd !== null ? formatUsd(sess.countedUsd) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {diff !== null && diffBadge ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                                  {diff > 0 ? '+' : ''}
                                  {formatUsd(diff)}
                                </span>
                                <Badge variant={diffBadge.variant}>{diffBadge.label}</Badge>
                              </div>
                            ) : (
                              <span className="text-(--fg-muted)">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: CLIENTES                                                       */}
      {/* ===================================================================== */}
      {activeTab === 'customers' && bundle.capabilities.customersEnabled && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Total de clientes
              </span>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                {bundle.customers.summary.totalCustomers}
              </p>
              <p className="mt-0.5 text-[11px] text-(--fg-muted) tabular-nums">
                {bundle.customers.summary.activeCustomers} activos
              </p>
            </Card>
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Nuevos en el período
              </span>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                {bundle.customers.summary.newInPeriodCount}
              </p>
            </Card>
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Con compras registradas
              </span>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                {bundle.customers.summary.activeBuyersCount}
              </p>
            </Card>
            <Card className="p-4">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Facturación histórica
              </span>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-(--fg-primary)">
                {formatUsd(bundle.customers.summary.totalHistoricalRevenueUsd)}
              </p>
            </Card>
          </div>

          <CustomerRegistrationsChart months={bundle.customers.registrationsByMonth} />

          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Clientes por volumen histórico de compras</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-muted)">
                  Resumen histórico acumulado de compras completadas por cliente
                </p>
              </div>
              <Link
                href="/clientes"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-xs font-medium text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)"
              >
                Ir a Clientes
              </Link>
            </CardHeader>

            {bundle.customers.topCustomers.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Users className="size-5" />}
                  title="Sin compras asociadas a clientes"
                  description="Cuando asocies clientes a tus notas de entrega en Ventas, verás aquí el ranking de compradores."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Documento</th>
                      <th className="px-4 py-3 text-right">Compras</th>
                      <th className="px-4 py-3 text-right">Ticket prom.</th>
                      <th className="px-4 py-3 text-right">Total histórico USD</th>
                      <th className="px-4 py-3">Última compra</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {bundle.customers.topCustomers.map((cust) => (
                      <tr
                        key={cust.id}
                        className="transition-colors hover:bg-(--bg-surface-hover)"
                      >
                        <td className="px-4 py-3 font-semibold text-(--fg-primary)">
                          <Link href={`/clientes/${cust.id}`} className="hover:underline">
                            {cust.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-mono text-(--fg-secondary)">
                          {cust.documentId || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                          {cust.completedPurchases}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                          {formatUsd(cust.averageTicketUsd)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                          {formatUsd(cust.totalSpentUsd)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-(--fg-secondary) tabular-nums">
                          {formatDateShort(cust.lastPurchaseAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Modal de exportación PDF y Excel */}
      <ExportReportModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        bundle={bundle}
      />
    </div>
  );
}
