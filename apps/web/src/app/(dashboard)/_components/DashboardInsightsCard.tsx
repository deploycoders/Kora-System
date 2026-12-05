import Link from 'next/link';
import { ArrowUpRight, CreditCard } from 'lucide-react';
import type {
  CommercialReportPaymentMethodRow,
  CommercialReportTopProductRow,
} from '@kora/db';
import { Badge, Card, CardHeader, CardTitle } from '@/components/ui';
import { formatDashboardPaymentMethod } from '../_lib/dashboard-helpers';

function formatUsd(value: number) {
  return `$${Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function DashboardInsightsCard({
  paymentsByMethod,
  topProducts,
  hasError = false,
}: {
  paymentsByMethod: readonly CommercialReportPaymentMethodRow[];
  topProducts: readonly CommercialReportTopProductRow[];
  hasError?: boolean;
}) {
  const positiveMethods = paymentsByMethod
    .filter((row) => Number(row.net_usd ?? 0) > 0 || Number(row.collected_usd ?? 0) > 0)
    .sort((a, b) => Number(b.net_usd ?? b.collected_usd ?? 0) - Number(a.net_usd ?? a.collected_usd ?? 0));

  const totalMethodUsd = positiveMethods.reduce(
    (acc, row) => acc + Math.max(0, Number(row.net_usd ?? row.collected_usd ?? 0)),
    0
  );

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-nowrap items-start">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <CardTitle className="truncate">Canales de cobro</CardTitle>
            <Badge variant="neutral">7 días</Badge>
          </div>
          <p className="mt-0.5 text-xs text-(--fg-muted)">
            Distribución neta registrada por método de pago
          </p>
        </div>
        <Link
          href="/reportes"
          className="kora-pressable inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 py-1.5 text-xs font-medium text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
        >
          Reportes
          <ArrowUpRight className="size-3.5 shrink-0" />
        </Link>
      </CardHeader>

      {hasError ? (
        <div className="px-5 py-6 text-xs text-(--fg-muted)">
          No se pudo consultar el desglose de cobros en este momento.
        </div>
      ) : positiveMethods.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-5 py-8 text-center">
          <span className="mb-2.5 grid size-8 place-items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-muted)">
            <CreditCard className="size-4" strokeWidth={1.75} />
          </span>
          <p className="text-xs font-medium text-(--fg-primary)">
            Sin cobros registrados en 7 días
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted)">
            Cuando registres ventas, aquí verás la proporción real por canal.
          </p>
        </div>
      ) : (
        <div className="p-5 space-y-4">
          <div className="space-y-3">
            {positiveMethods.slice(0, 7).map((row) => {
              const amountUsd = Math.max(0, Number(row.net_usd ?? row.collected_usd ?? 0));
              const sharePct =
                totalMethodUsd > 0 ? Math.round((amountUsd / totalMethodUsd) * 100) : 0;
              const label = formatDashboardPaymentMethod(row.method, row.currency);
              return (
                <div key={`${row.method}-${row.currency}`} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-(--fg-primary)">
                      {label}
                    </span>
                    <div className="flex shrink-0 items-baseline gap-2">
                      <span className="font-mono text-[11px] tabular-nums text-(--fg-muted)">
                        {sharePct}%
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                        {formatUsd(amountUsd)}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-(--bg-surface-subtle)">
                    <div
                      className="h-full rounded-sm bg-(--fg-primary)/75"
                      style={{ width: `${Math.max(sharePct, 4)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {topProducts.length > 0 && (
            <div className="border-t border-(--border-subtle) pt-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-(--fg-secondary)">
                  Productos con más salida (7 días)
                </span>
                <span className="text-[11px] text-(--fg-muted)">Ingreso</span>
              </div>
              <ul className="space-y-2">
                {topProducts.slice(0, 4).map((product) => (
                  <li
                    key={product.product_id}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="block truncate font-medium text-(--fg-primary)">
                        {product.product_name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-(--fg-muted)">
                        {Number(product.qty_sold)} {product.unit} · {product.sales_count}{' '}
                        {product.sales_count === 1 ? 'venta' : 'ventas'}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                      {formatUsd(Number(product.revenue_usd ?? 0))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
