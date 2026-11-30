import Link from 'next/link';
import { getPlatformAuditLogs, getPlatformPlans, getPlatformTenants } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { BackendError } from '@/lib/errors/backend-error';

function SummaryLine({ label, value, note }: { label: string; value: number; note: string }) {
  return <div className="min-w-0 border-b border-slate-200 py-4 sm:border-b-0 sm:border-r sm:px-6 first:sm:pl-0 last:sm:border-r-0"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-slate-950">{value.toLocaleString('es-VE')}</p><p className="mt-1 text-xs text-slate-500">{note}</p></div>;
}

export default async function PlatformDashboardPage() {
  const supabase = await createClient();
  const [plansResult, tenantsResult, auditResult] = await Promise.all([
    getPlatformPlans(supabase),
    getPlatformTenants(supabase),
    getPlatformAuditLogs(supabase, { limit: 8 }),
  ]);
  if (plansResult.error || tenantsResult.error || auditResult.error) {
    throw new BackendError('SUPABASE_ERROR', undefined, { cause: plansResult.error ?? tenantsResult.error ?? auditResult.error });
  }

  const plans = plansResult.data ?? [];
  const tenants = tenantsResult.data ?? [];
  const logs = auditResult.data ?? [];
  const currentSubscriptions = tenants.flatMap((tenant) => tenant.tenant_subscriptions ?? []).filter((subscription) => subscription.is_current);

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-3xl font-semibold tracking-tight text-slate-950">Resumen global</h1><p className="mt-2 max-w-2xl text-sm text-slate-600">Control de planes, negocios, suscripciones y actividad de la plataforma.</p></div>
        <Link href="/platform/tenants" className="inline-flex w-fit items-center rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700">Crear negocio</Link>
      </header>

      <section aria-label="Indicadores de plataforma" className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryLine label="Negocios" value={tenants.length} note={`${tenants.filter((tenant) => tenant.is_active).length} activos`} />
        <SummaryLine label="Planes disponibles" value={plans.filter((plan) => plan.is_active).length} note={`${plans.length} en total`} />
        <SummaryLine label="Suscripciones actuales" value={currentSubscriptions.length} note="Marcadas como actuales en el sistema" />
        <SummaryLine label="Eventos listados" value={logs.length} note="Últimos registros consultados" />
      </section>

      <section className="grid gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(18rem,0.8fr)]">
        <div>
          <div className="mb-3 flex items-end justify-between gap-4"><div><h2 className="text-lg font-semibold text-slate-900">Actividad global</h2><p className="mt-1 text-sm text-slate-500">Cambios recientes registrados por la plataforma.</p></div><Link className="text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950" href="/platform/audit">Ver auditoría</Link></div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[38rem] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium">Acción</th><th className="px-4 py-3 font-medium">Entidad</th><th className="px-4 py-3 font-medium">Fecha</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{logs.length ? logs.map((log) => <tr key={log.id}><td className="px-4 py-3 font-medium text-slate-800">{log.action}</td><td className="px-4 py-3 text-slate-600">{log.entity_type}</td><td className="px-4 py-3 tabular-nums text-slate-500">{new Date(log.created_at).toLocaleString('es-VE')}</td></tr>) : <tr><td className="px-4 py-8 text-center text-slate-500" colSpan={3}>Todavía no hay eventos de auditoría.</td></tr>}</tbody>
            </table>
          </div>
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Accesos directos</h2>
          <p className="mt-1 text-sm text-slate-500">Continúa una tarea administrativa.</p>
          <div className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
            {[
              ['/platform/plans', 'Planes y facturación', 'Configura las ofertas y sus precios.'],
              ['/platform/tenants', 'Negocios', 'Consulta negocios y registra nuevas cuentas.'],
              ['/platform/subscriptions', 'Suscripciones', 'Asigna, sustituye o cambia estados.'],
            ].map(([href, title, description]) => <Link key={href} href={href} className="group flex items-center justify-between gap-4 py-4"><span><span className="block text-sm font-medium text-slate-800 group-hover:text-slate-950">{title}</span><span className="mt-1 block text-xs text-slate-500">{description}</span></span><span aria-hidden="true" className="text-slate-400 transition-transform group-hover:translate-x-1">→</span></Link>)}
          </div>
        </div>
      </section>
    </div>
  );
}
