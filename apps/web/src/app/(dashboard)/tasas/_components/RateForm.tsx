'use client';

import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react';
import { createExchangeRateAction, type CreateRateState } from '@/app/actions/rates';
import {
  EXCHANGE_RATE_PRESETS,
  type CanonicalExchangeRateCode,
} from '@kora/domain';

export default function RateForm({
  canWrite = true,
  disabledReason,
}: {
  canWrite?: boolean;
  disabledReason?: string;
}) {
  const [state, formAction, isPending] = useActionState<CreateRateState, FormData>(
    async (prevState, formData) => createExchangeRateAction(prevState, formData),
    {}
  );

  const [currencyCode, setCurrencyCode] = useState<CanonicalExchangeRateCode>('bcv_usd');
  const [rateValue, setRateValue] = useState('');
  const [sourceNote, setSourceNote] = useState('');

  useEffect(() => {
    if (state?.success) {
      setRateValue('');
      setSourceNote('');
    }
  }, [state?.success]);

  const selectedPreset =
    EXCHANGE_RATE_PRESETS.find((preset) => preset.code === currencyCode) ?? EXCHANGE_RATE_PRESETS[0]!;

  const handleSelectPreset = (code: CanonicalExchangeRateCode, defaultNote: string) => {
    setCurrencyCode(code);
    if (!sourceNote.trim()) {
      setSourceNote(defaultNote);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite || isPending) return;
    const formData = new FormData();
    formData.set('currency_code', currencyCode);
    formData.set('rate_value', rateValue);
    formData.set('source_note', sourceNote);
    startTransition(() => {
      formAction(formData);
    });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="border-b border-slate-100 pb-4 mb-5">
        <h3 className="text-base font-semibold text-slate-900">
          Registro manual de tasa (override excepcional / USDT)
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Usa este formulario para registrar la referencia manual de <strong>USDT</strong> o aplicar un ajuste manual excepcional en <strong>BCV USD</strong> / <strong>BCV EUR</strong> para este negocio sin afectar a otros negocios ni a ventas históricas.
        </p>
      </div>

      {!canWrite && disabledReason && (
        <div className="mb-5 rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {disabledReason}
        </div>
      )}

      {/* Botones de selección rápida alineados al contrato canónico SQL */}
      <div className="mb-5">
        <label className="block text-xs font-medium text-slate-600 mb-2">
          Moneda admitida:
        </label>
        <div className="flex flex-wrap gap-2">
          {EXCHANGE_RATE_PRESETS.map((preset) => {
            const active = currencyCode === preset.code;
            return (
              <button
                key={preset.code}
                type="button"
                disabled={!canWrite || isPending}
                onClick={() => handleSelectPreset(preset.code, preset.defaultNote)}
                className={`px-3 py-1.5 rounded border text-xs font-medium transition disabled:opacity-50 ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">{selectedPreset.description}</p>
      </div>

      {state?.error && (
        <div className="mb-5 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {state.error}
        </div>
      )}

      {state?.success && (
        <div className="mb-5 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 font-medium">
          Tasa manual guardada y aplicada para este negocio.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="currency_code">
              Código canónico de moneda *
            </label>
            <select
              id="currency_code"
              name="currency_code"
              value={currencyCode}
              disabled={!canWrite || isPending}
              onChange={(event) => setCurrencyCode(event.target.value as CanonicalExchangeRateCode)}
              className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-100"
            >
              {EXCHANGE_RATE_PRESETS.map((preset) => (
                <option key={preset.code} value={preset.code}>
                  {preset.label} ({preset.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="rate_value">
              Valor en Bolívares (VES) *
            </label>
            <input
              id="rate_value"
              name="rate_value"
              type="number"
              step="any"
              min="0.0001"
              required
              disabled={!canWrite || isPending}
              value={rateValue}
              onChange={(event) => setRateValue(event.target.value)}
              placeholder="Ej. 52.4500"
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="source_note">
            Motivo / Nota de referencia (Opcional)
          </label>
          <input
            id="source_note"
            name="source_note"
            type="text"
            disabled={!canWrite || isPending}
            value={sourceNote}
            onChange={(event) => setSourceNote(event.target.value)}
            placeholder={selectedPreset.defaultNote}
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-slate-500 disabled:bg-slate-100"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={!canWrite || isPending}
            className="px-4 py-2 rounded bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition"
          >
            {isPending ? 'Guardando...' : 'Guardar tasa manual'}
          </button>
        </div>
      </form>
    </div>
  );
}
