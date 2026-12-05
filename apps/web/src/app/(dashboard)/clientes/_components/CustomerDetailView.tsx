'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  ExternalLink,
  FileText,
  IdCard,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  Power,
  Receipt,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import type {
  CustomerProductPurchaseSummaryRow,
  CustomerPurchaseHistoryRow,
  CustomerPurchaseSummaryRow,
  CustomerRow,
} from '@kora/db';
import { setCustomerActiveAction } from '@/app/actions/customers';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  notify,
} from '@/components/ui';
import {
  formatCustomerDate,
  formatCustomerDateTime,
  formatCustomerUsd,
  getCustomerInitials,
} from '../_lib/customer-helpers';
import CustomerFormModal from './CustomerFormModal';

const HISTORY_PAGE_SIZE = 12;

type HistoryStatusFilter = 'all' | 'completed' | 'voided';

interface CustomerDetailViewProps {
  customer: CustomerRow;
  existingCustomers: Pick<CustomerRow, 'id' | 'name' | 'document_id'>[];
  summary: CustomerPurchaseSummaryRow | null;
  history: CustomerPurchaseHistoryRow[];
  topProducts: CustomerProductPurchaseSummaryRow[];
  canWriteCustomers: boolean;
}

export default function CustomerDetailView({
  customer,
  existingCustomers,
  summary,
  history,
  topProducts,
  canWriteCustomers,
}: CustomerDetailViewProps) {
  const router = useRouter();
  const statusSubmittingRef = useRef(false);

  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<HistoryStatusFilter>('all');
  const [historyPage, setHistoryPage] = useState(1);

  const completedPurchases = Number(summary?.completed_purchases ?? 0);
  const voidedPurchases = Number(summary?.voided_purchases ?? 0);
  const totalSpentUsd = Number(summary?.total_spent_usd ?? 0);
  const averageTicketUsd = Number(summary?.average_ticket_usd ?? 0);
  const totalRefundedUsd = Number(summary?.total_refunded_usd ?? 0);

  const sortedTopProducts = useMemo(
    () =>
      [...topProducts]
        .sort((a, b) => Number(b.total_spent_usd ?? 0) - Number(a.total_spent_usd ?? 0))
        .slice(0, 6),
    [topProducts]
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return history;
    return history.filter((row) => row.status === historyFilter);
  }, [history, historyFilter]);

  const totalHistoryPages = Math.max(1, Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE));
  const currentHistoryPage = Math.min(historyPage, totalHistoryPages);
  const paginatedHistory = useMemo(() => {
    const start = (currentHistoryPage - 1) * HISTORY_PAGE_SIZE;
    return filteredHistory.slice(start, start + HISTORY_PAGE_SIZE);
  }, [filteredHistory, currentHistoryPage]);

  const applyStatusToggle = async () => {
    if (statusSubmittingRef.current) return;
    statusSubmittingRef.current = true;
    setTogglingStatus(true);
    try {
      const formData = new FormData();
      formData.set('customer_id', customer.id);
      formData.set('is_active', customer.is_active ? 'false' : 'true');
      const result = await setCustomerActiveAction(null, formData);
      if (result.error) {
        notify.error(result.error);
        return;
      }
      notify.success(
        customer.is_active ? 'Cliente desactivado' : 'Cliente reactivado',
        {
          description: customer.is_active
            ? `${customer.name} dejó de mostrarse para nuevas ventas.`
            : `${customer.name} vuelve a estar disponible en Ventas.`,
        }
      );
      setConfirmDeactivate(false);
      router.refresh();
    } finally {
      statusSubmittingRef.current = false;
      setTogglingStatus(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Navegación de regreso */}
      <div>
        <Link
          href="/clientes"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-(--fg-secondary) transition-colors hover:text-(--fg-primary)"
        >
          <ArrowLeft className="size-3.5" />
          Volver a Clientes
        </Link>
      </div>

      {/* Encabezado del perfil */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3.5 min-w-0">
          <span
            aria-hidden="true"
            className="grid size-12 shrink-0 place-items-center rounded-xl border border-(--border-subtle) bg-(--bg-surface) text-sm font-semibold text-(--fg-primary)"
          >
            {getCustomerInitials(customer.name)}
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary) wrap-break-word">
                {customer.name}
              </h1>
              <Badge variant={customer.is_active ? 'success' : 'neutral'}>
                {customer.is_active ? 'Activo' : 'Inactivo'}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-(--fg-secondary)">
              <span className="inline-flex items-center gap-1 font-mono">
                <IdCard className="size-3.5 text-(--fg-muted)" />
                {customer.document_id || 'Sin documento'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Calendar className="size-3.5 text-(--fg-muted)" />
                Cliente desde {formatCustomerDate(customer.created_at)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWriteCustomers && customer.is_active && (
            <Link
              href="/ventas?modo=nueva"
              className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary) transition-colors hover:bg-(--bg-surface-hover)"
            >
              <ShoppingBag className="size-3.5 text-(--fg-muted)" />
              Nueva venta
            </Link>
          )}

          {canWriteCustomers && (
            <>
              <Button type="button" variant="primary" onClick={() => setEditOpen(true)}>
                <Pencil className="size-3.5" />
                Editar cliente
              </Button>
              <Button
                type="button"
                variant="ghost"
                loading={togglingStatus}
                onClick={() => {
                  if (customer.is_active) {
                    setConfirmDeactivate(true);
                  } else {
                    void applyStatusToggle();
                  }
                }}
                className={
                  customer.is_active
                    ? 'text-(--danger-fg) hover:bg-(--danger-bg)'
                    : 'text-(--success-fg) hover:bg-(--success-bg)'
                }
              >
                <Power className="size-3.5" />
                {customer.is_active ? 'Desactivar' : 'Reactivar'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPIs de actividad comercial */}
      <section
        aria-label="Resumen comercial del cliente"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Card variant="hero" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium opacity-80">Total histórico</span>
            <DollarSign className="size-4 opacity-75" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {formatCustomerUsd(totalSpentUsd)}
          </p>
          <p className="mt-1 text-[11px] opacity-75 tabular-nums">
            {totalRefundedUsd > 0
              ? `Reembolsos: ${formatCustomerUsd(totalRefundedUsd)}`
              : 'Ventas completadas acumuladas'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Compras completadas
            </span>
            <ShoppingBag className="size-4 text-(--success-fg)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {completedPurchases}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) tabular-nums">
            {voidedPurchases > 0
              ? `${voidedPurchases} ${voidedPurchases === 1 ? 'anulada' : 'anuladas'}`
              : 'Sin notas anuladas'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Ticket promedio
            </span>
            <TrendingUp className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {completedPurchases > 0 ? formatCustomerUsd(averageTicketUsd) : '—'}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted)">
            Promedio por compra completada
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Última compra
            </span>
            <Clock className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-lg font-semibold tabular-nums text-(--fg-primary)">
            {summary?.last_purchase_at
              ? formatCustomerDate(summary.last_purchase_at)
              : 'Sin compras'}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) tabular-nums">
            {summary?.first_purchase_at
              ? `Primera: ${formatCustomerDate(summary.first_purchase_at)}`
              : 'Aún sin actividad comercial'}
          </p>
        </Card>
      </section>

      {/* Información general + Historial de ventas */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,0.88fr)_minmax(0,1.42fr)]">
        {/* Columna izquierda: Ficha y productos frecuentes */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Información general</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5 text-xs">
              <dl className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <IdCard className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-(--fg-muted)">Documento de identidad / RIF</dt>
                    <dd className="mt-0.5 font-mono font-medium text-(--fg-primary)">
                      {customer.document_id || 'No registrado'}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Phone className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-(--fg-muted)">Teléfono</dt>
                    <dd className="mt-0.5 font-mono font-medium text-(--fg-primary) tabular-nums">
                      {customer.phone || 'No registrado'}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Mail className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-(--fg-muted)">Correo electrónico</dt>
                    <dd className="mt-0.5 font-medium text-(--fg-primary) wrap-break-word">
                      {customer.email || 'No registrado'}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-(--fg-muted)">Dirección</dt>
                    <dd className="mt-0.5 font-medium text-(--fg-primary) wrap-break-word">
                      {customer.address || 'No registrada'}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <FileText className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-(--fg-muted)">Notas internas</dt>
                    <dd className="mt-0.5 leading-relaxed text-(--fg-secondary) wrap-break-word">
                      {customer.notes || 'Sin observaciones registradas.'}
                    </dd>
                  </div>
                </div>
              </dl>

              <div className="border-t border-(--border-subtle) pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-(--fg-muted) tabular-nums">
                <span>Creado: {formatCustomerDateTime(customer.created_at)}</span>
                <span>Actualizado: {formatCustomerDate(customer.updated_at)}</span>
              </div>
            </CardContent>
          </Card>

          {sortedTopProducts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Productos más comprados</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ul className="divide-y divide-(--border-subtle)">
                  {sortedTopProducts.map((item) => (
                    <li
                      key={`${item.product_id ?? item.product_name}`}
                      className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Package className="size-4 shrink-0 text-(--fg-muted)" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-(--fg-primary)">
                            {item.product_name}
                          </p>
                          <p className="text-[11px] text-(--fg-muted) tabular-nums">
                            {Number(item.total_quantity ?? 0)} {item.unit} ·{' '}
                            {Number(item.purchase_count ?? 0)}{' '}
                            {Number(item.purchase_count ?? 0) === 1 ? 'compra' : 'compras'}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-(--fg-primary)">
                        {formatCustomerUsd(item.total_spent_usd)}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Columna derecha: Historial de ventas */}
        <Card className="overflow-hidden">
          <CardHeader>
            <div className="space-y-0.5">
              <CardTitle>Historial de ventas</CardTitle>
              <p className="text-xs text-(--fg-muted) tabular-nums">
                {history.length} {history.length === 1 ? 'nota asociada' : 'notas asociadas'}
              </p>
            </div>

            {history.length > 0 && (
              <div
                className="inline-flex items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-0.5"
                role="group"
                aria-label="Filtrar historial por estado"
              >
                {(
                  [
                    { key: 'all', label: 'Todas' },
                    { key: 'completed', label: 'Completadas' },
                    { key: 'voided', label: 'Anuladas' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setHistoryFilter(item.key);
                      setHistoryPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      historyFilter === item.key
                        ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                        : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </CardHeader>

          {history.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Receipt className="size-6" />}
                title="Sin compras registradas todavía"
                description="Cuando este cliente realice compras en Ventas, sus notas de entrega aparecerán aquí automáticamente."
                action={
                  canWriteCustomers && customer.is_active ? (
                    <Link
                      href="/ventas?modo=nueva"
                      className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
                    >
                      <ShoppingBag className="size-3.5" />
                      Ir a Nueva venta
                    </Link>
                  ) : undefined
                }
              />
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Receipt className="size-5" />}
                title="Sin notas para este filtro"
                description="No hay notas de entrega que coincidan con el estado seleccionado."
                action={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setHistoryFilter('all')}
                  >
                    Ver todas
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                      <th className="px-4 py-3">Nota</th>
                      <th className="px-4 py-3">Fecha</th>
                      <th className="px-4 py-3 text-right">Ítems</th>
                      <th className="px-4 py-3 text-right">Total USD</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {paginatedHistory.map((sale) => {
                      const isVoided = sale.status === 'voided';
                      const refunded = Number(sale.total_refunded_usd ?? 0);
                      const noteId = sale.delivery_note_id ?? '';

                      return (
                        <tr
                          key={noteId}
                          className="transition-colors hover:bg-(--bg-surface-hover)"
                        >
                          <td className="px-4 py-3 whitespace-nowrap font-mono font-semibold text-(--fg-primary)">
                            <Link href={`/ventas/${noteId}`} className="hover:underline">
                              #{sale.correlative_number ?? '—'}
                            </Link>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-(--fg-secondary) tabular-nums">
                            {formatCustomerDateTime(sale.created_at)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {Number(sale.item_count ?? 0)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                            <span
                              className={`font-semibold ${
                                isVoided
                                  ? 'line-through text-(--fg-muted)'
                                  : 'text-(--fg-primary)'
                              }`}
                            >
                              {formatCustomerUsd(sale.total_usd)}
                            </span>
                            {refunded > 0 && (
                              <div className="mt-0.5 text-[11px] text-(--warning-fg)">
                                Reemb.: {formatCustomerUsd(refunded)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge variant={isVoided ? 'danger' : 'success'}>
                              {isVoided ? 'Anulada' : 'Completada'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <Link
                              href={`/ventas/${noteId}`}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-[11px] font-medium text-(--fg-secondary) transition-colors hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)"
                            >
                              Ver nota
                              <ExternalLink className="size-3" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="divide-y divide-(--border-subtle) sm:hidden">
                {paginatedHistory.map((sale) => {
                  const isVoided = sale.status === 'voided';
                  const refunded = Number(sale.total_refunded_usd ?? 0);
                  const noteId = sale.delivery_note_id ?? '';
                  return (
                    <li key={noteId} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/ventas/${noteId}`}
                            className="font-mono text-sm font-semibold text-(--fg-primary) hover:underline"
                          >
                            Nota #{sale.correlative_number ?? '—'}
                          </Link>
                          <p className="text-[11px] text-(--fg-muted) tabular-nums">
                            {formatCustomerDateTime(sale.created_at)}
                          </p>
                        </div>
                        <Badge variant={isVoided ? 'danger' : 'success'}>
                          {isVoided ? 'Anulada' : 'Completada'}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-(--fg-secondary) tabular-nums">
                          {Number(sale.item_count ?? 0)}{' '}
                          {Number(sale.item_count ?? 0) === 1 ? 'ítem' : 'ítems'}
                          {refunded > 0 && ` · Reemb. ${formatCustomerUsd(refunded)}`}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            isVoided ? 'line-through text-(--fg-muted)' : 'text-(--fg-primary)'
                          }`}
                        >
                          {formatCustomerUsd(sale.total_usd)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {totalHistoryPages > 1 && (
                <div className="flex items-center justify-between border-t border-(--border-subtle) px-4 py-3">
                  <span className="text-xs text-(--fg-muted) tabular-nums">
                    Página {currentHistoryPage} de {totalHistoryPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={currentHistoryPage <= 1}
                      onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="size-3.5" />
                      Anterior
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={currentHistoryPage >= totalHistoryPages}
                      onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                    >
                      Siguiente
                      <ChevronRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      {/* Modales */}
      {canWriteCustomers && (
        <>
          <CustomerFormModal
            open={editOpen}
            onOpenChange={setEditOpen}
            customer={customer}
            existingCustomers={existingCustomers}
          />

          <ConfirmDialog
            open={confirmDeactivate}
            onOpenChange={(next) => {
              if (!next && !togglingStatus) setConfirmDeactivate(false);
            }}
            title="Desactivar cliente"
            description={`¿Deseas desactivar a "${customer.name}"? Dejará de aparecer en el selector de Ventas, pero conservará su historial de compras.`}
            confirmLabel="Desactivar cliente"
            destructive
            loading={togglingStatus}
            onConfirm={() => {
              void applyStatusToggle();
            }}
          />
        </>
      )}
    </div>
  );
}
