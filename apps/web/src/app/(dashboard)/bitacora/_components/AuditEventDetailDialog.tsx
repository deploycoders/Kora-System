'use client';

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  FileText,
  Package,
  Receipt,
  Settings,
  Shield,
  Tag,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge, Button, Dialog, type BadgeVariant } from '@/components/ui';
import type {
  AuditCategoryKey,
  AuditSeverity,
  TranslatedAuditEvent,
} from '../_lib/audit-translator';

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

function getSeverityBadgeVariant(severity: AuditSeverity): BadgeVariant {
  if (severity === 'critical') return 'danger';
  if (severity === 'important') return 'warning';
  return 'neutral';
}

interface AuditEventDetailDialogProps {
  event: TranslatedAuditEvent | null;
  onClose: () => void;
}

export default function AuditEventDetailDialog({
  event,
  onClose,
}: AuditEventDetailDialogProps) {
  if (!event) return null;

  return (
    <Dialog
      open={Boolean(event)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClassName="max-w-lg"
      title={event.headline}
      description={`${event.actionLabel} · ${event.fullDateTimeLabel}`}
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div className="space-y-4">
        {/* Badges de categoría, importancia y entidad relacionada */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">
            <CategoryIcon category={event.category} className="size-3" />
            {event.categoryLabel}
          </Badge>

          {event.severityLabel && (
            <Badge variant={getSeverityBadgeVariant(event.severity)} dot>
              {event.severityLabel}
            </Badge>
          )}
        </div>

        {event.entityName && event.entityTypeLabel && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-4 py-3 text-xs">
            <span className="flex items-center gap-2 text-(--fg-secondary)">
              <Tag className="size-3.5 text-(--fg-muted)" />
              {event.entityTypeLabel}
            </span>
            <span className="font-semibold text-(--fg-primary)">{event.entityName}</span>
          </div>
        )}

        {/* Cambios realizados (antes -> después) */}
        {event.changes.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-(--fg-primary)">
              Cambios realizados
            </h3>
            <div className="divide-y divide-(--border-subtle) overflow-hidden rounded-xl border border-(--border-subtle) bg-(--bg-surface)">
              {event.changes.map((change) => (
                <div
                  key={`${change.label}-${change.before}-${change.after}`}
                  className="flex flex-col gap-1.5 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="font-medium text-(--fg-secondary)">
                    {change.label}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <span className="rounded-md bg-(--bg-surface-subtle) px-2 py-0.5 text-(--fg-muted) line-through decoration-(--fg-muted)/50">
                      {change.before}
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-(--fg-muted)"
                    />
                    <span className="rounded-md border border-(--border-subtle) bg-(--bg-surface-subtle) px-2 py-0.5 font-semibold text-(--fg-primary)">
                      {change.after}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Detalles clave de la actividad */}
        {event.facts.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-(--fg-primary)">
              Detalles de la actividad
            </h3>
            <dl className="divide-y divide-(--border-subtle) overflow-hidden rounded-xl border border-(--border-subtle) bg-(--bg-surface)">
              {event.facts.map((fact) => (
                <div
                  key={`${fact.label}-${fact.value}`}
                  className="flex flex-col gap-0.5 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <dt className="text-(--fg-secondary)">{fact.label}</dt>
                  <dd className="font-medium text-(--fg-primary) tabular-nums sm:text-right">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {/* Cuando no hay cambios ni datos adicionales específicos */}
        {event.changes.length === 0 && event.facts.length === 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-3.5 py-3 text-xs text-(--fg-secondary)">
            <FileText className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
            <span>
              Esta actividad quedó registrada correctamente sin detalles adicionales de
              cambios de campos.
            </span>
          </div>
        )}

        {/* Aviso contextual para acciones críticas */}
        {event.severity === 'critical' && (
          <div className="flex items-start gap-2.5 rounded-xl border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs text-(--danger-fg)">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              Esta actividad corresponde a una acción sensible registrada en el historial
              inmutable del negocio.
            </span>
          </div>
        )}

        {/* Información adicional */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-(--fg-primary)">
            Información adicional
          </h3>
          <dl className="grid grid-cols-1 gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 text-xs sm:grid-cols-2">
            <div className="space-y-0.5">
              <dt className="flex items-center gap-1.5 text-[11px] text-(--fg-muted)">
                <Calendar className="size-3" />
                Fecha y hora
              </dt>
              <dd className="font-medium text-(--fg-primary) tabular-nums">
                {event.fullDateTimeLabel}
              </dd>
            </div>

            <div className="space-y-0.5">
              <dt className="flex items-center gap-1.5 text-[11px] text-(--fg-muted)">
                <User className="size-3" />
                Realizado por
              </dt>
              <dd className="font-medium text-(--fg-primary)">{event.actorName}</dd>
            </div>

            <div className="space-y-0.5">
              <dt className="text-[11px] text-(--fg-muted)">Tipo de actividad</dt>
              <dd className="font-medium text-(--fg-primary)">{event.actionLabel}</dd>
            </div>

            <div className="space-y-0.5">
              <dt className="text-[11px] text-(--fg-muted)">Área del negocio</dt>
              <dd className="font-medium text-(--fg-primary)">{event.categoryLabel}</dd>
            </div>
          </dl>
        </section>
      </div>
    </Dialog>
  );
}
