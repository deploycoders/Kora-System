'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  SearchBox,
  Select,
  Tooltip,
  type BadgeVariant,
} from '@/components/ui';
import {
  AUDIT_CATEGORIES,
  filterTranslatedEventsByQuery,
  groupEventsByDate,
  type AuditCategoryKey,
  type AuditPeriodPreset,
  type AuditSeverity,
  type TranslatedAuditEvent,
} from '../_lib/audit-translator';
import type { BitacoraPageData } from '../_lib/load-bitacora';
import AuditEventDetailDialog from './AuditEventDetailDialog';

const PERIOD_PRESETS: readonly { key: AuditPeriodPreset; label: string }[] = [
  { key: 'all', label: 'Todo' },
  { key: 'today', label: 'Hoy' },
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
  { key: 'month', label: 'Mes actual' },
  { key: 'custom', label: 'Personalizado' },
];

function CategoryIcon({
  category,
  className = 'size-4',
}: {
  category: AuditCategoryKey;
  className?: string;
}) {
  switch (category) {
    case 'sales':
      return <Receipt className={className} />;
    case 'cash':
      return <Wallet className={className} />;
    case 'inventory':
      return <Package className={className} />;
    case 'customers':
      return <Users className={className} />;
    case 'team':
      return <Shield className={className} />;
    case 'settings':
      return <Settings className={className} />;
    default:
      return <Activity className={className} />;
  }
}

function getIconContainerStyle(category: AuditCategoryKey, severity: AuditSeverity): string {
  if (severity === 'critical') {
    return 'border-(--danger-border) bg-(--danger-bg) text-(--danger-fg)';
  }
  if (severity === 'important') {
    return 'border-(--warning-border) bg-(--warning-bg) text-(--warning-fg)';
  }
  switch (category) {
    case 'sales':
      return 'border-(--success-border) bg-(--success-bg) text-(--success-fg)';
    case 'cash':
    case 'customers':
    case 'team':
      return 'border-(--info-border) bg-(--info-bg) text-(--info-fg)';
    case 'inventory':
      return 'border-(--warning-border) bg-(--warning-bg) text-(--warning-fg)';
    default:
      return 'border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-secondary)';
  }
}

function getSeverityBadgeVariant(severity: AuditSeverity): BadgeVariant {
  if (severity === 'critical') return 'danger';
  if (severity === 'important') return 'warning';
  return 'neutral';
}

interface BitacoraWorkspaceProps {
  data: BitacoraPageData;
}

