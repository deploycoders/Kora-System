'use client';

import { useActionState, useEffect, useRef } from 'react';
import { createExchangeRateAction, type CreateRateState } from '@/app/actions/rates';

const PRESET_CURRENCIES = [
  { code: 'USD_BCV', label: 'BCV Dólar (USD)', defaultNote: 'Tasa oficial BCV' },
  { code: 'EUR_BCV', label: 'BCV Euro (EUR)', defaultNote: 'Tasa oficial BCV' },
  { code: 'USDT_BINANCE', label: 'USDT (Binance P2P)', defaultNote: 'Binance P2P promedio' },
  { code: 'PARALLEL', label: 'Tasa Paralela', defaultNote: 'Promedio de mercado' },
  { code: 'CUSTOM', label: 'Personalizada', defaultNote: 'Tasa interna' },
];

export default function RateForm() {
  const [state, formAction, isPending] = useActionState<CreateRateState, FormData>(
    async (prevState, formData) => {
      return await createExchangeRateAction(prevState, formData);
    },
    {}
  );

  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
    }
  }, [state?.success]);

  const handleSelectPreset = (currencyCode: string, note: string) => {
    if (!formRef.current) return;
    const codeInput = formRef.current.elements.namedItem('currency_code') as HTMLInputElement;
    const noteInput = formRef.current.elements.namedItem('source_note') as HTMLInputElement;
    if (codeInput) codeInput.value = currencyCode;
    if (noteInput && !noteInput.value) noteInput.value = note;
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="border-b border-slate-100 pb-4 mb-6">
        <h3 className="text-base font-semibold text-slate-900">Registrar o Actualizar Tasa</h3>
        <p className="mt-1 text-xs text-slate-500">
          Ingresa el valor de equivalencia en Bolívares (VES) por cada unidad de moneda extranjera.
        </p>
      </div>

      {/* Botones de selección rápida */}
      <div className="mb-6">
        <label className="block text-xs font-medium text-slate-600 mb-2">
          Atajos de moneda:
        </label>
        <div className="flex flex-wrap gap-2">
          {PRESET_CURRENCIES.map((preset) => (
            <button
              key={preset.code}
              type="button"
              onClick={() => handleSelectPreset(preset.code, preset.defaultNote)}
              className="px-3 py-1.5 rounded border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:border-slate-300 transition"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {state?.error && (
        <div className="mb-6 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {state.error}
        </div>
      )}

      {state?.success && (
        <div className="mb-6 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 font-medium">
          Tasa guardada y aplicada exitosamente.
        </div>
      )}

      <form ref={formRef} action={formAction} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="currency_code">
              Identificador de Moneda *
            </label>
            <input
              id="currency_code"
              name="currency_code"
              type="text"
              required
              placeholder="Ej. USD_BCV, EUR_BCV, USDT"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs font-medium uppercase text-slate-900 focus:outline-none focus:border-slate-500"
            />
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
              placeholder="0.00"
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="source_note">
            Nota o referencia (Opcional)
          </label>
          <input
            id="source_note"
            name="source_note"
            type="text"
            placeholder="Ej. Publicación BCV fecha valor del día"
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-slate-500"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={isPending}
            className="px-4 py-2 rounded bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition"
          >
            {isPending ? 'Guardando...' : 'Guardar Tasa'}
          </button>
        </div>
      </form>
    </div>
  );
}
