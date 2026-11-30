import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getLatestExchangeRates, getExchangeRatesHistory } from '@kora/db';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import RateForm from './_components/RateForm';

export default async function TasasPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  const supabase = await createClient();
  let activeTenantId: string | undefined;
  if (tenantId) {
    try {
      const user = await requireAuthenticatedUser(supabase);
      const context = await resolveTenantContext(supabase, user, tenantId);
      activeTenantId = context.tenant.id;
    } catch {
      activeTenantId = undefined;
    }
  }

  // Obtener tasas más recientes e historial
  const [{ data: latestRates }, { data: historyRates }] = await Promise.all([
    activeTenantId ? getLatestExchangeRates(supabase, activeTenantId) : Promise.resolve({ data: [] }),
    activeTenantId ? getExchangeRatesHistory(supabase, activeTenantId, 25) : Promise.resolve({ data: [] }),
  ]);

  // Consolidar lista de tasas únicas más recientes
  const distinctRatesMap = new Map<string, any>();
  if (latestRates && latestRates.length > 0) {
    latestRates.forEach((r: any) => {
      if (r.currency_code && !distinctRatesMap.has(r.currency_code)) {
        distinctRatesMap.set(r.currency_code, r);
      }
    });
  } else if (historyRates && historyRates.length > 0) {
    historyRates.forEach((r: any) => {
      if (r.currency_code && !distinctRatesMap.has(r.currency_code)) {
        distinctRatesMap.set(r.currency_code, r);
      }
    });
  }

  const currentRatesList = Array.from(distinctRatesMap.values());

  return (
    <div className="space-y-8">
      {/* Título y descripción del módulo */}
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Tasas de Cambio</h2>
        <p className="mt-1 text-sm text-slate-500">
          Valores de referencia para cotizaciones, emisión de notas de entrega y recepción de pagos multimoneda.
        </p>
      </div>

      {/* Bloque: Tasas Vigentes */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Tasas Activas
        </h3>

        {currentRatesList.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {currentRatesList.map((rate: any) => (
              <div
                key={rate.id || rate.currency_code}
                className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    {rate.currency_code}
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    Vigente
                  </span>
                </div>

                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold tracking-tight text-slate-900">
                    {Number(rate.rate_value).toLocaleString('es-VE', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 4,
                    })}
                  </span>
                  <span className="text-xs font-medium text-slate-500">Bs.</span>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                  <div className="truncate" title={rate.source_note || 'Sin nota'}>
                    <span className="text-slate-400">Fuente:</span> {rate.source_note || 'No especificada'}
                  </div>
                  <div>
                    <span className="text-slate-400">Actualizado:</span>{' '}
                    {rate.created_at
                      ? new Date(rate.created_at).toLocaleString('es-VE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })
                      : 'N/A'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Aún no se han registrado tasas de cambio en esta empresa. Utiliza el formulario a continuación para registrar la primera.
          </div>
        )}
      </section>

      {/* Bloque: Formulario de actualización */}
      <section>
        <RateForm />
      </section>

      {/* Bloque: Historial de cambios */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Historial de Actualizaciones
        </h3>

        <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
          {historyRates && historyRates.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Fecha y Hora</th>
                    <th className="py-3 px-4">Moneda</th>
                    <th className="py-3 px-4 text-right">Valor en Bs. (VES)</th>
                    <th className="py-3 px-4">Nota / Fuente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyRates.map((h: any) => (
                    <tr key={h.id} className="hover:bg-slate-50 transition">
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {new Date(h.created_at).toLocaleString('es-VE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {h.currency_code}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {Number(h.rate_value).toLocaleString('es-VE', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 4,
                        })}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {h.source_note || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">
              No hay registros históricos de tasas en el sistema.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
