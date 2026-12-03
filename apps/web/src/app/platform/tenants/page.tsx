import { getPlatformBillingOptions, getPlatformPlans, getPlatformTenants } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { BackendError } from '@/lib/errors/backend-error';
import { CreateTenantForm, TenantActiveForm } from '../_components/PlatformForms';

export default async function PlatformTenantsPage() {
  const supabase = await createClient();
  const [{ data: tenants, error: tenantsError }, { data: options, error: optionsError }, { data: plans, error: plansError }] = await Promise.all([
    getPlatformTenants(supabase), getPlatformBillingOptions(supabase), getPlatformPlans(supabase),
  ]);
  if (tenantsError || optionsError || plansError) throw new BackendError('SUPABASE_ERROR', undefined, { cause: tenantsError ?? optionsError ?? plansError });
  const rows = tenants ?? [];

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-200 pb-6"><h1 className="text-3xl font-semibold tracking-tight text-slate-950">Negocios</h1><p className="mt-2 text-sm text-slate-600">Consulta las cuentas de la plataforma y crea un negocio con su primera suscripción.</p></header>
      <section className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div><div className="mb-3 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Directorio</h2><span className="text-sm tabular-nums text-slate-500">{rows.length} negocios</span></div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white"><table className="w-full min-w-[48rem] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium">Negocio</th><th className="px-4 py-3 font-medium">Estado</th><th className="px-4 py-3 font-medium">Suscripción actual</th><th className="px-4 py-3 font-medium">Creado</th><th className="px-4 py-3 font-medium">Acciones</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.length ? rows.map((tenant) => {
              const current = (tenant.tenant_subscriptions ?? []).find((subscription) => subscription.is_current);
              return <tr key={tenant.id}>
                <td className="px-4 py-3"><span className="block font-medium text-slate-900">{tenant.name}</span><span className="text-xs text-slate-500">{tenant.rif || 'Sin RIF'}</span></td>
                <td className="px-4 py-3"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${tenant.is_active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{tenant.is_active ? 'Activo' : 'Inactivo'}</span></td>
                <td className="px-4 py-3">{current ? <><span className="block font-medium text-slate-800">{current.plan_name_snapshot}</span><span className="text-xs text-slate-500">{current.status} · hasta {current.expires_at ? new Date(current.expires_at).toLocaleDateString('es-VE') : 'sin vencimiento'}</span></> : <span className="text-slate-500">Sin suscripción vigente</span>}</td>
                <td className="px-4 py-3 tabular-nums text-slate-500">{new Date(tenant.created_at).toLocaleDateString('es-VE')}</td>
                <td className="px-4 py-3"><TenantActiveForm tenantId={tenant.id} isActive={tenant.is_active} /></td>
              </tr>;
            }) : <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No hay negocios registrados.</td></tr>}</tbody>
          </table></div>
        </div>
        <aside className="h-fit rounded-lg border border-slate-200 bg-white p-5"><h2 className="text-base font-semibold">Crear negocio</h2><p className="mb-4 mt-1 text-sm text-slate-500">El alta también registra el propietario y la opción inicial mediante el flujo existente.</p>{options?.some((option) => option.is_active) ? <CreateTenantForm billingOptions={options ?? []} plans={plans ?? []} /> : <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Activa una opción de facturación antes de crear un negocio.</p>}</aside>
      </section>
    </div>
  );
}
