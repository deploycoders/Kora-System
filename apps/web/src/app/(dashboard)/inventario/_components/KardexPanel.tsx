'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  History,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { InventoryMovementType } from '@kora/db';
import { Badge, Button, Card, EmptyState, SearchBox, Select } from '@/components/ui';
import { matchesNormalizedQuery } from '@/lib/search/normalize-search';
import {
  formatInventoryDateTime,
  formatSignedStockQty,
  formatStockQty,
  formatUsd,
  getMovementTypeMeta,
  type InventoryMovementWithRelations,
} from '../_lib/inventory-helpers';

const PAGE_SIZE = 15;

type MovementTypeFilter = 'all' | 'in' | 'out' | InventoryMovementType;

interface KardexPanelProps {
  movements: InventoryMovementWithRelations[];
  actorNames: Record<string, string>;
  hideProductColumn?: boolean;
  productQuantityDecimals?: number;
  emptyAction?: React.ReactNode;
}

function getMovementTypeIcon(type: string) {
  switch (type) {
    case 'purchase_in':
      return ArrowDownLeft;
    case 'internal_use':
      return ArrowUpRight;
    case 'waste':
      return Trash2;
    case 'adjustment':
      return SlidersHorizontal;
    case 'sale_out':
      return ShoppingBag;
    case 'sale_void_in':
      return RotateCcw;
    default:
      return ArrowLeftRight;
  }
}

