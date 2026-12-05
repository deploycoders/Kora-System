'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  DollarSign,
  ExternalLink,
  IdCard,
  Mail,
  MoreHorizontal,
  Pencil,
  Phone,
  Power,
  ShieldAlert,
  ShoppingBag,
  UserPlus,
  Users,
} from 'lucide-react';
import type { CustomerPurchaseSummaryRow, CustomerRow } from '@kora/db';
import { setCustomerActiveAction } from '@/app/actions/customers';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DropdownMenu,
  EmptyState,
  SearchBox,
  Select,
  Tooltip,
  notify,
} from '@/components/ui';
import {
  buildCustomerSummaryMap,
  computeCustomerMetrics,
  filterAndSortCustomers,
  formatCustomerDate,
  formatCustomerUsd,
  getCustomerInitials,
  type CustomerActivityFilter,
  type CustomerSortKey,
  type CustomerStatusFilter,
} from '../_lib/customer-helpers';
import CustomerFormModal from './CustomerFormModal';

const PAGE_SIZE = 20;

interface CustomersWorkspaceProps {
  customers: CustomerRow[];
  purchaseSummaries: CustomerPurchaseSummaryRow[];
  canWriteCustomers: boolean;
  readOnlyReason?: string | null;
}

export default function CustomersWorkspace({
  customers,
  purchaseSummaries,
  canWriteCustomers,
  readOnlyReason = null,
}: CustomersWorkspaceProps) {
  const router = useRouter();
  const statusSubmittingRef = useRef(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CustomerStatusFilter>('all');
  const [activityFilter, setActivityFilter] = useState<CustomerActivityFilter>('all');
  const [sortKey, setSortKey] = useState<CustomerSortKey>('name_asc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRow | null>(null);

  const [toggleTarget, setToggleTarget] = useState<CustomerRow | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const summaryByCustomerId = useMemo(
    () => buildCustomerSummaryMap(purchaseSummaries),
    [purchaseSummaries]
  );

  const metrics = useMemo(
    () => computeCustomerMetrics(customers, summaryByCustomerId),
    [customers, summaryByCustomerId]
  );

  const filteredCustomers = useMemo(
    () =>
      filterAndSortCustomers(customers, summaryByCustomerId, {
        query: searchQuery,
        status: statusFilter,
        activity: activityFilter,
        sort: sortKey,
      }),
    [customers, summaryByCustomerId, searchQuery, statusFilter, activityFilter, sortKey]
  );

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedCustomers = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredCustomers.slice(start, start + PAGE_SIZE);
  }, [filteredCustomers, currentPage]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== 'all' ||
    activityFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setActivityFilter('all');
    setPage(1);
  };

  const openCreateModal = () => {
    setEditingCustomer(null);
    setFormOpen(true);
  };

  const openEditModal = (customer: CustomerRow) => {
    setEditingCustomer(customer);
    setFormOpen(true);
  };

  const applyStatusToggle = async (customer: CustomerRow) => {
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
            ? `${customer.name} dejó de mostrarse para nuevas ventas en el POS.`
            : `${customer.name} vuelve a estar disponible en Ventas.`,
        }
      );
      setToggleTarget(null);
      router.refresh();
    } finally {
      statusSubmittingRef.current = false;
      setTogglingStatus(false);
    }
  };

  const handleStatusClick = (customer: CustomerRow) => {
    if (customer.is_active) {
      setToggleTarget(customer);
    } else {
      void applyStatusToggle(customer);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary)">
              Clientes
            </h1>
            {!canWriteCustomers && <Badge variant="neutral">Solo lectura</Badge>}
          </div>
          <p className="text-xs text-(--fg-secondary)">
            Directorio comercial, identificación por cédula o RIF y seguimiento de historial de compras.
          </p>
        </div>

        {canWriteCustomers && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" onClick={openCreateModal}>
              <UserPlus className="size-3.5" />
              Nuevo cliente
            </Button>
          </div>
        )}
      </div>

      {!canWriteCustomers && readOnlyReason && (
        <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-4 py-3 text-xs text-(--fg-secondary)">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
          <span>{readOnlyReason}</span>
        </div>
      )}

      {/* Indicadores compactos */}
      <section
        aria-label="Indicadores de clientes"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Card variant="hero" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium opacity-80">Total de clientes</span>
            <Users className="size-4 opacity-75" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {metrics.totalCustomers}
          </p>
          <p className="mt-1 text-[11px] opacity-75 tabular-nums">
            {metrics.activeCustomers} activos · {metrics.inactiveCustomers} inactivos
          </p>
        </Card>

        <button
          type="button"
          onClick={() => {
            setActivityFilter((prev) => (prev === 'recent_30d' ? 'all' : 'recent_30d'));
            setPage(1);
          }}
          className={`group text-left rounded-xl border p-4 transition-colors ${activityFilter === 'recent_30d'
            ? 'border-(--border-strong) bg-(--bg-surface-active)'
            : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong) hover:bg-(--bg-surface-hover)'
            }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Registrados (30 días)
            </span>
            <UserPlus className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {metrics.recentCustomersCount}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) group-hover:text-(--fg-secondary)">
            {activityFilter === 'recent_30d' ? 'Mostrando recientes' : 'Filtrar altas recientes'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActivityFilter((prev) => (prev === 'with_purchases' ? 'all' : 'with_purchases'));
            setPage(1);
          }}
          className={`group text-left rounded-xl border p-4 transition-colors ${activityFilter === 'with_purchases'
            ? 'border-(--border-strong) bg-(--bg-surface-active)'
            : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong) hover:bg-(--bg-surface-hover)'
            }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Con actividad comercial
            </span>
            <ShoppingBag className="size-4 text-(--success-fg)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {metrics.customersWithActivityCount}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) group-hover:text-(--fg-secondary)">
            {metrics.totalCustomers > 0
              ? `${Math.round((metrics.customersWithActivityCount / metrics.totalCustomers) * 100)}% con compras completadas`
              : 'Sin compras registradas'}
          </p>
        </button>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Compras acumuladas
            </span>
            <DollarSign className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {formatCustomerUsd(metrics.totalHistoricalRevenueUsd)}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted)">
            Total histórico asociado a clientes
          </p>
        </Card>
      </section>

      {/* Barra de búsqueda, filtros y ordenamiento */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="w-full sm:w-80">
            <SearchBox
              value={searchQuery}
              onChange={(value) => {
                setSearchQuery(value);
                setPage(1);
              }}
              placeholder="Buscar por nombre, cédula/RIF, teléfono o correo..."
              ariaLabel="Buscar clientes"
            />
          </div>

          <div
            className="inline-flex items-center rounded-[10px] border border-(--border-subtle) bg-(--bg-surface) p-0.5"
            role="group"
            aria-label="Filtrar por estado"
          >
            {(
              [
                { key: 'all', label: 'Todos' },
                { key: 'active', label: 'Activos' },
                { key: 'inactive', label: 'Inactivos' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setStatusFilter(item.key);
                  setPage(1);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${statusFilter === item.key
                  ? 'bg-(--bg-surface-active) text-(--fg-primary)'
                  : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                  }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <Select
            aria-label="Filtrar por actividad"
            value={activityFilter}
            onChange={(e) => {
              setActivityFilter(e.target.value as CustomerActivityFilter);
              setPage(1);
            }}
            className="sm:w-48"
          >
            <option value="all">Toda la actividad</option>
            <option value="with_purchases">Con compras</option>
            <option value="without_purchases">Sin compras</option>
            <option value="recent_30d">Registrados (30 días)</option>
          </Select>

          {hasActiveFilters && (
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
              Limpiar filtros
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:justify-end">
          <span className="shrink-0 whitespace-nowrap text-xs text-(--fg-muted) tabular-nums">
            {filteredCustomers.length} de {customers.length}
          </span>

          <Select
            aria-label="Ordenar clientes"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as CustomerSortKey)}
            className="w-48 shrink-0"
          >
            <option value="name_asc">Nombre (A–Z)</option>
            <option value="name_desc">Nombre (Z–A)</option>
            <option value="created_desc">Más recientes</option>
            <option value="created_asc">Más antiguos</option>
            <option value="purchases_desc">Más compras</option>
            <option value="spent_desc">Mayor monto</option>
            <option value="last_purchase_desc">Última compra</option>
          </Select>
        </div>
      </div>

      {/* Contenido: estados vacíos o listado responsivo */}
      {customers.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Users className="size-6" />}
            title="Aún no tienes clientes registrados"
            description="Registra tus primeros clientes para agilizar la emisión de notas de entrega y llevar su historial comercial."
            action={
              canWriteCustomers ? (
                <Button type="button" variant="primary" onClick={openCreateModal}>
                  <UserPlus className="size-4" />
                  Registrar primer cliente
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : filteredCustomers.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Users className="size-5" />}
            title="Sin clientes para los filtros aplicados"
            description="No se encontraron coincidencias con tu búsqueda actual. Prueba con otro criterio o limpia los filtros."
            action={
              <Button type="button" variant="secondary" size="sm" onClick={resetFilters}>
                Limpiar filtros
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* Tabla escritorio */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Documento</th>
                  <th className="px-4 py-3">Teléfono</th>
                  <th className="px-4 py-3">Correo</th>
                  <th className="px-4 py-3 text-right">Actividad</th>
                  <th className="px-4 py-3">Registro</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {paginatedCustomers.map((customer) => {
                  const summary = summaryByCustomerId.get(customer.id);
                  const purchases = Number(summary?.completed_purchases ?? 0);
                  const spent = Number(summary?.total_spent_usd ?? 0);

                  return (
                    <tr
                      key={customer.id}
                      className={`transition-colors hover:bg-(--bg-surface-hover) ${!customer.is_active ? 'opacity-70' : ''
                        }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            aria-hidden="true"
                            className="grid size-8 shrink-0 place-items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-semibold text-(--fg-secondary)"
                          >
                            {getCustomerInitials(customer.name)}
                          </span>
                          <div className="min-w-0">
                            <Link
                              href={`/clientes/${customer.id}`}
                              className="block truncate font-semibold text-(--fg-primary) hover:underline"
                            >
                              {customer.name}
                            </Link>
                            {customer.address && (
                              <span className="block truncate max-w-60 text-[11px] text-(--fg-muted)">
                                {customer.address}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap font-mono text-(--fg-secondary)">
                        {customer.document_id || <span className="text-(--fg-muted)">—</span>}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap font-mono text-(--fg-secondary) tabular-nums">
                        {customer.phone || <span className="text-(--fg-muted)">—</span>}
                      </td>

                      <td className="px-4 py-3 max-w-50">
                        {customer.email ? (
                          <span
                            className="block truncate text-(--fg-secondary)"
                            title={customer.email}
                          >
                            {customer.email}
                          </span>
                        ) : (
                          <span className="text-(--fg-muted)">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {purchases > 0 ? (
                          <div>
                            <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                              {formatCustomerUsd(spent)}
                            </span>
                            <div className="mt-0.5 text-[11px] text-(--fg-muted) tabular-nums">
                              {purchases} {purchases === 1 ? 'compra' : 'compras'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-(--fg-muted)">Sin compras</span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-(--fg-secondary) tabular-nums">
                        <div>{formatCustomerDate(customer.created_at)}</div>
                        {summary?.last_purchase_at && (
                          <div className="mt-0.5 text-[11px] text-(--fg-muted)">
                            Últ.: {formatCustomerDate(summary.last_purchase_at)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={customer.is_active ? 'success' : 'neutral'}>
                          {customer.is_active ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Tooltip content="Ver perfil y compras">
                            <Link
                              href={`/clientes/${customer.id}`}
                              aria-label={`Ver perfil de ${customer.name}`}
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-transparent text-(--fg-secondary) transition-colors hover:border-(--border-subtle) hover:bg-(--bg-surface) hover:text-(--fg-primary)"
                            >
                              <ExternalLink className="size-3.5" />
                            </Link>
                          </Tooltip>

                          <DropdownMenu
                            align="right"
                            trigger={({ open, toggle }) => (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-8"
                                aria-label={`Más acciones para ${customer.name}`}
                                aria-expanded={open}
                                onClick={toggle}
                              >
                                <MoreHorizontal className="size-4" />
                              </Button>
                            )}
                          >
                            {({ close }) => (
                              <div className="space-y-0.5 text-xs">
                                <Link
                                  href={`/clientes/${customer.id}`}
                                  role="menuitem"
                                  onClick={close}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-(--fg-primary) transition-colors hover:bg-(--bg-surface-hover)"
                                >
                                  <ExternalLink className="size-3.5 text-(--fg-muted)" />
                                  Ver detalle e historial
                                </Link>
                                {canWriteCustomers && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        close();
                                        openEditModal(customer);
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-(--fg-primary) transition-colors hover:bg-(--bg-surface-hover)"
                                    >
                                      <Pencil className="size-3.5 text-(--fg-muted)" />
                                      Editar datos
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        close();
                                        handleStatusClick(customer);
                                      }}
                                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${customer.is_active
                                        ? 'text-(--danger-fg) hover:bg-(--danger-bg)'
                                        : 'text-(--success-fg) hover:bg-(--success-bg)'
                                        }`}
                                    >
                                      <Power className="size-3.5" />
                                      {customer.is_active
                                        ? 'Desactivar cliente'
                                        : 'Reactivar cliente'}
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Tarjetas móvil y tablet */}
          <ul className="divide-y divide-(--border-subtle) lg:hidden">
            {paginatedCustomers.map((customer) => {
              const summary = summaryByCustomerId.get(customer.id);
              const purchases = Number(summary?.completed_purchases ?? 0);
              const spent = Number(summary?.total_spent_usd ?? 0);

              return (
                <li
                  key={customer.id}
                  className={`p-4 space-y-3 ${!customer.is_active ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) text-xs font-semibold text-(--fg-secondary)"
                      >
                        {getCustomerInitials(customer.name)}
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={`/clientes/${customer.id}`}
                          className="block truncate text-sm font-semibold text-(--fg-primary) hover:underline"
                        >
                          {customer.name}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-(--fg-muted) tabular-nums">
                          Alta: {formatCustomerDate(customer.created_at)}
                        </p>
                      </div>
                    </div>

                    <Badge variant={customer.is_active ? 'success' : 'neutral'}>
                      {customer.is_active ? 'Activo' : 'Inactivo'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-lg bg-(--bg-surface-subtle) px-3 py-2.5 text-xs text-(--fg-secondary)">
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <IdCard className="size-3.5 text-(--fg-muted)" />
                      {customer.document_id || 'Sin documento'}
                    </span>
                    {customer.phone && (
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Phone className="size-3.5 text-(--fg-muted)" />
                        {customer.phone}
                      </span>
                    )}
                    {customer.email && (
                      <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                        <Mail className="size-3.5 shrink-0 text-(--fg-muted)" />
                        <span className="truncate">{customer.email}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-(--fg-secondary) tabular-nums">
                      {purchases > 0 ? (
                        <>
                          <strong className="font-mono font-semibold text-(--fg-primary)">
                            {formatCustomerUsd(spent)}
                          </strong>{' '}
                          · {purchases} {purchases === 1 ? 'compra' : 'compras'}
                        </>
                      ) : (
                        <span className="text-(--fg-muted)">Sin compras registradas</span>
                      )}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/clientes/${customer.id}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-xs font-medium text-(--fg-primary)"
                      >
                        Perfil
                      </Link>
                      {canWriteCustomers && (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => openEditModal(customer)}
                          >
                            <Pencil className="size-3.5" />
                            Editar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleStatusClick(customer)}
                            className={
                              customer.is_active
                                ? 'text-(--danger-fg)'
                                : 'text-(--success-fg)'
                            }
                          >
                            {customer.is_active ? 'Desactivar' : 'Activar'}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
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

      {/* Modales */}
      {canWriteCustomers && (
        <>
          <CustomerFormModal
            open={formOpen}
            onOpenChange={setFormOpen}
            customer={editingCustomer}
            existingCustomers={customers}
          />

          <ConfirmDialog
            open={Boolean(toggleTarget)}
            onOpenChange={(next) => {
              if (!next && !togglingStatus) setToggleTarget(null);
            }}
            title="Desactivar cliente"
            description={
              toggleTarget
                ? `¿Deseas desactivar a "${toggleTarget.name}"? Dejará de aparecer en el selector rápido de Ventas, pero conservará su historial de compras.`
                : ''
            }
            confirmLabel="Desactivar cliente"
            destructive
            loading={togglingStatus}
            onConfirm={() => {
              if (toggleTarget) {
                void applyStatusToggle(toggleTarget);
              }
            }}
          />
        </>
      )}
    </div>
  );
}
