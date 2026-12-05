'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownLeft,
  CheckCircle2,
  ExternalLink,
  PackageX,
} from 'lucide-react';
import type { ProductStockAlertRow } from '@kora/db';
import { Badge, Button, Card, EmptyState } from '@/components/ui';
import { formatStockQty, splitStockAlerts } from '../_lib/inventory-helpers';

type AlertSeverityFilter = 'all' | 'out' | 'low';

interface StockAlertsPanelProps {
  alerts: ProductStockAlertRow[];
  canWriteInventory: boolean;
  onRestock: (productId: string, suggestedQty: string) => void;
}

export default function StockAlertsPanel({
  alerts,
  canWriteInventory,
  onRestock,
}: StockAlertsPanelProps) {
  const [severityFilter, setSeverityFilter] = useState<AlertSeverityFilter>('all');

  const { outOfStock, lowStock } = useMemo(() => splitStockAlerts(alerts), [alerts]);

  const visibleAlerts = useMemo(() => {
    if (severityFilter === 'out') return outOfStock;
    if (severityFilter === 'low') return lowStock;
    return [...outOfStock, ...lowStock];
  }, [severityFilter, outOfStock, lowStock]);

  if (alerts.length === 0) {
    return (
      <Card className="p-6">
        <EmptyState
          icon={<CheckCircle2 className="size-6 text-(--success-fg)" />}
          title="Sin alertas de stock pendientes"
          description="Todos los productos activos con stock mínimo configurado mantienen existencias saludables."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) p-1"
          role="group"
          aria-label="Filtrar alertas por severidad"
        >
          <button
            type="button"
            onClick={() => setSeverityFilter('all')}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              severityFilter === 'all'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            Todas ({alerts.length})
          </button>
          <button
            type="button"
            onClick={() => setSeverityFilter('out')}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              severityFilter === 'out'
                ? 'bg-(--danger-solid) text-white'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            Agotados ({outOfStock.length})
          </button>
          <button
            type="button"
            onClick={() => setSeverityFilter('low')}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              severityFilter === 'low'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            Stock bajo ({lowStock.length})
          </button>
        </div>

        <p className="text-xs text-(--fg-muted)">
          Calculado en tiempo real según el stock mínimo configurado en cada producto activo.
        </p>
      </div>

      {visibleAlerts.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title="Sin alertas en esta categoría"
            description="No hay productos que coincidan con el filtro seleccionado."
            action={
              <Button variant="secondary" size="sm" onClick={() => setSeverityFilter('all')}>
                Ver todas las alertas
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* Vista desktop */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Nivel</th>
                  <th className="px-4 py-3 text-right">Stock actual</th>
                  <th className="px-4 py-3 text-right">Stock mínimo</th>
                  <th className="px-4 py-3 text-right">Faltante sugerido</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {visibleAlerts.map((alert) => {
                  const isOut = Number(alert.stock_qty ?? 0) <= 0;
                  const decimals = alert.quantity_decimals ?? 0;
                  const missing = Math.max(0, Number(alert.missing_quantity ?? 0));
                  const productId = alert.product_id ?? '';
                  return (
                    <tr
                      key={productId}
                      className="transition-colors hover:bg-(--bg-surface-hover)"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/inventario/${productId}`}
                          className="font-semibold text-(--fg-primary) hover:underline"
                        >
                          {alert.name}
                        </Link>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-(--fg-muted)">
                          <span className="font-mono">{alert.sku || 'Sin SKU'}</span>
                          <span>·</span>
                          <span>Unidad: {alert.unit}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {isOut ? (
                          <Badge variant="danger">
                            <PackageX className="size-3" />
                            Agotado
                          </Badge>
                        ) : (
                          <Badge variant="warning">
                            <AlertTriangle className="size-3" />
                            Stock bajo
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                        <span className={isOut ? 'text-(--danger-fg)' : 'text-(--warning-fg)'}>
                          {formatStockQty(alert.stock_qty, decimals)} {alert.unit}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                        {formatStockQty(alert.min_stock_alert, decimals)} {alert.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                        {missing > 0
                          ? `+${formatStockQty(missing, decimals)} ${alert.unit}`
                          : 'En el límite'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={`/inventario/${productId}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-xs font-medium text-(--fg-secondary) transition-colors hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)"
                          >
                            Ver
                            <ExternalLink className="size-3" />
                          </Link>
                          {canWriteInventory && (
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={() =>
                                onRestock(productId, missing > 0 ? String(missing) : '')
                              }
                            >
                              <ArrowDownLeft className="size-3.5" />
                              Registrar entrada
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Vista móvil / tablet */}
          <ul className="divide-y divide-(--border-subtle) lg:hidden">
            {visibleAlerts.map((alert) => {
              const isOut = Number(alert.stock_qty ?? 0) <= 0;
              const decimals = alert.quantity_decimals ?? 0;
              const missing = Math.max(0, Number(alert.missing_quantity ?? 0));
              const productId = alert.product_id ?? '';
              return (
                <li key={productId} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/inventario/${productId}`}
                        className="block truncate text-sm font-semibold text-(--fg-primary) hover:underline"
                      >
                        {alert.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-(--fg-muted)">
                        {alert.sku || 'Sin SKU'} · {alert.unit}
                      </p>
                    </div>
                    {isOut ? (
                      <Badge variant="danger">
                        <PackageX className="size-3" />
                        Agotado
                      </Badge>
                    ) : (
                      <Badge variant="warning">
                        <AlertTriangle className="size-3" />
                        Stock bajo
                      </Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-(--bg-surface-subtle) p-2.5 text-xs">
                    <div>
                      <span className="block text-[11px] text-(--fg-muted)">Actual</span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          isOut ? 'text-(--danger-fg)' : 'text-(--warning-fg)'
                        }`}
                      >
                        {formatStockQty(alert.stock_qty, decimals)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-(--fg-muted)">Mínimo</span>
                      <span className="font-mono tabular-nums text-(--fg-primary)">
                        {formatStockQty(alert.min_stock_alert, decimals)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-(--fg-muted)">Faltante</span>
                      <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                        {missing > 0 ? `+${formatStockQty(missing, decimals)}` : '0'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/inventario/${productId}`}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary)"
                    >
                      Ver detalle
                    </Link>
                    {canWriteInventory && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        className="h-9 flex-1"
                        onClick={() =>
                          onRestock(productId, missing > 0 ? String(missing) : '')
                        }
                      >
                        <ArrowDownLeft className="size-3.5" />
                        Registrar entrada
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