export default function BitacoraWorkspace({ data }: BitacoraWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [searchQuery, setSearchQuery] = useState('');
  const [showCustomDates, setShowCustomDates] = useState(
    data.filters.preset === 'custom'
  );
  const [customFrom, setCustomFrom] = useState(data.filters.from);
  const [customTo, setCustomTo] = useState(data.filters.to);
  const [selectedEvent, setSelectedEvent] = useState<TranslatedAuditEvent | null>(null);

  const navigateWithFilters = (overrides: {
    preset?: AuditPeriodPreset;
    from?: string;
    to?: string;
    actorId?: string;
    category?: 'all' | AuditCategoryKey;
    page?: number;
  }) => {
    const nextPreset = overrides.preset ?? data.filters.preset;
    const nextFrom =
      overrides.from !== undefined ? overrides.from : data.filters.from;
    const nextTo = overrides.to !== undefined ? overrides.to : data.filters.to;
    const nextActorId =
      overrides.actorId !== undefined ? overrides.actorId : data.filters.actorId;
    const nextCategory =
      overrides.category !== undefined ? overrides.category : data.filters.category;
    const nextPage = overrides.page ?? 1;

    const params = new URLSearchParams();
    if (nextPreset && nextPreset !== 'all') {
      params.set('preset', nextPreset);
    }
    if (nextPreset === 'custom') {
      if (nextFrom) params.set('from', nextFrom);
      if (nextTo) params.set('to', nextTo);
    }
    if (nextActorId) params.set('actorId', nextActorId);
    if (nextCategory && nextCategory !== 'all') params.set('category', nextCategory);
    if (nextPage > 1) params.set('page', String(nextPage));

    const queryString = params.toString();
    startTransition(() => {
      router.push(queryString ? `/bitacora?${queryString}` : '/bitacora');
    });
  };

  const handlePresetClick = (preset: AuditPeriodPreset) => {
    if (preset === 'custom') {
      setShowCustomDates(true);
      return;
    }
    setShowCustomDates(false);
    navigateWithFilters({ preset, from: '', to: '', page: 1 });
  };

  const handleApplyCustomRange = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!customFrom && !customTo) {
      setShowCustomDates(false);
      navigateWithFilters({ preset: 'all', from: '', to: '', page: 1 });
      return;
    }
    navigateWithFilters({
      preset: 'custom',
      from: customFrom,
      to: customTo,
      page: 1,
    });
  };

  const handleClearAllFilters = () => {
    setSearchQuery('');
    setCustomFrom('');
    setCustomTo('');
    setShowCustomDates(false);
    startTransition(() => {
      router.push('/bitacora');
    });
  };

  const visibleEvents = useMemo(
    () => filterTranslatedEventsByQuery(data.events, searchQuery),
    [data.events, searchQuery]
  );

  const groupedEvents = useMemo(
    () => groupEventsByDate(visibleEvents),
    [visibleEvents]
  );

  const hasServerFilters =
    data.filters.preset !== 'all' ||
    Boolean(data.filters.actorId) ||
    data.filters.category !== 'all';

  const hasAnyFilters = hasServerFilters || Boolean(searchQuery.trim());

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary)">
              Bitácora
            </h1>
            <Badge variant="neutral">
              <Calendar className="size-3" />
              {data.filters.periodLabel}
            </Badge>
          </div>
          <p className="text-xs text-(--fg-secondary)">
            Consulta las actividades y los cambios realizados en tu negocio.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Tooltip content="Actualizar historial" side="bottom">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isPending}
              onClick={() => startTransition(() => router.refresh())}
            >
              <RefreshCw className={`size-3.5 ${isPending ? 'animate-spin' : ''}`} />
              Actualizar
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Indicadores resumidos */}
      <section
        aria-label="Resumen de actividad"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Card variant="hero" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium opacity-80">
              Actividades registradas
            </span>
            <Activity className="size-4 opacity-75" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {data.metrics.totalMatchingCount}
          </p>
          <p className="mt-1 truncate text-[11px] opacity-75">
            {data.filters.periodLabel}
          </p>
        </Card>

        <button
          type="button"
          onClick={() =>
            handlePresetClick(data.filters.preset === 'today' ? 'all' : 'today')
          }
          className={`group rounded-xl border p-4 text-left transition-colors ${
            data.filters.preset === 'today'
              ? 'border-(--border-strong) bg-(--bg-surface-subtle)'
              : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong)'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Actividades de hoy
            </span>
            <Clock className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {data.metrics.todayCount}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) group-hover:text-(--fg-secondary)">
            {data.filters.preset === 'today'
              ? 'Mostrando solo hoy · Ver todo'
              : 'Filtrar actividad de hoy'}
          </p>
        </button>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Miembros con actividad
            </span>
            <Users className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {data.metrics.uniqueActorsInPage}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) tabular-nums">
            {data.metrics.totalTeamMembers > 0
              ? `En esta vista · ${data.metrics.totalTeamMembers} en el equipo`
              : 'En los registros mostrados'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Área más activa
            </span>
            <Layers className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 truncate text-lg font-semibold text-(--fg-primary)">
            {data.metrics.topCategoryLabel ?? 'Sin actividad'}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) tabular-nums">
            {data.metrics.topCategoryCount > 0
              ? `${data.metrics.topCategoryCount} en esta vista${
                  data.metrics.sensitiveEventsInPage > 0
                    ? ` · ${data.metrics.sensitiveEventsInPage} relevantes`
                    : ''
                }`
              : 'Sin registros en esta vista'}
          </p>
        </Card>
      </section>

      {/* Barra de período y filtros */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="group"
            aria-label="Filtrar por período"
            className="inline-flex flex-wrap items-center gap-1 rounded-[10px] border border-(--border-subtle) bg-(--bg-surface-subtle)/70 p-0.5"
          >
            {PERIOD_PRESETS.map((option) => {
              const active =
                option.key === 'custom'
                  ? showCustomDates || data.filters.preset === 'custom'
                  : !showCustomDates && data.filters.preset === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handlePresetClick(option.key)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                      : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {hasAnyFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearAllFilters}
            >
              Limpiar filtros
            </Button>
          )}
        </div>

        {showCustomDates && (
          <form
            onSubmit={handleApplyCustomRange}
            className="flex flex-col gap-2 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1 space-y-1">
              <label
                htmlFor="bitacora-from"
                className="block text-[11px] font-medium text-(--fg-secondary)"
              >
                Desde
              </label>
              <Input
                id="bitacora-from"
                type="date"
                value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)}
                className="font-mono"
              />
            </div>
            <div className="flex-1 space-y-1">
              <label
                htmlFor="bitacora-to"
                className="block text-[11px] font-medium text-(--fg-secondary)"
              >
                Hasta
              </label>
              <Input
                id="bitacora-to"
                type="date"
                value={customTo}
                onChange={(event) => setCustomTo(event.target.value)}
                className="font-mono"
              />
            </div>
            <Button type="submit" variant="primary" disabled={isPending}>
              Aplicar período
            </Button>
          </form>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-5">
            <SearchBox
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Buscar por usuario, producto o descripción..."
              ariaLabel="Buscar en la bitácora"
            />
          </div>

          <div className="lg:col-span-4">
            <Select
              aria-label="Filtrar por categoría de actividad"
              value={data.filters.category}
              onChange={(event) =>
                navigateWithFilters({
                  category: event.target.value as 'all' | AuditCategoryKey,
                  page: 1,
                })
              }
            >
              <option value="all">Todas las categorías</option>
              {AUDIT_CATEGORIES.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="lg:col-span-3">
            <Select
              aria-label="Filtrar por miembro"
              value={data.filters.actorId}
              onChange={(event) =>
                navigateWithFilters({
                  actorId: event.target.value,
                  page: 1,
                })
              }
            >
              <option value="">Todos los miembros</option>
              {data.members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {searchQuery.trim() && (
          <p className="text-[11px] text-(--fg-muted)">
            Filtrando {visibleEvents.length} de {data.events.length} actividades en esta
            página que coinciden con «{searchQuery.trim()}».
          </p>
        )}
      </Card>

      {/* Línea de tiempo agrupada por fecha */}
      <div className={isPending ? 'opacity-65 transition-opacity' : ''}>
        {groupedEvents.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Activity className="size-4" />}
              title={
                hasAnyFilters
                  ? 'No encontramos actividades con estos filtros'
                  : 'Aún no hay actividades registradas'
              }
              description={
                hasAnyFilters
                  ? 'Intenta ampliar el período seleccionado, cambiar la categoría o limpiar la búsqueda.'
                  : 'Las ventas, movimientos de caja, cambios de inventario y gestión del equipo aparecerán aquí automáticamente.'
              }
              action={
                hasAnyFilters ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleClearAllFilters}
                  >
                    Restablecer filtros
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <div className="space-y-5">
            {groupedEvents.map((group) => (
              <section key={group.key} aria-label={group.label} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="text-xs font-semibold tracking-wide text-(--fg-secondary)">
                    {group.label}
                  </h2>
                  <span className="font-mono text-[11px] text-(--fg-muted) tabular-nums">
                    {group.events.length}{' '}
                    {group.events.length === 1 ? 'actividad' : 'actividades'}
                  </span>
                </div>

                <Card className="divide-y divide-(--border-subtle) overflow-hidden">
                  {group.events.map((event) => {
                    const isCritical = event.severity === 'critical';
                    const isImportant = event.severity === 'important';

                    return (
                      <button
                        key={event.id}
                        type="button"
                        onClick={() => setSelectedEvent(event)}
                        className={`group flex w-full items-start gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-(--bg-surface-subtle)/60 focus-visible:bg-(--bg-surface-subtle)/80 focus-visible:outline-none ${
                          isCritical ? 'bg-(--danger-bg)/35' : ''
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border ${getIconContainerStyle(
                            event.category,
                            event.severity
                          )}`}
                        >
                          {isCritical ? (
                            <AlertTriangle className="size-4" />
                          ) : (
                            <CategoryIcon category={event.category} className="size-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                            <p className="text-sm font-medium leading-snug text-(--fg-primary)">
                              {event.headline}
                            </p>
                            <span className="shrink-0 font-mono text-[11px] text-(--fg-muted) tabular-nums">
                              {event.timeLabel}
                            </span>
                          </div>

                          {event.summary && (
                            <p className="line-clamp-2 text-xs leading-relaxed text-(--fg-secondary)">
                              {event.summary}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <Badge variant="neutral">{event.categoryLabel}</Badge>

                            {(isCritical || isImportant) && event.severityLabel && (
                              <Badge
                                variant={getSeverityBadgeVariant(event.severity)}
                                dot
                              >
                                {event.severityLabel}
                              </Badge>
                            )}

                            {event.changes.length > 0 && (
                              <span className="text-[11px] text-(--fg-muted)">
                                {event.changes.length}{' '}
                                {event.changes.length === 1
                                  ? 'campo modificado'
                                  : 'campos modificados'}
                              </span>
                            )}
                          </div>
                        </div>

                        <ChevronRight
                          aria-hidden="true"
                          className="mt-2.5 size-4 shrink-0 text-(--fg-muted) opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                        />
                      </button>
                    );
                  })}
                </Card>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Paginación real en servidor */}
      {data.pagination.total > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 border-t border-(--border-subtle) pt-4 text-xs text-(--fg-secondary) sm:flex-row">
          <span className="tabular-nums">
            Página <strong className="text-(--fg-primary)">{data.pagination.page}</strong>{' '}
            de <strong className="text-(--fg-primary)">{data.pagination.totalPages}</strong>{' '}
            · {data.pagination.total}{' '}
            {data.pagination.total === 1 ? 'actividad' : 'actividades'} en total
          </span>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!data.pagination.hasPrevPage || isPending}
              onClick={() =>
                navigateWithFilters({ page: data.pagination.page - 1 })
              }
            >
              <ChevronLeft className="size-3.5" />
              Anterior
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!data.pagination.hasNextPage || isPending}
              onClick={() =>
                navigateWithFilters({ page: data.pagination.page + 1 })
              }
            >
              Siguiente
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Diálogo de detalle */}
      <AuditEventDetailDialog
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
}
