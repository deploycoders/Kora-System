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
          classes: 'border-(--success-border) bg-(--success-bg) text-(--success-fg)',
        }
      : freshness.status === 'stale'
        ? {
            label: 'Posiblemente desactualizada',
          classes: 'border-(--warning-border) bg-(--warning-bg) text-(--warning-fg)',
          }
        : {
            label: 'Sin sincronización oficial',
          classes: 'border-(--border-strong) bg-(--bg-surface-subtle) text-(--fg-secondary)',
          };

  const officialUsd = officialRates.find((r) => r.currency_code === 'bcv_usd') ?? null;
  const officialEur = officialRates.find((r) => r.currency_code === 'euro') ?? null;

  return (
    <div className="space-y-7 pb-6 text-(--fg-primary)">
      <header className="border-b border-(--border-subtle) pb-5">
        <h2 className="text-2xl font-semibold tracking-tight text-(--fg-primary)">Tasas de Cambio</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-(--fg-secondary)">
          Referencia oficial BCV centralizada en la plataforma y tasas operativas del negocio para ventas, pagos multimoneda y cierre de caja.
        </p>
      </header>

      {/* Bloque 1: Referencia Oficial BCV Centralizada (Informativa) */}
      <section className="space-y-5 rounded-2xl border border-(--border-subtle) bg-(--bg-surface) p-4 shadow-(--shadow-card) sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-(--border-subtle) pb-4">
          <div>
            <h3 className="text-base font-semibold text-(--fg-primary)">
              Referencia oficial BCV (centralizada por plataforma)
            </h3>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-(--fg-secondary)">
              Fuente externa configurada:{' '}
              <span className="font-medium text-(--fg-primary)">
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-4">
            <div className="text-xs font-medium text-(--fg-secondary)">BCV Dólar (USD)</div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
              {officialUsd ? `${formatRateValue(Number(officialUsd.rate_value))} Bs.` : 'No disponible'}
            </div>
            {officialUsd?.is_correction && (
              <div className="mt-1 text-xs text-(--warning-fg)">
                Corrección rev. {officialUsd.revision}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-4">
            <div className="text-xs font-medium text-(--fg-secondary)">BCV Euro (EUR)</div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
              {officialEur ? `${formatRateValue(Number(officialEur.rate_value))} Bs.` : 'No disponible'}
            </div>
            {officialEur?.is_correction && (
              <div className="mt-1 text-xs text-(--warning-fg)">
                Corrección rev. {officialEur.revision}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-4">
            <div className="text-xs font-medium text-(--fg-secondary)">Fecha de vigencia (Fecha Valor)</div>
            <div className="mt-2 font-mono text-sm font-semibold text-(--fg-primary)">
              {officialUsd?.effective_date ??
                officialEur?.effective_date ??
                syncState?.last_effective_date ??
                'Sin fecha'}
            </div>
            <div className="mt-1 text-xs leading-5 text-(--fg-secondary)">{freshness.reason}</div>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-4">
            <div className="text-xs font-medium text-(--fg-secondary)">Última sincronización exitosa</div>
            <div className="mt-2 font-mono text-sm font-semibold text-(--fg-primary)">
              {formatDateTime(syncState?.last_success_at ?? officialUsd?.captured_at)}
            </div>
            {syncState?.last_status === 'error' && (
              <div className="mt-1 text-xs text-(--warning-fg)">
                Último intento con fallo externo; se conserva la última tasa válida.
              </div>
            )}
          </div>
        </div>

        {freshness.status !== 'fresh' && (
          <div className="rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-sm leading-5 text-(--warning-fg)">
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
          <h3 className="text-sm font-semibold text-(--fg-primary)">
            Tasas operativas activas del negocio
          </h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-(--fg-secondary)">
            Estas son las tasas sugeridas al emitir notas de entrega y abrir o cerrar caja. Cada venta guarda su propio snapshot histórico inmutable.
          </p>
        </div>

        {effectiveRates.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {effectiveRates.map((rate) => {
              const badge =
                rate.origin === 'official_global'
                  ? { label: 'Oficial BCV', classes: 'border-(--success-border) bg-(--success-bg) text-(--success-fg)' }
                  : rate.origin === 'tenant_manual_override'
                    ? { label: 'Ajuste manual', classes: 'border-(--warning-border) bg-(--warning-bg) text-(--warning-fg)' }
                    : { label: 'Manual', classes: 'border-(--border-strong) bg-(--bg-surface-subtle) text-(--fg-secondary)' };

              return (
                <div
                  key={rate.currency_code}
                  className="rounded-2xl border border-(--border-subtle) bg-(--bg-surface) p-5 shadow-(--shadow-card)"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-(--fg-primary)">
                      {rate.label}
                    </span>
                    <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badge.classes}`}>
                      {badge.label}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-semibold tracking-tight tabular-nums text-(--fg-primary)">
                      {formatRateValue(rate.rate_value)}
                    </span>
                    <span className="text-sm font-medium text-(--fg-secondary)">Bs.</span>
                  </div>

                  <div className="mt-4 space-y-1.5 border-t border-(--border-subtle) pt-3 text-xs text-(--fg-secondary)">
                    <div className="truncate" title={rate.source_label}>
                      <span className="text-(--fg-muted)">Origen:</span> {rate.source_label}
                    </div>
                    {rate.effective_date && (
                      <div>
                        <span className="text-(--fg-muted)">Fecha valor:</span>{' '}
                        <span className="font-mono">{rate.effective_date}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-(--fg-muted)">Actualizado:</span> {formatDateTime(rate.updated_at)}
                    </div>
                    {rate.is_manual_override && rate.official_reference && (
                      <div className="pt-1 text-xs text-(--warning-fg)">
                        Ref. oficial BCV: {formatRateValue(rate.official_reference.rate_value)} Bs. ({rate.official_reference.effective_date})
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-(--border-strong) bg-(--bg-surface) p-8 text-center text-sm leading-6 text-(--fg-secondary)">
            Aún no hay tasas disponibles para este negocio. Registra una tasa manual a continuación mientras se activa la sincronización programada.
          </div>
        )}
      </section>

      {/* Bloque 3: Registro manual controlado */}
      <section>
        <RateForm canWrite={canWriteRates} disabledReason={writeDisabledReason} />
      </section>

      {/* Bloque 4: Historial de tasas manuales del negocio */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-(--fg-primary)">
          Historial de tasas manuales del negocio
        </h3>

        <div className="overflow-hidden rounded-2xl border border-(--border-subtle) bg-(--bg-surface) shadow-(--shadow-card)">
          {historyRates.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) font-semibold text-(--fg-secondary)">
                  <tr>
                    <th className="py-3 px-4">Fecha y Hora</th>
                    <th className="py-3 px-4">Moneda</th>
                    <th className="py-3 px-4 text-right">Valor en Bs. (VES)</th>
                    <th className="py-3 px-4">Nota / Fuente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-(--border-subtle)">
                  {historyRates.map((h) => (
                    <tr key={h.id} className="transition-colors hover:bg-(--bg-surface-subtle)">
                      <td className="whitespace-nowrap px-4 py-3 text-(--fg-secondary)">
                        {formatDateTime(h.created_at)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-(--fg-primary)">
                        {formatExchangeRateLabel(h.currency_code)}{' '}
                        <span className="font-mono font-normal text-(--fg-muted)">({h.currency_code})</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                        {formatRateValue(Number(h.rate_value))}
                      </td>
                      <td className="px-4 py-3 text-(--fg-secondary)">
                        {h.source_note || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-(--fg-secondary)">
              No hay registros manuales de tasas en este negocio.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
