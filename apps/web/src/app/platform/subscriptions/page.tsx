import { getPlatformBillingOptions, getPlatformPlans, getPlatformTenants } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { BackendError } from '@/lib/errors/backend-error';
import { SubscriptionAssignForm, SubscriptionStatusForm } from '../_components/PlatformForms';

export default async function PlatformSubscriptionsPage() {
  const supabase = await createClient();
  const [{ data: tenants, error: tenantsError }, { data: options, error: optionsError }, { data: plans, error: plansError }] = await Promise.all([
    getPlatformTenants(supabase), getPlatformBillingOptions(supabase), getPlatformPlans(supabase),
  ]);
  if (tenantsError || optionsError || plansError) throw new BackendError('SUPABASE_ERROR', undefined, { cause: tenantsError ?? optionsError ?? plansError });
  const tenantRows = tenants ?? [];
  const optionRows = options ?? [];

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-200 pb-6"><h1 className="text-3xl font-semibold tracking-tight text-slate-950">Suscripciones</h1><p className="mt-2 text-sm text-slate-600">Asigna opciones, sustituye planes y gestiona el estado de la suscripción de cada negocio.</p></header>
      <div className="space-y-5">{tenantRows.length ? tenantRows.map((tenant) => {
        const subscriptions = tenant.tenant_subscriptions ?? [];
        const current = subscriptions.find((subscription) => subscription.is_current);
        return <article key={tenant.id} className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4"><div><h2 className="font-semibold text-slate-900">{tenant.name}</h2><p className="mt-1 text-xs text-slate-500">{tenant.rif || 'Sin RIF'} · {tenant.is_active ? 'Negocio activo' : 'Negocio inactivo'}</p></div>{current && <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${current.status === 'active' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>Suscripción {current.status}</span>}</div>
          {current ? <div className="grid gap-6 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,1fr)]">
            <div><p className="text-sm font-medium text-slate-800">{current.plan_name_snapshot} <span className="font-normal text-slate-500">({current.plan_code_snapshot})</span></p><p className="mt-1 text-xs text-slate-500">{current.billing_period_snapshot} · {current.currency_code_snapshot} {current.price_amount_snapshot} · {current.billing_duration_months_snapshot} meses</p><p className="mt-1 text-xs text-slate-500">Desde {new Date(current.starts_at).toLocaleDateString('es-VE')} · {current.expires_at ? `hasta ${new Date(current.expires_at).toLocaleDateString('es-VE')}` : 'sin vencimiento'}</p>
              <div className="mt-4"><p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Sustituir plan</p><SubscriptionAssignForm tenantId={tenant.id} billingOptions={optionRows} plans={plans ?? []} replace /></div>
            </div>
            <div><p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Estado de la suscripción</p><p className="mb-3 text-sm text-slate-700">Estado actual: <span className="font-medium">{current.status}</span></p><SubscriptionStatusForm tenantId={tenant.id} /></div>
          </div> : <div className="pt-4"><p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Asignar suscripción</p><SubscriptionAssignForm tenantId={tenant.id} billingOptions={optionRows} plans={plans ?? []} /></div>}
          {subscriptions.length > 1 && <details className="mt-4 border-t border-slate-100 pt-3"><summary className="w-fit cursor-pointer text-sm font-medium text-slate-700">Ver historial ({subscriptions.length})</summary><ul className="mt-3 divide-y divide-slate-100">{subscriptions.filter((subscription) => !subscription.is_current).map((subscription) => <li key={subscription.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{subscription.plan_name_snapshot} · {subscription.status}</span><span className="text-xs text-slate-500">{new Date(subscription.starts_at).toLocaleDateString('es-VE')} – {subscription.expires_at ? new Date(subscription.expires_at).toLocaleDateString('es-VE') : 'sin vencimiento'}</span></li>)}</ul></details>}
        </article>;
      }) : <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Crea un negocio antes de gestionar suscripciones.</p>}</div>
    </div>
  );
}