export default function KardexPanel({
  movements,
  actorNames,
  hideProductColumn = false,
  productQuantityDecimals,
  emptyAction,
}: KardexPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<MovementTypeFilter>('all');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    return movements.filter((mov) => {
      const meta = getMovementTypeMeta(mov.movement_type);
      if (typeFilter === 'in' && Number(mov.qty_delta) <= 0) return false;
      if (typeFilter === 'out' && Number(mov.qty_delta) >= 0) return false;
      if (
        typeFilter !== 'all' &&
        typeFilter !== 'in' &&
        typeFilter !== 'out' &&
        mov.movement_type !== typeFilter
      ) {
        return false;
      }

      if (searchQuery.trim()) {
        const actor = mov.created_by ? actorNames[mov.created_by] ?? 'Usuario' : 'Sistema';
        const haystack = [
          mov.products?.name ?? '',
          mov.products?.sku ?? '',
          meta?.label ?? mov.movement_type,
          mov.notes ?? '',
          mov.suppliers?.name ?? '',
          actor,
        ].join(' ');
        if (!matchesNormalizedQuery(haystack, searchQuery)) return false;
      }

      return true;
    });
  }, [movements, typeFilter, searchQuery, actorNames]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  const hasActiveFilters = Boolean(searchQuery.trim()) || typeFilter !== 'all';

  if (movements.length === 0) {
    return (
      <Card className="p-6">
        <EmptyState
          icon={<History className="size-6" />}
          title="Sin movimientos registrados"
          description="Las entradas, salidas, ajustes y ventas aparecerán aquí con saldo antes y después de cada operación."
          action={emptyAction}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3.5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:max-w-xs">
            <SearchBox
              value={searchQuery}
              onChange={(val) => {
                setSearchQuery(val);
                setPage(1);
              }}
              placeholder={
                hideProductColumn
                  ? 'Buscar motivo, proveedor o responsable...'
                  : 'Buscar producto, SKU, motivo o usuario...'
              }
            />
          </div>

          <Select
            aria-label="Filtrar por tipo de movimiento"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as MovementTypeFilter);
              setPage(1);
            }}
            className="sm:w-52"
          >
            <option value="all">Todos los tipos ({movements.length})</option>
            <option value="in">Solo entradas (+)</option>
            <option value="out">Solo salidas (-)</option>
            <option value="purchase_in">Compra / entrada</option>
            <option value="sale_out">Salida por venta</option>
            <option value="sale_void_in">Reposición por anulación</option>
            <option value="internal_use">Uso interno</option>
            <option value="waste">Merma / pérdida</option>
            <option value="adjustment">Ajuste de inventario</option>
          </Select>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setTypeFilter('all');
                setPage(1);
              }}
            >
              Limpiar
            </Button>
          )}
        </div>

        <p className="text-xs text-(--fg-muted) tabular-nums">
          {filtered.length === movements.length
            ? `${movements.length} movimientos`
            : `${filtered.length} de ${movements.length} movimientos`}
        </p>
      </div>

      {filtered.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<ArrowLeftRight className="size-5" />}
            title="Sin coincidencias en el kardex"
            description="Ajusta la búsqueda o el filtro de tipo para ver otros movimientos."
            action={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setTypeFilter('all');
                  setPage(1);
                }}
              >
                Restablecer filtros
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                  <th className="px-4 py-3">Fecha</th>
                  {!hideProductColumn && <th className="px-4 py-3">Producto</th>}
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Cantidad</th>
                  <th className="px-4 py-3 text-right">Stock resultante</th>
                  <th className="px-4 py-3">Motivo / Referencia</th>
                  <th className="px-4 py-3">Responsable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {paginated.map((mov) => {
                  const meta = getMovementTypeMeta(mov.movement_type);
                  const Icon = getMovementTypeIcon(mov.movement_type);
                  const delta = Number(mov.qty_delta ?? 0);
                  const unit = mov.products?.unit ?? '';
                  const rowDecimals =
                    mov.products?.quantity_decimals ?? productQuantityDecimals ?? 0;
                  const unitSuffix = unit || 'UND';
                  const actor = mov.created_by
                    ? actorNames[mov.created_by] ?? 'Usuario del negocio'
                    : 'Sistema';
                  const isPositive = delta > 0;
                  const isNegative = delta < 0;

                  return (
                    <tr
                      key={mov.id}
                      className="transition-colors hover:bg-(--bg-surface-hover)"
                    >
                      <td className="px-4 py-3 whitespace-nowrap text-(--fg-secondary) tabular-nums">
                        {formatInventoryDateTime(mov.created_at)}
                      </td>

                      {!hideProductColumn && (
                        <td className="px-4 py-3">
                          {mov.products ? (
                            <Link
                              href={`/inventario/${mov.products.id}`}
                              className="font-semibold text-(--fg-primary) hover:underline"
                            >
                              {mov.products.name}
                            </Link>
                          ) : (
                            <span className="text-(--fg-muted)">Producto eliminado</span>
                          )}
                          {mov.products?.sku && (
                            <div className="mt-0.5 font-mono text-[11px] text-(--fg-muted)">
                              {mov.products.sku}
                            </div>
                          )}
                        </td>
                      )}

                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={meta.badgeVariant}>
                          <Icon className="size-3" />
                          {meta.shortLabel}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-semibold tabular-nums">
                        <span
                          className={
                            isPositive
                              ? 'text-(--success-fg)'
                              : isNegative
                                ? 'text-(--danger-fg)'
                                : 'text-(--fg-secondary)'
                          }
                        >
                          {formatSignedStockQty(delta, rowDecimals)} {unit}
                        </span>
                        {mov.unit_cost_usd !== null && Number(mov.unit_cost_usd) > 0 && (
                          <div className="mt-0.5 text-[11px] font-normal text-(--fg-muted)">
                            {formatUsd(mov.unit_cost_usd)}/{unitSuffix}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-(--fg-muted)">
                            {formatStockQty(mov.stock_before, rowDecimals)}
                          </span>
                          <ArrowRight className="size-3 text-(--fg-muted)" />
                          <span className="font-semibold text-(--fg-primary)">
                            {formatStockQty(mov.stock_after, rowDecimals)}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 max-w-[260px]">
                        <div className="space-y-0.5">
                          {mov.notes ? (
                            <p className="truncate text-(--fg-primary)" title={mov.notes}>
                              {mov.notes}
                            </p>
                          ) : (
                            <p className="text-(--fg-muted)">{meta.label}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-(--fg-muted)">
                            {mov.suppliers?.name && (
                              <span>Proveedor: {mov.suppliers.name}</span>
                            )}
                            {mov.reference_type === 'delivery_note' && mov.reference_id && (
                              <Link
                                href={`/ventas/${mov.reference_id}`}
                                className="font-medium text-(--info-fg) hover:underline"
                              >
                                Ver nota de entrega
                              </Link>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-(--fg-secondary)">
                        {actor}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="divide-y divide-(--border-subtle) lg:hidden">
            {paginated.map((mov) => {
              const meta = getMovementTypeMeta(mov.movement_type);
              const Icon = getMovementTypeIcon(mov.movement_type);
              const delta = Number(mov.qty_delta ?? 0);
              const unit = mov.products?.unit ?? '';
              const rowDecimals =
                mov.products?.quantity_decimals ?? productQuantityDecimals ?? 0;
              const unitSuffix = unit || 'UND';
              const actor = mov.created_by
                ? actorNames[mov.created_by] ?? 'Usuario del negocio'
                : 'Sistema';
              const isPositive = delta > 0;
              const isNegative = delta < 0;

              return (
                <li key={mov.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {!hideProductColumn && mov.products && (
                        <Link
                          href={`/inventario/${mov.products.id}`}
                          className="block truncate text-sm font-semibold text-(--fg-primary) hover:underline"
                        >
                          {mov.products.name}
                        </Link>
                      )}
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant={meta.badgeVariant}>
                          <Icon className="size-3" />
                          {meta.shortLabel}
                        </Badge>
                        <span className="text-[11px] text-(--fg-muted) tabular-nums">
                          {formatInventoryDateTime(mov.created_at)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums">
                      <span
                        className={`text-sm font-semibold ${
                          isPositive
                            ? 'text-(--success-fg)'
                            : isNegative
                              ? 'text-(--danger-fg)'
                              : 'text-(--fg-primary)'
                        }`}
                      >
                        {formatSignedStockQty(delta, rowDecimals)} {unit}
                      </span>
                      <div className="mt-0.5 text-[11px] text-(--fg-muted)">
                        {formatStockQty(mov.stock_before, rowDecimals)} →{' '}
                        <span className="font-semibold text-(--fg-primary)">
                          {formatStockQty(mov.stock_after, rowDecimals)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {(mov.notes || mov.suppliers?.name || mov.reference_type === 'delivery_note') && (
                    <div className="rounded-lg bg-(--bg-surface-subtle) px-3 py-2 text-xs text-(--fg-secondary) space-y-1">
                      {mov.notes && <p className="text-(--fg-primary)">{mov.notes}</p>}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-(--fg-muted)">
                        {mov.suppliers?.name && <span>Proveedor: {mov.suppliers.name}</span>}
                        {mov.unit_cost_usd !== null && Number(mov.unit_cost_usd) > 0 && (
                          <span>Costo: {formatUsd(mov.unit_cost_usd)}/{unitSuffix}</span>
                        )}
                        {mov.reference_type === 'delivery_note' && mov.reference_id && (
                          <Link
                            href={`/ventas/${mov.reference_id}`}
                            className="font-medium text-(--info-fg) hover:underline"
                          >
                            Ver nota de entrega
                          </Link>
                        )}
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-(--fg-muted)">Responsable: {actor}</p>
                </li>
              );
            })}
          </ul>

          {/* Paginación */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-(--border-subtle) px-4 py-3">
              <span className="text-xs text-(--fg-muted) tabular-nums">
                Página {currentPage} de {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-3.5" />
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Siguiente
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
