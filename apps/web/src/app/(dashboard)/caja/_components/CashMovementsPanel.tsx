'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  SearchBox,
  Select,
  Tooltip,
  cn,
} from '@/components/ui';
import {
  PAYMENT_METHOD_LABELS,
  filterSessionMovements,
  formatAmount,
  formatCashDateTime,
  formatCurrencyAmount,
  type CashMovementKind,
  type CashMovementRow,
} from '../_lib/cash-helpers';

const PAGE_SIZE = 15;

const KIND_TABS: ReadonlyArray<{ value: 'all' | CashMovementKind; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'inflow', label: 'Ingresos' },
  { value: 'outflow', label: 'Egresos' },
];

export default function CashMovementsPanel({
  movements,
  salesCount,
  canSell,
}: {
  movements: ReadonlyArray<CashMovementRow>;
  salesCount: number;
  canSell: boolean;
}) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | CashMovementKind>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | 'USD' | 'BS' | 'USDT'>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const availableMethods = useMemo(() => {
    const set = new Set<string>();
    for (const row of movements) {
      set.add(row.method);
    }
    return [...set];
  }, [movements]);

  const filtered = useMemo(
    () =>
      filterSessionMovements(movements, {
        query: debouncedQuery,
        kind: kindFilter,
        currency: currencyFilter,
        method: methodFilter,
      }),
    [movements, debouncedQuery, kindFilter, currencyFilter, methodFilter]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const paginatedRows = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    kindFilter !== 'all' ||
    currencyFilter !== 'all' ||
    methodFilter !== 'all';

  const resetFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setKindFilter('all');
    setCurrencyFilter('all');
    setMethodFilter('all');
    setPage(1);
  };

  const inflowCount = movements.filter((m) => m.kind === 'inflow').length;
  const outflowCount = movements.filter((m) => m.kind === 'outflow').length;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Movimientos de caja</CardTitle>
            <Badge variant="neutral">
              {movements.length}{' '}
              {movements.length === 1 ? 'registro' : 'registros'}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-(--fg-secondary) tabular-nums">
            {inflowCount} {inflowCount === 1 ? 'cobro' : 'cobros'} · {salesCount}{' '}
            {salesCount === 1 ? 'nota emitida' : 'notas emitidas'} · {outflowCount}{' '}
            {outflowCount === 1 ? 'reembolso' : 'reembolsos'}
          </p>
        </div>

        {movements.length > 0 && (
          <div
            role="tablist"
            aria-label="Filtrar movimientos por tipo"
            className="inline-flex items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-0.5"
          >
            {KIND_TABS.map((tab) => {
              const active = kindFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setKindFilter(tab.value);
                    setPage(1);
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                      : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </CardHeader>

      {movements.length > 0 && (
        <div className="flex flex-col gap-2.5 border-b border-(--border-subtle) bg-(--bg-surface-subtle)/40 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <SearchBox
            value={query}
            onChange={(val) => {
              setQuery(val);
              setPage(1);
            }}
            onDebouncedChange={setDebouncedQuery}
            placeholder="Buscar por nota, referencia, motivo, método o responsable..."
            ariaLabel="Buscar movimientos de caja"
            className="sm:flex-1"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filtrar por moneda"
              value={currencyFilter}
              onChange={(event) => {
                setCurrencyFilter(event.target.value as 'all' | 'USD' | 'BS' | 'USDT');
                setPage(1);
              }}
              className="w-auto min-w-[132px] h-8.5 min-h-[34px]"
            >
              <option value="all">Todas monedas</option>
              <option value="USD">USD ($)</option>
              <option value="BS">Bolívares (Bs.)</option>
              <option value="USDT">USDT</option>
            </Select>

            {availableMethods.length > 1 && (
              <Select
                aria-label="Filtrar por método"
                value={methodFilter}
                onChange={(event) => {
                  setMethodFilter(event.target.value);
                  setPage(1);
                }}
                className="w-auto min-w-[152px] h-8.5 min-h-[34px]"
              >
                <option value="all">Todos los métodos</option>
                {availableMethods.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method] ?? method}
                  </option>
                ))}
              </Select>
            )}

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Limpiar
              </Button>
            )}
          </div>
        </div>
      )}

      {movements.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="size-4" strokeWidth={1.75} />}
          title="Sin movimientos en esta sesión"
          description="Los cobros de ventas y reembolsos aparecerán aquí automáticamente a medida que operes en el punto de venta."
          action={
            canSell ? (
              <Link
                href="/ventas?modo=nueva"
                className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary) hover:bg-(--bg-primary-hover)"
              >
                Registrar primera venta
              </Link>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="size-4" strokeWidth={1.75} />}
          title="Sin coincidencias para los filtros aplicados"
          description="Prueba cambiando la moneda, el tipo de movimiento o el texto buscado."
          action={
            <Button variant="secondary" size="sm" onClick={resetFilters}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Limpiar filtros
            </Button>
          }
        />
      ) : (
        <>
          {/* Tabla desktop (lg+) */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/70 text-[11px] font-medium text-(--fg-secondary)">
                <tr>
                  <th className="px-5 py-2.5">Movimiento</th>
                  <th className="px-4 py-2.5">Descripción / Referencia</th>
                  <th className="px-4 py-2.5">Método</th>
                  <th className="px-4 py-2.5 text-right">Importe original</th>
                  <th className="px-4 py-2.5 text-right">USD eq.</th>
                  <th className="px-4 py-2.5">Responsable</th>
                  <th className="px-5 py-2.5 text-right">Fecha y hora</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {paginatedRows.map((row) => {
                  const isInflow = row.kind === 'inflow';
                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        'transition-colors hover:bg-(--bg-surface-subtle)/50',
                        !isInflow && 'bg-(--danger-bg)/25'
                      )}
                    >
                      <td className="px-5 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Badge variant={isInflow ? 'success' : 'danger'}>
                            {isInflow ? (
                              <ArrowDownLeft className="size-3" aria-hidden="true" />
                            ) : (
                              <ArrowUpRight className="size-3" aria-hidden="true" />
                            )}
                            {row.typeLabel}
                          </Badge>
                          {row.isVoided && (
                            <Tooltip content="El pago ingresó originalmente; si hubo devolución aparece como reembolso separado.">
                              <Badge variant="warning">Nota anulada</Badge>
                            </Tooltip>
                          )}
                        </div>
                      </td>

                      <td className="max-w-[260px] px-4 py-3">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="truncate font-medium text-(--fg-primary)" title={row.description}>
                            {row.description}
                          </span>
                          {row.deliveryNoteId && (
                            <Link
                              href={`/ventas/${row.deliveryNoteId}`}
                              className="inline-flex shrink-0 items-center text-(--fg-muted) hover:text-(--fg-primary) transition-colors"
                              aria-label={`Ver detalle de nota ${row.noteNumber ?? ''}`}
                            >
                              <ExternalLink className="size-3" aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-(--fg-primary)">{row.methodLabel}</span>
                          <Badge variant="neutral">{row.currency}</Badge>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                        <div
                          className={cn(
                            'font-semibold',
                            isInflow ? 'text-(--success-fg)' : 'text-(--danger-fg)'
                          )}
                        >
                          {isInflow ? '+' : '-'}
                          {formatCurrencyAmount(row.currency, row.amountOriginal)}
                        </div>
                        {row.currency === 'BS' && row.exchangeRateUsed > 0 && (
                          <div className="text-[11px] text-(--fg-muted)">
                            Tasa {formatAmount(row.exchangeRateUsed)} Bs.
                          </div>
                        )}
                      </td>

                      <td
                        className={cn(
                          'px-4 py-3 text-right whitespace-nowrap font-mono font-semibold tabular-nums',
                          isInflow ? 'text-(--fg-primary)' : 'text-(--danger-fg)'
                        )}
                      >
                        {isInflow ? '+' : '-'}${formatAmount(row.amountUsdEquivalent)}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-(--fg-secondary)">
                        {row.actorName}
                      </td>

                      <td className="px-5 py-3 text-right whitespace-nowrap font-mono text-[11px] tabular-nums text-(--fg-secondary)">
                        {formatCashDateTime(row.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Tarjetas compactas en móvil y tablet (< lg) — sin desbordamiento horizontal */}
          <div className="divide-y divide-(--border-subtle) lg:hidden">
            {paginatedRows.map((row) => {
              const isInflow = row.kind === 'inflow';
              return (
                <div
                  key={row.id}
                  className={cn(
                    'space-y-2 px-4 py-3.5',
                    !isInflow && 'bg-(--danger-bg)/20'
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <Badge variant={isInflow ? 'success' : 'danger'}>
                        {isInflow ? (
                          <ArrowDownLeft className="size-3" aria-hidden="true" />
                        ) : (
                          <ArrowUpRight className="size-3" aria-hidden="true" />
                        )}
                        {row.typeLabel}
                      </Badge>
                      <Badge variant="neutral">{row.currency}</Badge>
                      {row.isVoided && <Badge variant="warning">Nota anulada</Badge>}
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div
                        className={cn(
                          'text-sm font-semibold',
                          isInflow ? 'text-(--success-fg)' : 'text-(--danger-fg)'
                        )}
                      >
                        {isInflow ? '+' : '-'}
                        {formatCurrencyAmount(row.currency, row.amountOriginal)}
                      </div>
                      <div className="text-[11px] text-(--fg-muted)">
                        {isInflow ? '+' : '-'}${formatAmount(row.amountUsdEquivalent)} USD eq.
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-(--fg-primary)">
                      {row.description}
                    </span>
                    {row.deliveryNoteId && (
                      <Link
                        href={`/ventas/${row.deliveryNoteId}`}
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-(--fg-secondary) hover:text-(--fg-primary)"
                      >
                        Ver nota
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </Link>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-(--fg-secondary)">
                    <span>
                      {row.methodLabel} · {row.actorName}
                    </span>
                    <span className="font-mono tabular-nums text-(--fg-muted)">
                      {formatCashDateTime(row.createdAt)}
                      {row.currency === 'BS' && row.exchangeRateUsed > 0
                        ? ` · ${formatAmount(row.exchangeRateUsed)} Bs.`
                        : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Paginación cuando aplica */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border-subtle) px-4 py-3 text-xs sm:px-5">
              <span className="text-(--fg-secondary) tabular-nums">
                Mostrando {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, filtered.length)} de{' '}
                {filtered.length} movimientos
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  Anterior
                </Button>
                <span className="px-2 font-mono text-[11px] tabular-nums text-(--fg-secondary)">
                  {safePage} / {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Siguiente
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
