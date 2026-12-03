import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getExchangeRatesHistory } from '@kora/db';
import { formatExchangeRateLabel } from '@kora/domain';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { loadTenantEffectiveRates } from '@/lib/rates/tenant-rates-resolver';
import RateForm from './_components/RateForm';

function formatRateValue(value: number) {
  return Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return 'Sin registro';
  return new Date(value).toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Caracas',
  });
}

export default async function TasasPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  const supabase = await createClient();
  let activeTenantId: string | undefined;
  let canWriteRates = false;
  let writeDisabledReason: string | undefined;

  if (tenantId) {
    try {
      const user = await requireAuthenticatedUser(supabase);
      const context = await resolveTenantNavigationContext(supabase, user, tenantId);
      activeTenantId = context.tenant.id;
      const hasRole =
        context.role === 'owner' || context.role === 'admin' || context.role === 'cajero';
      canWriteRates = hasRole && context.subscriptionActive;
      if (!hasRole) {
        writeDisabledReason =
          'Tu rol actual solo permite consultar tasas. Solo owner, admin o cajero pueden registrar tasas manuales.';
      } else if (!context.subscriptionActive) {
        writeDisabledReason =
          'El registro manual de tasas no está disponible mientras la suscripción del negocio no esté activa.';
      }
    } catch {
      activeTenantId = undefined;
    }
  }

  const [ratesBundle, historyRes] = await Promise.all([
    activeTenantId
      ? loadTenantEffectiveRates(supabase, activeTenantId)
      : Promise.resolve(null),
    activeTenantId
      ? getExchangeRatesHistory(supabase, activeTenantId, 25)
      : Promise.resolve({ data: [] }),
  ]);

  const effectiveRates = ratesBundle?.effectiveRates ?? [];
  const officialRates = ratesBundle?.officialRates ?? [];
  const syncState = ratesBundle?.syncState ?? null;
  const freshness = ratesBundle?.freshness ?? {
    status: 'unavailable' as const,
    reason: 'Aún no hay una tasa oficial sincronizada en la plataforma.',
  };
  const historyRates = historyRes.data ?? [];

  const freshnessBadge =
    freshness.status === 'fresh'
      ? {
          label: 'Vigente',
          classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        }
      : freshness.status === 'stale'
        ? {
            label: 'Posiblemente desactualizada',
            classes: 'border-amber-200 bg-amber-50 text-amber-900',
          }
        : {
            label: 'Sin sincronización oficial',
            classes: 'border-slate-300 bg-slate-100 text-slate-700',
          };

  const officialUsd = officialRates.find((r) => r.currency_code === 'bcv_usd') ?? null;
  const officialEur = officialRates.find((r) => r.currency_code === 'euro') ?? null;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Tasas de Cambio</h2>
        <p className="mt-1 text-sm text-slate-500">
          Referencia oficial BCV centralizada en la plataforma y tasas operativas del negocio para ventas, pagos multimoneda y cierre de caja.
        </p>
      </div>

      {/* Bloque 1: Referencia Oficial BCV Centralizada (Informativa) */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Referencia oficial BCV (centralizada por plataforma)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Fuente externa configurada:{' '}
              <span className="font-medium text-slate-700">
                {syncState?.source_label ?? 'bcv.today (espejo externo no oficial del BCV)'}
              </span>
              . Se sincroniza a nivel global sin consultas por usuario ni por negocio.
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded border px-2.5 py-1 text-xs font-semibold ${freshnessBadge.classes}`}
          >
            {freshnessBadge.label}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded border border-slate-100 bg-slate-50 p-3">
            <div className="text-slate-500">BCV Dólar (USD)</div>
            <div className="mt-1 font-mono text-lg font-bold text-slate-900">
              {officialUsd ? `${formatRateValue(Number(officialUsd.rate_value))} Bs.` : 'No disponible'}
            </div>
            {officialUsd?.is_correction && (
              <div className="mt-0.5 text-[11px] text-amber-700">
                Corrección rev. {officialUsd.revision}
              </div>
            )}
          </div>

          <div className="rounded border border-slate-100 bg-slate-50 p-3">
            <div className="text-slate-500">BCV Euro (EUR)</div>
            <div className="mt-1 font-mono text-lg font-bold text-slate-900">
              {officialEur ? `${formatRateValue(Number(officialEur.rate_value))} Bs.` : 'No disponible'}
            </div>
            {officialEur?.is_correction && (
              <div className="mt-0.5 text-[11px] text-amber-700">
                Corrección rev. {officialEur.revision}
              </div>
            )}
          </div>

          <div className="rounded border border-slate-100 bg-slate-50 p-3">
            <div className="text-slate-500">Fecha de vigencia (Fecha Valor)</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
              {officialUsd?.effective_date ??
                officialEur?.effective_date ??
                syncState?.last_effective_date ??
                'Sin fecha'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">{freshness.reason}</div>
          </div>

          <div className="rounded border border-slate-100 bg-slate-50 p-3">
            <div className="text-slate-500">Última sincronización exitosa</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900">
              {formatDateTime(syncState?.last_success_at ?? officialUsd?.captured_at)}
            </div>
            {syncState?.last_status === 'error' && (
              <div className="mt-0.5 text-[11px] text-amber-800">
                Último intento con fallo externo; se conserva la última tasa válida.
              </div>
            )}
          </div>
        </div>

        {freshness.status !== 'fresh' && (
          <div className="rounded border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            {ratesBundle?.officialSchemaPending
              ? 'La sincronización global oficial requiere aplicar la migración local 00017 y activar el scheduler externo. Mientras tanto, el negocio opera con sus tasas manuales registradas.'
              : freshness.status === 'stale'
                ? 'Aviso: la referencia oficial BCV puede estar desactualizada. Verifica la última sincronización o registra un ajuste manual excepcional si necesitas operar de inmediato.'
                : 'Aún no existe una sincronización global de tasas oficiales en este entorno. Puedes registrar tasas manualmente debajo mientras se activa la sincronización programada.'}
          </div>
        )}
      </section>

      {/* Bloque 2: Tasas Operativas Vigentes del Negocio */}
      <section className="space-y-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Tasas operativas activas del negocio
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Estas son las tasas sugeridas al emitir notas de entrega y abrir o cerrar caja. Cada venta guarda su propio snapshot histórico inmutable.
          </p>
        </div>

        {effectiveRates.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {effectiveRates.map((rate) => {
              const badge =
                rate.origin === 'official_global'
                  ? { label: 'Oficial BCV', classes: 'border-emerald-200 bg-emerald-50 text-emerald-700' }
                  : rate.origin === 'tenant_manual_override'
                    ? { label: 'Ajuste manual', classes: 'border-amber-200 bg-amber-50 text-amber-800' }
                    : { label: 'Manual', classes: 'border-slate-200 bg-slate-100 text-slate-700' };

              return (
                <div
                  key={rate.currency_code}
                  className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      {rate.label}
                    </span>
                    <span className={`text-[11px] font-semibold border px-2 py-0.5 rounded ${badge.classes}`}>
                      {badge.label}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-bold tracking-tight text-slate-900">
                      {formatRateValue(rate.rate_value)}
                    </span>
                    <span className="text-xs font-medium text-slate-500">Bs.</span>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                    <div className="truncate" title={rate.source_label}>
                      <span className="text-slate-400">Origen:</span> {rate.source_label}
                    </div>
                    {rate.effective_date && (
                      <div>
                        <span className="text-slate-400">Fecha valor:</span>{' '}
                        <span className="font-mono">{rate.effective_date}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-400">Actualizado:</span> {formatDateTime(rate.updated_at)}
                    </div>
                    {rate.is_manual_override && rate.official_reference && (
                      <div className="pt-1 text-[11px] text-amber-800">
                        Ref. oficial BCV: {formatRateValue(rate.official_reference.rate_value)} Bs. ({rate.official_reference.effective_date})
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Aún no hay tasas disponibles para este negocio. Registra una tasa manual a continuación o sincroniza la referencia oficial BCV.
          </div>
        )}
      </section>

      {/* Bloque 3: Registro manual controlado */}
      <section>
        <RateForm canWrite={canWriteRates} disabledReason={writeDisabledReason} />
      </section>

      {/* Bloque 4: Historial de tasas manuales del negocio */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Historial de tasas manuales del negocio
        </h3>

        <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
          {historyRates.length > 0 ? (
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
                  {historyRates.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50 transition">
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {formatDateTime(h.created_at)}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {formatExchangeRateLabel(h.currency_code)}{' '}
                        <span className="font-mono font-normal text-slate-400">({h.currency_code})</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatRateValue(Number(h.rate_value))}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {h.source_note || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">
              No hay registros manuales de tasas en este negocio.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
