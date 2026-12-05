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
    <div className="rounded-2xl border border-(--border-subtle) bg-(--bg-surface) p-4 shadow-(--shadow-card) sm:p-6">
      <div className="mb-5 border-b border-(--border-subtle) pb-4">
        <h3 className="text-base font-semibold text-(--fg-primary)">
          Registro manual de tasa (override excepcional / USDT)
        </h3>
        <p className="mt-1 max-w-3xl text-xs leading-5 text-(--fg-secondary)">
          Usa este formulario para registrar la referencia manual de <strong>USDT</strong> o aplicar un ajuste manual excepcional en <strong>BCV USD</strong> / <strong>BCV EUR</strong> para este negocio sin afectar a otros negocios ni a ventas históricas.
        </p>
      </div>

      {!canWrite && disabledReason && (
        <div className="mb-5 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-3 text-xs leading-5 text-(--warning-fg)">
          {disabledReason}
        </div>
      )}

      {/* Botones de selección rápida alineados al contrato canónico SQL */}
      <div className="mb-5">
        <label className="mb-2 block text-xs font-medium text-(--fg-secondary)">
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
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? 'border-(--bg-primary) bg-(--bg-primary) text-(--fg-on-primary)'
                    : 'border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-secondary) hover:border-(--border-strong) hover:text-(--fg-primary)'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-(--fg-secondary)">{selectedPreset.description}</p>
      </div>

      {state?.error && (
        <div role="alert" className="mb-5 rounded-xl border border-(--danger-border) bg-(--danger-bg) p-3 text-xs text-(--danger-fg)">
          {state.error}
        </div>
      )}

      {state?.success && (
        <div role="status" className="mb-5 rounded-xl border border-(--success-border) bg-(--success-bg) p-3 text-xs font-medium text-(--success-fg)">
          Tasa manual guardada y aplicada para este negocio.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-(--fg-secondary)" htmlFor="currency_code">
              Código canónico de moneda *
            </label>
            <select
              id="currency_code"
              name="currency_code"
              value={currencyCode}
              disabled={!canWrite || isPending}
              onChange={(event) => setCurrencyCode(event.target.value as CanonicalExchangeRateCode)}
              className="min-h-10 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 py-2 text-sm font-medium text-(--fg-primary) outline-none transition focus:border-(--focus-ring) focus:ring-2 focus:ring-(--focus-ring-soft) disabled:cursor-not-allowed disabled:bg-(--bg-surface-subtle) disabled:text-(--fg-disabled)"
            >
              {EXCHANGE_RATE_PRESETS.map((preset) => (
                <option key={preset.code} value={preset.code}>
                  {preset.label} ({preset.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-(--fg-secondary)" htmlFor="rate_value">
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
              className="min-h-10 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 py-2 font-mono text-sm font-semibold tabular-nums text-(--fg-primary) placeholder:text-(--fg-muted) outline-none transition focus:border-(--focus-ring) focus:ring-2 focus:ring-(--focus-ring-soft) disabled:cursor-not-allowed disabled:bg-(--bg-surface-subtle) disabled:text-(--fg-disabled)"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-(--fg-secondary)" htmlFor="source_note">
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
            className="min-h-10 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 py-2 text-sm text-(--fg-primary) placeholder:text-(--fg-muted) outline-none transition focus:border-(--focus-ring) focus:ring-2 focus:ring-(--focus-ring-soft) disabled:cursor-not-allowed disabled:bg-(--bg-surface-subtle) disabled:text-(--fg-disabled)"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={!canWrite || isPending}
            className="min-h-10 rounded-lg bg-(--bg-primary) px-4 py-2 text-sm font-semibold text-(--fg-on-primary) transition-colors hover:bg-(--bg-primary-hover) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring) disabled:cursor-wait disabled:opacity-50"
          >
            {isPending ? 'Guardando...' : 'Guardar tasa manual'}
          </button>
        </div>
      </form>
    </div>
  );
}
