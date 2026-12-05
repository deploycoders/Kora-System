import { CalendarClock } from 'lucide-react';
import { getPlatformBillingOptions, getPlatformPlans, getPlatformTenants } from '@kora/db';
import {
  formatBillingDurationLabel,
  formatBillingPeriodLabel,
  formatSubscriptionStatusLabel,
  resolveTenantSubscriptionOverview,
} from '@kora/domain';
import { createClient } from '@/lib/supabase/server';
import { BackendError } from '@/lib/errors/backend-error';
import { Badge, Card, type BadgeVariant } from '@/components/ui';
import { SubscriptionAssignForm, SubscriptionStatusForm } from '../_components/PlatformForms';
import SubscriptionReplaceForm from '../_components/SubscriptionReplaceForm';

function getStatusBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'active':
      return 'success';
    case 'pending':
      return 'info';
    case 'suspended':
      return 'warning';
    case 'cancelled':
    case 'expired':
      return 'danger';
    default:
      return 'neutral';
  }
}

function formatSubscriptionDate(value: string | null | undefined): string {
  if (!value) return 'sin vencimiento';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export default async function PlatformSubscriptionsPage() {
  const supabase = await createClient();
  const [
    { data: tenants, error: tenantsError },
    { data: options, error: optionsError },
    { data: plans, error: plansError },
  ] = await Promise.all([
    getPlatformTenants(supabase),
    getPlatformBillingOptions(supabase),
    getPlatformPlans(supabase),
  ]);

  if (tenantsError || optionsError || plansError) {
    throw new BackendError('SUPABASE_ERROR', undefined, {
      cause: tenantsError ?? optionsError ?? plansError,
    });
  }

  const tenantRows = tenants ?? [];
  const optionRows = options ?? [];
  const planRows = plans ?? [];

  return (
    <div className="space-y-6">
      <header className="border-b border-(--border-subtle) pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-(--fg-primary) sm:text-3xl">
          Suscripciones
        </h1>
        <p className="mt-1.5 text-sm text-(--fg-secondary)">
          Asigna opciones, programa o aplica cambios inmediatos de plan y gestiona el estado de la suscripción de cada negocio.
        </p>
      </header>

      <div className="space-y-5">
        {tenantRows.length > 0 ? (
          tenantRows.map((tenant) => {
            const subscriptions = tenant.tenant_subscriptions ?? [];
            const { current, effective, pendingChange, history } =
              resolveTenantSubscriptionOverview(subscriptions);
            const displaySubscription = effective ?? current;

            return (
              <Card key={tenant.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-4">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-(--fg-primary)">
                      {tenant.name}
                    </h2>
                    <p className="mt-1 text-xs text-(--fg-secondary)">
                      {tenant.rif || 'Sin RIF'} ·{' '}
                      {tenant.is_active ? 'Negocio activo' : 'Negocio inactivo'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {displaySubscription && (
                      <Badge variant={getStatusBadgeVariant(displaySubscription.status)}>
                        Suscripción {formatSubscriptionStatusLabel(displaySubscription.status)}
                      </Badge>
                    )}
                    {pendingChange && (
                      <Badge variant="info">
                        <CalendarClock className="size-3" />
                        Cambio programado
                      </Badge>
                    )}
                  </div>
                </div>

                {current ? (
                  <div className="grid gap-6 pt-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(18rem,0.9fr)]">
                    <div className="space-y-4">
                      {displaySubscription && (
                        <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-3.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-(--fg-primary)">
                              {displaySubscription.plan_name_snapshot}{' '}
                              <span className="font-normal text-(--fg-muted)">
                                ({displaySubscription.plan_code_snapshot})
                              </span>
                            </p>
                            <span className="font-mono text-xs font-medium text-(--fg-secondary)">
                              {displaySubscription.currency_code_snapshot}{' '}
                              {displaySubscription.price_amount_snapshot}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-(--fg-secondary)">
                            {formatBillingPeriodLabel(displaySubscription.billing_period_snapshot)} ·{' '}
                            {formatBillingDurationLabel(
                              displaySubscription.billing_duration_months_snapshot
                            )}
                          </p>
                          <p className="mt-1 text-xs text-(--fg-muted) tabular-nums">
                            Vigente desde {formatSubscriptionDate(displaySubscription.starts_at)} ·{' '}
                            {displaySubscription.expires_at
                              ? `hasta ${formatSubscriptionDate(displaySubscription.expires_at)}`
                              : 'sin vencimiento'}
                          </p>
                        </div>
                      )}

                      {pendingChange && (
                        <div className="rounded-xl border border-(--info-border) bg-(--info-bg) p-3.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-(--info-fg)">
                              <CalendarClock className="size-3.5" />
                              Cambio programado pendiente
                            </span>
                            <span className="font-mono text-[11px] font-medium text-(--fg-primary) tabular-nums">
                              Inicia el {formatSubscriptionDate(pendingChange.starts_at)}
                            </span>
                          </div>
                          <p className="mt-1 text-(--fg-primary)">
                            <span className="font-semibold">
                              {pendingChange.plan_name_snapshot}
                            </span>{' '}
                            · {formatBillingPeriodLabel(pendingChange.billing_period_snapshot)} ·{' '}
                            {pendingChange.currency_code_snapshot}{' '}
                            {pendingChange.price_amount_snapshot} (
                            {formatBillingDurationLabel(
                              pendingChange.billing_duration_months_snapshot
                            )}
                            )
                          </p>
                          <p className="mt-1 text-[11px] text-(--fg-secondary) tabular-nums">
                            Vencimiento estimado:{' '}
                            {formatSubscriptionDate(pendingChange.expires_at)}. Si programas otro cambio, sustituirá esta programación sin acumular períodos.
                          </p>
                        </div>
                      )}

                      <div>
                        <p className="mb-2.5 text-xs font-semibold text-(--fg-primary)">
                          Cambiar plan de suscripción
                        </p>
                        <SubscriptionReplaceForm
                          tenantId={tenant.id}
                          tenantName={tenant.name}
                          effectiveSubscription={effective}
                          pendingSubscription={pendingChange}
                          currentStatus={current.status}
                          billingOptions={optionRows}
                          plans={planRows}
                        />
                      </div>
                    </div>

                    <div className="border-t border-(--border-subtle) pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                      <p className="mb-2 text-xs font-semibold text-(--fg-primary)">
                        Estado de la suscripción
                      </p>
                      <p className="mb-3 text-xs text-(--fg-secondary)">
                        Estado actual:{' '}
                        <span className="font-semibold text-(--fg-primary)">
                          {formatSubscriptionStatusLabel(current.status)}
                        </span>
                      </p>
                      <SubscriptionStatusForm tenantId={tenant.id} />
                    </div>
                  </div>
                ) : (
                  <div className="pt-4">
                    <p className="mb-2 text-xs font-semibold text-(--fg-primary)">
                      Asignar suscripción inicial
                    </p>
                    <SubscriptionAssignForm
                      tenantId={tenant.id}
                      billingOptions={optionRows}
                      plans={planRows}
                    />
                  </div>
                )}

                {history.length > 0 && (
                  <details className="mt-4 border-t border-(--border-subtle) pt-3">
                    <summary className="w-fit cursor-pointer text-xs font-medium text-(--fg-secondary) hover:text-(--fg-primary)">
                      Ver historial ({history.length})
                    </summary>
                    <ul className="mt-3 divide-y divide-(--border-subtle)">
                      {history.map((subscription) => (
                        <li
                          key={subscription.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-(--fg-primary)">
                              {subscription.plan_name_snapshot}
                            </span>
                            <Badge variant={getStatusBadgeVariant(subscription.status)}>
                              {formatSubscriptionStatusLabel(subscription.status)}
                            </Badge>
                          </div>
                          <span className="font-mono text-[11px] text-(--fg-muted) tabular-nums">
                            {formatSubscriptionDate(subscription.starts_at)} –{' '}
                            {formatSubscriptionDate(subscription.expires_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            );
          })
        ) : (
          <Card className="p-8 text-center text-sm text-(--fg-secondary)">
            Crea un negocio antes de gestionar suscripciones.
          </Card>
        )}
      </div>
    </div>
  );
}
