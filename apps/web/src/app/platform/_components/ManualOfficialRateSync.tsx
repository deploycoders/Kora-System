'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Quota = {
  attempts_used: number;
  attempts_remaining: number;
  available_at: string | null;
};

type SyncResponse = {
  ok?: boolean;
  code?: string;
  outcome?: 'updated' | 'corrected' | 'unchanged' | 'skipped_schedule';
  effectiveDate?: string | null;
  lastSuccessfulAt?: string | null;
  quota?: Quota;
};

function formatDateTime(value: string | null | undefined) {
  if (!value) return 'No disponible';
  return new Date(value).toLocaleString('es-VE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Caracas',
  });
}

function messageForOutcome(outcome: SyncResponse['outcome']) {
  switch (outcome) {
    case 'updated': return 'Las tasas oficiales fueron actualizadas.';
    case 'corrected': return 'Se guardó una corrección de las tasas oficiales.';
    case 'unchanged': return 'La sincronización terminó sin cambios en las tasas.';
    case 'skipped_schedule': return 'La sincronización no se ejecutó.';
    default: return 'La sincronización terminó.';
  }
}

export default function ManualOfficialRateSync({
  initialEffectiveDate,
  initialLastSuccessfulAt,
}: {
  initialEffectiveDate: string | null;
  initialLastSuccessfulAt: string | null;
}) {
  const router = useRouter();
  const [quota, setQuota] = useState<Quota | null>(null);
  const [loadingQuota, setLoadingQuota] = useState(true);
  const [pending, setPending] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(initialEffectiveDate);
  const [lastSuccessfulAt, setLastSuccessfulAt] = useState(initialLastSuccessfulAt);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function refreshQuota() {
    setLoadingQuota(true);
    try {
      const response = await fetch('/api/internal/official-rates/sync', {
        method: 'GET',
        cache: 'no-store',
      });
      const result = (await response.json()) as SyncResponse;
      if (response.ok && result.quota) setQuota(result.quota);
      else if (response.status === 503) {
        setFeedback({ tone: 'error', text: 'La cuota manual aún no está instalada en este entorno.' });
      } else if (response.status === 401 || response.status === 403) {
        setFeedback({ tone: 'error', text: 'No tienes acceso a la sincronización global.' });
      } else {
        setFeedback({ tone: 'error', text: 'No se pudo consultar la cuota disponible.' });
      }
    } catch {
      setFeedback({ tone: 'error', text: 'No se pudo conectar con el servicio de sincronización.' });
    } finally {
      setLoadingQuota(false);
    }
  }

  useEffect(() => {
    void refreshQuota();
  }, []);

  useEffect(() => {
    setEffectiveDate(initialEffectiveDate);
    setLastSuccessfulAt(initialLastSuccessfulAt);
  }, [initialEffectiveDate, initialLastSuccessfulAt]);

  async function requestSync() {
    if (pending || quota?.attempts_remaining === 0) return;
    setPending(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/internal/official-rates/sync', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      const result = (await response.json()) as SyncResponse;
      if (result.quota) setQuota(result.quota);

      if (response.status === 429 || result.code === 'RATE_LIMITED') {
        setFeedback({ tone: 'error', text: 'Se alcanzó el límite global de tres solicitudes por hora.' });
        return;
      }
      if (!response.ok || !result.ok) {
        setFeedback({
          tone: 'error',
          text: response.status === 502
            ? 'El proveedor no respondió con tasas válidas. Se conserva la última actualización.'
            : result.quota
              ? 'No se pudo completar la sincronización. La solicitud consumió un intento.'
              : 'No se pudo reservar un intento. La cuota no fue consumida.',
        });
        return;
      }

      setEffectiveDate(result.effectiveDate ?? initialEffectiveDate);
      setLastSuccessfulAt(result.lastSuccessfulAt ?? initialLastSuccessfulAt);
      setFeedback({ tone: 'success', text: messageForOutcome(result.outcome) });
      router.refresh();
    } catch {
      setFeedback({ tone: 'error', text: 'No se pudo conectar con el servicio. La solicitud pudo consumir un intento.' });
      await refreshQuota();
    } finally {
      setPending(false);
    }
  }

  const exhausted = quota?.attempts_remaining === 0;

  return (
    <section aria-labelledby="manual-official-rate-title" className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="manual-official-rate-title" className="text-lg font-semibold text-slate-950">Sincronización oficial BCV</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
            Solicita una actualización global de las tasas oficiales. Cada intento manual consume una solicitud, incluso si falla el proveedor.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void requestSync()}
          disabled={pending || loadingQuota || exhausted}
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {pending ? 'Actualizando tasas…' : exhausted ? 'Límite por hora alcanzado' : 'Actualizar tasas oficiales'}
        </button>
      </div>

      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-md bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-500">Fecha efectiva</p>
          <p className="mt-1 font-medium tabular-nums text-slate-900">{effectiveDate ?? 'Sin fecha'}</p>
        </div>
        <div className="rounded-md bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-500">Última sincronización exitosa</p>
          <p className="mt-1 font-medium tabular-nums text-slate-900">{formatDateTime(lastSuccessfulAt)}</p>
        </div>
        <div className="rounded-md bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-500">Intentos disponibles esta hora</p>
          <p className="mt-1 font-medium tabular-nums text-slate-900">
            {loadingQuota ? 'Consultando…' : quota ? `${quota.attempts_remaining} de 3` : 'No disponible'}
          </p>
        </div>
      </div>

      {exhausted && quota?.available_at && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Podrás solicitar otra actualización aproximadamente a las {formatDateTime(quota.available_at)}.
        </p>
      )}
      {feedback && (
        <p role={feedback.tone === 'error' ? 'alert' : 'status'} aria-live="polite" className={`rounded-md px-3 py-2 text-sm ${feedback.tone === 'error' ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
          {feedback.text}
          {feedback.tone === 'error' && quota && quota.attempts_remaining > 0 && ` Quedan ${quota.attempts_remaining} intentos.`}
        </p>
      )}
    </section>
  );
}
