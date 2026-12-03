'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Eye,
  Plus,
  ReceiptText,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import type { CustomerRow } from '@kora/db';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  SearchBox,
  Select,
  cn,
} from '@/components/ui';
import {
  computeSalesListMetrics,
  filterDeliveryNotesList,
  formatSalesDateTime,
  formatUsd,
  type DeliveryNoteListRow,
  type SalesPeriodFilter,
  type SalesStatusFilter,
} from '../_lib/sales-helpers';
import VoidNoteForm from './VoidNoteForm';

const STATUS_TABS: ReadonlyArray<{ value: SalesStatusFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'completed', label: 'Completadas' },
  { value: 'voided', label: 'Anuladas' },
];

export default function SalesHistoryView({
  notes,
  customers,
  customersEnabled,
  canSell,
  canVoid,
  hasOpenCash,
  onStartNewSale,
}: {
  notes: DeliveryNoteListRow[];
  customers: CustomerRow[];
  customersEnabled: boolean;
  canSell: boolean;
  canVoid: boolean;
  hasOpenCash: boolean;
  onStartNewSale: () => void;
}) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<SalesStatusFilter>('all');
  const [periodFilter, setPeriodFilter] = useState<SalesPeriodFilter>('all');
  const [customerFilter, setCustomerFilter] = useState<string>('all');

  const metrics = useMemo(() => computeSalesListMetrics(notes), [notes]);

  const filteredNotes = useMemo(
    () =>
      filterDeliveryNotesList(notes, {
        query: debouncedQuery,
        status: statusFilter,
        period: periodFilter,
        customerId: customerFilter,
      }),
    [notes, debouncedQuery, statusFilter, periodFilter, customerFilter]
  );

  const hasActiveFilters =
    Boolean(query.trim()) ||
    statusFilter !== 'all' ||
    periodFilter !== 'all' ||
    customerFilter !== 'all';

  const resetFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setStatusFilter('all');
    setPeriodFilter('all');
    setCustomerFilter('all');
  };

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.is_active),
    [customers]
  );

  return (
    <div className="space-y-5">
      {/* Banda compacta de indicadores reales derivados del listado */}
      <section
        aria-label="Resumen de ventas y notas"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Card variant="hero" className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-(--fg-hero-muted)">Ventas de hoy</span>
            <span className="font-mono text-[11px] tabular-nums text-(--fg-hero-muted)">
              {metrics.todayDateStr}
            </span>
          </div>
          <div className="font-mono text-2xl font-bold tracking-tight tabular-nums text-(--fg-hero)">
            {formatUsd(metrics.todayTotalUsd)}
          </div>
          <div className="text-[11px] text-(--fg-hero-muted) tabular-nums">
            {metrics.todayCount}{' '}
            {metrics.todayCount === 1 ? 'operación completada hoy' : 'operaciones completadas hoy'}
          </div>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-(--fg-secondary)">Notas completadas</span>
            <Badge variant="success">{metrics.completedCount}</Badge>
          </div>
          <div className="font-mono text-xl font-bold tracking-tight tabular-nums text-(--fg-primary)">
            {formatUsd(metrics.completedTotalUsd)}
          </div>
          <div className="text-[11px] text-(--fg-muted)">
            Acumulado en las últimas {metrics.totalLoaded} notas cargadas
          </div>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-(--fg-secondary)">Notas anuladas</span>
            <Badge variant={metrics.voidedCount > 0 ? 'danger' : 'neutral'}>
              {metrics.voidedCount}
            </Badge>
          </div>
          <div className="font-mono text-xl font-bold tracking-tight tabular-nums text-(--fg-primary)">
            {metrics.voidedCount}
          </div>
          <div className="text-[11px] text-(--fg-muted)">
            {metrics.voidedCount > 0
              ? 'Reversadas con registro en bitácora'
              : 'Sin anulaciones en el historial reciente'}
          </div>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-(--fg-secondary)">Turno de caja</span>
            <Badge variant={hasOpenCash ? 'success' : 'warning'} dot>
              {hasOpenCash ? 'Abierta' : 'Cerrada'}
            </Badge>
          </div>
          <div className="text-sm font-semibold text-(--fg-primary)">
            {hasOpenCash ? 'Lista para cobrar en mostrador' : 'Requiere apertura para vender'}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-(--fg-muted)">Control de sesiones</span>
            <Link
              href="/caja"
              className="inline-flex items-center gap-1 font-medium text-(--fg-primary) hover:underline"
            >
              <Wallet className="size-3" />
              Ir a caja
            </Link>
          </div>
        </Card>
      </section>

      {/* Panel principal del historial */}
      <Card className="overflow-hidden">
        {/* Barra de búsqueda y filtros reales */}
        <div className="flex flex-col gap-3 border-b border-(--border-subtle) px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <SearchBox
              value={query}
              onChange={setQuery}
              onDebouncedChange={setDebouncedQuery}
              debounceMs={260}
              placeholder="Buscar por #nota, cliente, documento u observación..."
              ariaLabel="Buscar notas de entrega"
              className="w-full sm:max-w-sm"
            />

            {/* Segmentado de estado */}
            <div
              role="group"
              aria-label="Filtrar por estado de nota"
              className="inline-flex shrink-0 items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-0.5"
            >
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(tab.value)}
                    className={cn(
                      'rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filtrar por periodo"
              value={periodFilter}
              onChange={(event) => setPeriodFilter(event.target.value as SalesPeriodFilter)}
              className="h-8.5 w-auto min-w-36 text-xs"
            >
              <option value="all">Todo el historial</option>
              <option value="today">Hoy (Venezuela)</option>
              <option value="7d">Últimos 7 días</option>
              <option value="30d">Últimos 30 días</option>
            </Select>

            {customersEnabled && activeCustomers.length > 0 && (
              <Select
                aria-label="Filtrar por cliente"
                value={customerFilter}
                onChange={(event) => setCustomerFilter(event.target.value)}
                className="h-8.5 w-auto min-w-40 max-w-52 text-xs"
              >
                <option value="all">Todos los clientes</option>
                <option value="occasional">Consumidor ocasional</option>
                {activeCustomers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </Select>
            )}

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <RotateCcw className="size-3.5" />
                Limpiar
              </Button>
            )}
          </div>
        </div>

        {/* Contenido: tabla escritorio + tarjetas móvil */}
        {notes.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-4" />}
            title="Aún no hay notas de entrega"
            description="Registra tu primera venta comercial para generar el correlativo, aplicar pagos y descontar stock automáticamente."
            action={
              canSell ? (
                <Button variant="primary" size="md" onClick={onStartNewSale}>
                  <Plus className="size-3.5" strokeWidth={2.2} />
                  Registrar primera venta
                </Button>
              ) : undefined
            }
          />
        ) : filteredNotes.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-4" />}
            title="Sin resultados para los filtros actuales"
            description="Prueba con otro número de nota, nombre de cliente o amplía el periodo seleccionado."
            action={
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Restablecer filtros
              </Button>
            }
          />
        ) : (
          <>
            {/* Tabla profesional POS en escritorio (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/70 text-[11px] font-medium text-(--fg-muted)">
                    <th className="px-5 py-2.5">Referencia</th>
                    <th className="px-4 py-2.5">Cliente</th>
                    <th className="px-4 py-2.5">Estado</th>
                    <th className="px-4 py-2.5 text-right">Tasa BCV</th>
                    <th className="px-4 py-2.5 text-right">Pagado</th>
                    <th className="px-4 py-2.5 text-right">Total USD</th>
                    <th className="px-5 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--border-subtle)">
                  {filteredNotes.map((note) => {
                    const isVoided = note.status === 'voided';
                    return (
                      <tr
                        key={note.id}
                        className="group transition-colors hover:bg-(--bg-surface-subtle)/50"
                      >
                        <td className="px-5 py-3 whitespace-nowrap">
                          <Link
                            href={`/ventas/${note.id}`}
                            className="inline-flex items-center gap-1 font-mono font-semibold text-(--fg-primary) hover:underline"
                          >
                            #{note.correlative_number}
                          </Link>
                          <div className="mt-0.5 text-[11px] text-(--fg-muted) tabular-nums">
                            {formatSalesDateTime(note.created_at)}
                          </div>
                        </td>

                        <td className="px-4 py-3 max-w-60">
                          <div className="truncate font-medium text-(--fg-primary)">
                            {note.customers?.name ?? 'Consumidor ocasional'}
                          </div>
                          {note.customers?.document_id ? (
                            <div className="mt-0.5 font-mono text-[11px] text-(--fg-muted)">
                              {note.customers.document_id}
                            </div>
                          ) : note.notes ? (
                            <div className="mt-0.5 truncate text-[11px] text-(--fg-muted)">
                              {note.notes}
                            </div>
                          ) : null}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={isVoided ? 'danger' : 'success'} dot>
                              {isVoided ? 'Anulada' : 'Completada'}
                            </Badge>
                            {isVoided && note.void_reason && (
                              <span
                                className="max-w-44 truncate text-[11px] text-(--fg-muted)"
                                title={note.void_reason}
                              >
                                {note.void_reason}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right font-mono text-[11px] tabular-nums text-(--fg-secondary) whitespace-nowrap">
                          {note.rate_bcv_usd
                            ? `${Number(note.rate_bcv_usd).toFixed(2)} Bs.`
                            : '—'}
                        </td>

                        <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary) whitespace-nowrap">
                          {formatUsd(Number(note.paid_usd))}
                        </td>

                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary) whitespace-nowrap">
                          {formatUsd(Number(note.total_usd))}
                        </td>

                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Link
                              href={`/ventas/${note.id}`}
                              className="kora-pressable inline-flex h-8 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-xs font-medium text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
                            >
                              <Eye className="size-3.5" strokeWidth={1.85} />
                              Detalle
                            </Link>
                            {canVoid && !isVoided && (
                              <VoidNoteForm
                                deliveryNoteId={note.id}
                                correlativeNumber={note.correlative_number}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tarjetas compactas en móvil (< md) */}
            <ul className="divide-y divide-(--border-subtle) md:hidden">
              {filteredNotes.map((note) => {
                const isVoided = note.status === 'voided';
                return (
                  <li key={note.id} className="px-4 py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/ventas/${note.id}`}
                            className="font-mono text-sm font-semibold text-(--fg-primary) hover:underline"
                          >
                            Nota #{note.correlative_number}
                          </Link>
                          <Badge variant={isVoided ? 'danger' : 'success'} dot>
                            {isVoided ? 'Anulada' : 'Completada'}
                          </Badge>
                        </div>
                        <div className="mt-1 truncate text-xs font-medium text-(--fg-secondary)">
                          {note.customers?.name ?? 'Consumidor ocasional'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-(--fg-muted) tabular-nums">
                          {formatSalesDateTime(note.created_at)}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="font-mono text-sm font-bold tabular-nums text-(--fg-primary)">
                          {formatUsd(Number(note.total_usd))}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] tabular-nums text-(--fg-muted)">
                          Pagado: {formatUsd(Number(note.paid_usd))}
                        </div>
                      </div>
                    </div>

                    {isVoided && note.void_reason && (
                      <p className="rounded-md bg-(--bg-surface-subtle) px-2.5 py-1.5 text-[11px] text-(--fg-muted)">
                        Motivo: {note.void_reason}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <Link
                        href={`/ventas/${note.id}`}
                        className="kora-pressable inline-flex min-h-9 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary) hover:bg-(--bg-surface-subtle)"
                      >
                        Ver detalle
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                      {canVoid && !isVoided && (
                        <VoidNoteForm
                          deliveryNoteId={note.id}
                          correlativeNumber={note.correlative_number}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Pie de conteo discreto */}
            <div className="flex items-center justify-between border-t border-(--border-subtle) bg-(--bg-surface-subtle)/40 px-5 py-2.5 text-[11px] text-(--fg-muted)">
              <span>
                Mostrando <strong className="font-mono text-(--fg-primary)">{filteredNotes.length}</strong>{' '}
                de <strong className="font-mono text-(--fg-primary)">{notes.length}</strong> notas cargadas
              </span>
              <span>Ordenadas de la más reciente a la anterior</span>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
