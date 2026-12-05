'use client';

import { useMemo, useState } from 'react';
import { BarChart3, CreditCard, Users } from 'lucide-react';
import type { CommercialReportPaymentMethodRow } from '@kora/db';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '@/components/ui';
import { formatDashboardPaymentMethod } from '../../_lib/dashboard-helpers';
import type {
  ReportCustomerRegistrationMonth,
  ReportDailyPoint,
} from '@/lib/reports/report-bundle';

function formatUsd(value: number): string {
  return `$${Number(value || 0).toLocaleString('es-VE', {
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

export function SalesEvolutionChart({
  points,
  periodLabel,
}: {
  points: readonly ReportDailyPoint[];
  periodLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const { maxUsd, peakPoint, totalUsd, activeDays } = useMemo(() => {
    let max = 0;
    let peak: ReportDailyPoint | null = null;
    let total = 0;
    let active = 0;
    for (const pt of points) {
      total += pt.completedUsd;
      if (pt.completedCount > 0) active += 1;
      if (pt.completedUsd > max) {
        max = pt.completedUsd;
        peak = pt;
      }
    }
    return { maxUsd: max, peakPoint: peak, totalUsd: total, activeDays: active };
  }, [points]);

  const activePoint =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < points.length
      ? points[hoveredIdx]
      : null;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="items-start">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Evolución de ventas</CardTitle>
            <Badge variant="neutral">USD</Badge>
          </div>
          <p className="text-xs text-(--fg-muted)">
            {periodLabel} · {activeDays} {activeDays === 1 ? 'día con ventas' : 'días con ventas'}
          </p>
        </div>
        {peakPoint && maxUsd > 0 && (
          <div className="text-right">
            <span className="block text-[11px] text-(--fg-muted)">Pico diario</span>
            <span className="font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
              {formatUsd(maxUsd)} ({peakPoint.shortLabel})
            </span>
          </div>
        )}
      </CardHeader>

      <CardContent>
        {maxUsd <= 0 ? (
          <EmptyState
            icon={<BarChart3 className="size-5" />}
            title="Sin ventas en el período seleccionado"
            description="Cuando existan notas de entrega completadas en este rango, aquí verás su evolución diaria."
          />
        ) : (
          <div className="space-y-3">
            {/* Barra informativa fija para hover / toque en móvil sin desbordar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) px-3 py-2 text-xs min-h-[38px]">
              {activePoint ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-(--fg-primary)">
                      {activePoint.day}
                    </span>
                    <span className="text-(--fg-secondary) tabular-nums">
                      {activePoint.completedCount}{' '}
                      {activePoint.completedCount === 1 ? 'venta' : 'ventas'}
                    </span>
                    {activePoint.voidedCount > 0 && (
                      <Badge variant="warning">{activePoint.voidedCount} anul.</Badge>
                    )}
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                    {formatUsd(activePoint.completedUsd)}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-(--fg-muted)">
                    Pasa el cursor o toca una barra para ver el detalle diario
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                    Total: {formatUsd(totalUsd)}
                  </span>
                </>
              )}
            </div>

            {/* Gráfico responsive con barras limpias */}
            <div className="relative pt-2">
              <div className="flex items-end gap-2">
                {/* Eje Y */}
                <div
                  aria-hidden="true"
                  className="hidden h-44 w-14 shrink-0 flex-col justify-between pb-6 text-right font-mono text-[11px] tabular-nums text-(--fg-muted) sm:flex"
                >
                  <span>{formatUsd(maxUsd)}</span>
                  <span>{formatUsd(maxUsd / 2)}</span>
                  <span>$0</span>
                </div>

                {/* Área de barras */}
                <div className="min-w-0 flex-1">
                  <div className="relative flex h-44 items-end gap-[2px] border-b border-(--border-subtle) pb-px sm:gap-1">
                    {/* Guías horizontales sutiles */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-(--border-subtle)/80"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-(--border-subtle)/80"
                    />

                    {points.map((pt, idx) => {
                      const heightPct =
                        pt.completedUsd > 0
                          ? Math.max(6, Math.round((pt.completedUsd / maxUsd) * 100))
                          : 0;
                      const isActive = hoveredIdx === idx;
                      return (
                        <button
                          key={pt.day}
                          type="button"
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          onFocus={() => setHoveredIdx(idx)}
                          onBlur={() => setHoveredIdx(null)}
                          onClick={() => setHoveredIdx(idx)}
                          aria-label={`${pt.day}: ${formatUsd(pt.completedUsd)} (${pt.completedCount} ventas)`}
                          className="group relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                        >
                          <span
                            className={`w-full max-w-[26px] rounded-t-sm transition-all duration-150 ${
                              pt.completedUsd <= 0
                                ? 'h-[2px] bg-(--border-subtle)'
                                : isActive
                                  ? 'bg-(--bg-primary)'
                                  : 'bg-(--fg-primary)/70 group-hover:bg-(--bg-primary)'
                            }`}
                            style={pt.completedUsd > 0 ? { height: `${heightPct}%` } : undefined}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Etiquetas eje X (inicio, centro, fin) */}
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-(--fg-muted) tabular-nums">
                    <span>{points[0]?.shortLabel ?? ''}</span>
                    {points.length > 2 && (
                      <span>{points[Math.floor(points.length / 2)]?.shortLabel ?? ''}</span>
                    )}
                    {points.length > 1 && (
                      <span>{points[points.length - 1]?.shortLabel ?? ''}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function PaymentChannelsChart({
  rows,
}: {
  rows: readonly CommercialReportPaymentMethodRow[];
}) {
  const sorted = useMemo(
    () =>
      [...rows]
        .filter((r) => Number(r.net_usd) > 0 || Number(r.collected_usd) > 0)
        .sort((a, b) => Number(b.net_usd) - Number(a.net_usd)),
    [rows]
  );

  const totalNetUsd = useMemo(
    () => sorted.reduce((acc, row) => acc + Math.max(0, Number(row.net_usd)), 0),
    [sorted]
  );

  return (
    <Card className="overflow-hidden">
      <CardHeader className="items-start">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Distribución por método de pago</CardTitle>
            <Badge variant="neutral">Moneda real + eq. USD</Badge>
          </div>
          <p className="text-xs text-(--fg-muted)">
            Participación calculada en USD equivalente sin mezclar importes originales de distintas monedas
          </p>
        </div>
      </CardHeader>

      <CardContent>
        {sorted.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="size-5" />}
            title="Sin cobros para los filtros seleccionados"
            description="No se registraron cobros ni reembolsos para los canales filtrados en este período."
          />
        ) : (
          <div className="space-y-3.5">
            {sorted.map((row) => {
              const netUsd = Math.max(0, Number(row.net_usd));
              const sharePct = totalNetUsd > 0 ? Math.round((netUsd / totalNetUsd) * 100) : 0;
              const label = formatDashboardPaymentMethod(row.method, row.currency);
              return (
                <div key={`${row.method}-${row.currency}`} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate font-semibold text-(--fg-primary)">{label}</span>
                      <Badge variant="neutral">{row.currency}</Badge>
                      <span className="text-[11px] text-(--fg-muted) tabular-nums">
                        {row.payments_count} {row.payments_count === 1 ? 'cobro' : 'cobros'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-[11px] text-(--fg-muted)">{sharePct}%</span>
                      <span className="font-semibold text-(--fg-primary)">
                        {formatCurrencyOriginal(row.net_original, row.currency)}
                      </span>
                      {row.currency !== 'USD' && (
                        <span className="text-[11px] text-(--fg-muted)">
                          ({formatUsd(row.net_usd)})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-sm bg-(--bg-surface-subtle)">
                    <div
                      className="h-full rounded-sm bg-(--fg-primary)/80 transition-all duration-300"
                      style={{ width: `${Math.max(sharePct, 3)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function CustomerRegistrationsChart({
  months,
}: {
  months: readonly ReportCustomerRegistrationMonth[];
}) {
  const maxCount = Math.max(...months.map((m) => m.count), 0);

  return (
    <Card>
      <CardHeader>
        <div className="space-y-0.5">
          <CardTitle>Evolución de registros de clientes</CardTitle>
          <p className="text-xs text-(--fg-muted)">
            Altas mensuales reales según fecha de creación del cliente
          </p>
        </div>
      </CardHeader>
      <CardContent>
        {months.length === 0 || maxCount <= 0 ? (
          <EmptyState
            icon={<Users className="size-5" />}
            title="Sin historial de registros"
            description="Aún no hay altas de clientes registradas en los últimos meses."
          />
        ) : (
          <div className="flex h-36 items-end gap-3 pt-4">
            {months.map((item) => {
              const heightPct = Math.max(10, Math.round((item.count / maxCount) * 100));
              return (
                <div
                  key={item.month}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-(--fg-primary)">
                    {item.count}
                  </span>
                  <div className="flex h-24 w-full items-end justify-center">
                    <div
                      className="w-full max-w-[36px] rounded-t-md bg-(--fg-primary)/75"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-(--fg-muted) uppercase">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
