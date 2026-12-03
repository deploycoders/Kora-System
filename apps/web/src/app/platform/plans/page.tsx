import { getPlatformBillingOptions, getPlatformPlans } from '@kora/db';
import {
  formatBillingDurationLabel,
  formatBillingPeriodLabel,
  summarizePlanFeatures,
} from '@kora/domain';
import { createClient } from '@/lib/supabase/server';
import { BackendError } from '@/lib/errors/backend-error';
import {
  BillingOptionActiveForm,
  CreateBillingOptionForm,
  CreatePlanForm,
  EditBillingOptionForm,
  EditPlanForm,
  PlanActiveForm,
} from '../_components/PlatformForms';

export default async function PlatformPlansPage() {
  const supabase = await createClient();
  const [{ data: plans, error: plansError }, { data: options, error: optionsError }] =
    await Promise.all([getPlatformPlans(supabase), getPlatformBillingOptions(supabase)]);
  if (plansError || optionsError) {
    throw new BackendError('SUPABASE_ERROR', undefined, { cause: plansError ?? optionsError });
  }

  const planRows = plans ?? [];
  const optionRows = options ?? [];

  return (
    <div className="space-y-9">
      <header className="border-b border-slate-200 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          Planes y facturación
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Mantén las ofertas comerciales, sus funcionalidades y las opciones de pago disponibles para los negocios.
        </p>
      </header>

      <section className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div>
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Planes</h2>
            <p className="mt-1 text-sm text-slate-500">{planRows.length} planes configurados.</p>
          </div>

          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {planRows.length ? (
              planRows.map((plan) => {
                const planOptions = optionRows.filter((option) => option.plan_id === plan.id);
                const featureSummary = summarizePlanFeatures(plan.features);

                return (
                  <article key={plan.id} className="py-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900">{plan.name}</h3>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                            {plan.code}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600">
                          {plan.description || 'Sin descripción'}
                        </p>
                        <p className="mt-2 text-xs text-slate-500">
                          Hasta {plan.max_users} {plan.max_users === 1 ? 'usuario' : 'usuarios'} ·{' '}
                          {planOptions.length}{' '}
                          {planOptions.length === 1
                            ? 'opción de facturación'
                            : 'opciones de facturación'}
                        </p>
                      </div>
                      <PlanActiveForm plan={plan} />
                    </div>

                    <div className="mt-3">
                      <p className="mb-1.5 text-xs font-medium text-slate-500">
                        Funcionalidades incluidas ({featureSummary.enabled.length}/7)
                      </p>
                      {featureSummary.enabled.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {featureSummary.enabled.map((feature) => (
                            <span
                              key={feature.key}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
                            >
                              {feature.label}
                              {!feature.hasDedicatedScreen && (
                                <span className="text-[10px] font-normal text-emerald-700">
                                  (backend)
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                          Este plan no tiene funcionalidades habilitadas actualmente.
                        </p>
                      )}
                    </div>

                    <details className="group mt-4">
                      <summary className="w-fit cursor-pointer text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4">
                        Editar datos y funcionalidades del plan
                      </summary>
                      <div className="mt-4 rounded-lg bg-slate-50 p-4">
                        <EditPlanForm plan={plan} />
                      </div>
                    </details>

                    {planOptions.length > 0 && (
                      <div className="mt-5 overflow-x-auto">
                        <table className="w-full min-w-[34rem] text-left text-sm">
                          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                              <th className="py-2 pr-3 font-medium">Periodo</th>
                              <th className="py-2 pr-3 font-medium">Duración</th>
                              <th className="py-2 pr-3 font-medium">Precio</th>
                              <th className="py-2 font-medium">Gestión</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {planOptions.map((option) => (
                              <tr key={option.id}>
                                <td className="py-3 pr-3 font-medium">
                                  {formatBillingPeriodLabel(option.billing_period)}
                                </td>
                                <td className="py-3 pr-3 text-slate-600">
                                  {formatBillingDurationLabel(option.duration_months)}
                                </td>
                                <td className="py-3 pr-3 tabular-nums">
                                  {option.currency_code} {option.price_amount}
                                </td>
                                <td className="py-3">
                                  <div className="space-y-2">
                                    <EditBillingOptionForm option={option} />
                                    <BillingOptionActiveForm option={option} />
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </article>
                );
              })
            ) : (
              <p className="py-8 text-sm text-slate-500">No hay planes configurados.</p>
            )}
          </div>
        </div>

        <aside className="h-fit rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold">Crear plan</h2>
          <p className="mb-4 mt-1 text-sm text-slate-500">
            Define el nivel comercial, su cupo de usuarios y las funcionalidades habilitadas.
          </p>
          <CreatePlanForm />
        </aside>
      </section>

      <section className="max-w-3xl border-t border-slate-200 pt-7">
        <h2 className="text-lg font-semibold">Nueva opción de facturación</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">
          Vincula un periodo y precio en USD, USDT, EUR o VES a un plan activo.
        </p>
        {planRows.length ? (
          <CreateBillingOptionForm plans={planRows} existingOptions={optionRows} />
        ) : (
          <p className="text-sm text-slate-500">
            Crea un plan antes de registrar opciones de facturación.
          </p>
        )}
      </section>
    </div>
  );
}
