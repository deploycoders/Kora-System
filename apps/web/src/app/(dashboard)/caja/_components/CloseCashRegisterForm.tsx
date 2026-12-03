'use client';

import { useActionState, useMemo, useState } from 'react';
import type { ExpectedCashSummary } from '@kora/db';
import {
  closeCashRegisterAction,
  type CashRegisterActionState,
} from '@/app/actions/cash-register';
import {
  CASH_CHANNELS,
  computeClosingPreview,
  formatAmount,
  formatChannelAmount,
  formatSignedDiff,
  type CashChannelKey,
} from '../_lib/cash-helpers';

function diffToneClass(diff: number): string {
  if (diff === 0) return 'text-emerald-700';
  if (diff > 0) return 'text-blue-700';
  return 'text-red-700';
}

export default function CloseCashRegisterForm({
  sessionId,
  expectedSummary,
  totalExpectedUsd,
  defaultClosingRate,
  canClose,
  disabledReason,
}: {
  sessionId: string;
  expectedSummary: ExpectedCashSummary;
  totalExpectedUsd: number;
  defaultClosingRate: number;
  canClose: boolean;
  disabledReason?: string;
}) {
  const [state, formAction, isPending] = useActionState<CashRegisterActionState, FormData>(
    async (prev, formData) => closeCashRegisterAction(prev, formData),
    {}
  );

  const [counted, setCounted] = useState<Record<CashChannelKey, string>>({
    cash_usd: String(expectedSummary.cash_usd),
    cash_bs: String(expectedSummary.cash_bs),
    pago_movil_bs: String(expectedSummary.pago_movil_bs),
    transfer_bs: String(expectedSummary.transfer_bs),
    usdt: String(expectedSummary.usdt),
  });
  const [closingRate, setClosingRate] = useState(
    defaultClosingRate > 0 ? String(defaultClosingRate) : ''
  );
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  const numericCounted = useMemo<ExpectedCashSummary>(() => {
    const toNum = (raw: string) => {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    return {
      cash_usd: toNum(counted.cash_usd),
      cash_bs: toNum(counted.cash_bs),
      pago_movil_bs: toNum(counted.pago_movil_bs),
      transfer_bs: toNum(counted.transfer_bs),
      usdt: toNum(counted.usdt),
    };
  }, [counted]);

  const preview = useMemo(
    () =>
      computeClosingPreview(
        expectedSummary,
        numericCounted,
        Number(closingRate),
        totalExpectedUsd
      ),
    [expectedSummary, numericCounted, closingRate, totalExpectedUsd]
  );

  function validateBeforeConfirm(): boolean {
    for (const channel of CASH_CHANNELS) {
      const raw = counted[channel.key].trim();
      if (raw === '') {
        setClientError(`Debes indicar el monto contado para ${channel.label}.`);
        return false;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) {
        setClientError(`El monto contado para ${channel.label} debe ser mayor o igual a cero.`);
        return false;
      }
    }

    const rateRaw = closingRate.trim();
    if (rateRaw === '') {
      setClientError('La tasa BCV de cierre es obligatoria.');
      return false;
    }
    const rateNum = Number(rateRaw);
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      setClientError('La tasa BCV de cierre debe ser mayor a cero.');
      return false;
    }

    if (notes.trim().length > 500) {
      setClientError('Las notas de cierre no pueden superar los 500 caracteres.');
      return false;
    }

    setClientError(null);
    return true;
  }

  function handlePrepareClose() {
    if (!validateBeforeConfirm()) {
      setConfirming(false);
      return;
    }
    setConfirming(true);
  }

  const activeError = clientError || state?.error;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="border-b border-slate-100 pb-4">
        <h3 className="text-base font-semibold text-slate-900">Cierre de caja y arqueo</h3>
        <p className="mt-1 text-xs text-slate-500">
          Ingresa los montos realmente contados por cada canal. Las diferencias mostradas son de referencia; PostgreSQL calcula y registra el cierre autoritativo.
        </p>
      </div>

      {!canClose && disabledReason && (
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {disabledReason}
        </div>
      )}

      {activeError && (
        <div
          role="alert"
          className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700"
        >
          {activeError}
        </div>
      )}

      {state?.success && (
        <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
          Caja cerrada y arqueo registrado correctamente.
        </div>
      )}

      <form action={formAction} className="space-y-5">
        <input type="hidden" name="session_id" value={sessionId} />

        <div className="overflow-x-auto rounded border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Canal / Moneda</th>
                <th className="px-4 py-3 text-right">Esperado</th>
                <th className="px-4 py-3">Contado real *</th>
                <th className="px-4 py-3 text-right">Diferencia (Contado − Esperado)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {CASH_CHANNELS.map((channel) => {
                const expectedVal = expectedSummary[channel.key];
                const diffVal = preview.diff[channel.key];
                return (
                  <tr key={channel.key}>
                    <td className="px-4 py-3 font-medium text-slate-900">{channel.label}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">
                      {formatChannelAmount(channel, expectedVal)}
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        id={`counted_${channel.key}`}
                        name={channel.key}
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        disabled={!canClose || isPending}
                        value={counted[channel.key]}
                        onChange={(event) => {
                          setCounted((prev) => ({
                            ...prev,
                            [channel.key]: event.target.value,
                          }));
                          setConfirming(false);
                          setClientError(null);
                        }}
                        className="w-40 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold ${diffToneClass(diffVal)}`}
                    >
                      {formatSignedDiff(channel, diffVal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              className="mb-1 block text-xs font-medium text-slate-700"
              htmlFor="closing_rate_bcv_usd"
            >
              Tasa BCV de cierre (Bs./USD) *
            </label>
            <input
              id="closing_rate_bcv_usd"
              name="closing_rate_bcv_usd"
              type="number"
              step="any"
              min="0.0001"
              required
              disabled={!canClose || isPending}
              value={closingRate}
              onChange={(event) => {
                setClosingRate(event.target.value);
                setConfirming(false);
                setClientError(null);
              }}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="close_notes">
              Notas de cierre (opcional)
            </label>
            <input
              id="close_notes"
              name="notes"
              type="text"
              maxLength={500}
              disabled={!canClose || isPending}
              placeholder="Ej. Sobrante/faltante justificado, observaciones del turno"
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setConfirming(false);
                setClientError(null);
              }}
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3 text-xs">
          <div>
            <div className="text-slate-500">Total esperado (USD eq.)</div>
            <div className="mt-1 font-mono text-base font-bold text-slate-900">
              ${formatAmount(totalExpectedUsd)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Total contado est. (USD eq.)</div>
            <div className="mt-1 font-mono text-base font-bold text-slate-900">
              {preview.totalCountedUsd !== null ? `$${formatAmount(preview.totalCountedUsd)}` : '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Diferencia est. (USD eq.)</div>
            <div
              className={`mt-1 font-mono text-base font-bold ${
                preview.totalDiffUsd !== null ? diffToneClass(preview.totalDiffUsd) : 'text-slate-400'
              }`}
            >
              {preview.totalDiffUsd !== null
                ? `${preview.totalDiffUsd > 0 ? '+' : preview.totalDiffUsd < 0 ? '-' : ''}$${formatAmount(
                    Math.abs(preview.totalDiffUsd)
                  )}`
                : '—'}
            </div>
          </div>
        </div>

        {canClose &&
          (!confirming ? (
            <div>
              <button
                type="button"
                onClick={handlePrepareClose}
                disabled={isPending}
                className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Realizar cierre
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
              <p className="text-xs font-semibold text-amber-900">
                Confirmar cierre definitivo de caja
              </p>
              <p className="text-xs text-amber-900">
                Una vez cerrada la sesión no podrá modificarse ni registrar nuevas ventas hasta abrir un nuevo turno.
                {preview.totalDiffUsd !== null && preview.totalDiffUsd !== 0
                  ? ` Se registrará una diferencia estimada de ${
                      preview.totalDiffUsd > 0 ? '+' : '-'
                    }$${formatAmount(Math.abs(preview.totalDiffUsd))} USD eq.`
                  : ' Los montos contados coinciden con el total esperado.'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isPending ? 'Cerrando caja...' : 'Confirmar cierre de caja'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={isPending}
                  className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Volver a revisar
                </button>
              </div>
            </div>
          ))}
      </form>
    </section>
  );
}
