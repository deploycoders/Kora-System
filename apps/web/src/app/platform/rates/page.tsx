import { getLatestOfficialExchangeRates, getOfficialRateSyncState } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import ManualOfficialRateSync from '../_components/ManualOfficialRateSync';

function formatRate(value: number) {
  return value.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
}

export default async function PlatformOfficialRatesPage() {
  const supabase = await createClient();
  const [ratesResult, stateResult] = await Promise.all([
    getLatestOfficialExchangeRates(supabase),
    getOfficialRateSyncState(supabase, 'bcv_today_v1'),
  ]);
  const rates = ratesResult.data;
  const usd = rates.find((rate) => rate.currency_code === 'bcv_usd');
  const euro = rates.find((rate) => rate.currency_code === 'euro');
  const state = stateResult.data;

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-200 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">Tasas oficiales</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Consulta la referencia global y solicita una sincronización manual con una cuota compartida para toda la plataforma.
        </p>
      </header>

      <section aria-label="Tasas oficiales actuales" className="grid gap-4 sm:grid-cols-2">
        {[
          { label: 'BCV Dólar (USD)', rate: usd },
          { label: 'BCV Euro (EUR)', rate: euro },
        ].map(({ label, rate }) => (
          <article key={label} className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-medium text-slate-600">{label}</h2>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-950">
              {rate ? `${formatRate(Number(rate.rate_value))} Bs.` : 'No disponible'}
            </p>
            {rate && (
              <p className="mt-2 text-xs text-slate-500">
                Fecha valor {rate.effective_date} · Capturada {new Date(rate.captured_at).toLocaleString('es-VE', { timeZone: 'America/Caracas' })}
                {rate.is_correction ? ` · Corrección rev. ${rate.revision}` : ''}
              </p>
            )}
          </article>
        ))}
      </section>

      {(ratesResult.schemaPending || stateResult.schemaPending) && (
        <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          La migración de tasas oficiales aún no está instalada en este entorno.
        </p>
      )}

      <ManualOfficialRateSync
        initialEffectiveDate={state?.last_effective_date ?? usd?.effective_date ?? euro?.effective_date ?? null}
        initialLastSuccessfulAt={state?.last_success_at ?? null}
      />

      {state?.last_status === 'error' && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          El último intento terminó con error. La última tasa válida se conserva.
        </p>
      )}
      {Boolean(ratesResult.error || stateResult.error) && (
        <p role="status" className="text-xs text-slate-500">
          No fue posible cargar parte del historial de sincronización. Puedes volver a consultar la página.
        </p>
      )}
    </div>
  );
}
