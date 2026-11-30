'use client';

import { useState } from 'react';

export type QuickRate = {
  currency_code: string;
  rate_value: number;
};

export default function QuickRateCalculator({
  rates,
}: {
  rates: QuickRate[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<string>(
    rates[0]?.currency_code || 'USD_BCV'
  );
  const [amount, setAmount] = useState<string>('1');
  const [direction, setDirection] = useState<'CURRENCY_TO_VES' | 'VES_TO_CURRENCY'>('CURRENCY_TO_VES');

  // Buscar tasa seleccionada
  const activeRateObj = rates.find((r) => r.currency_code === selectedCurrency) || rates[0];
  const rateValue = activeRateObj ? Number(activeRateObj.rate_value) : 0;

  const numAmount = parseFloat(amount) || 0;
  let converted = 0;
  if (rateValue > 0) {
    if (direction === 'CURRENCY_TO_VES') {
      converted = numAmount * rateValue;
    } else {
      converted = numAmount / rateValue;
    }
  }

  // Tasa de referencia destacada
  const previewRate = rates.find((r) => r.currency_code.includes('USD') || r.currency_code.includes('BCV')) || rates[0];

  return (
    <div className="relative">
      {/* Botón trigger en el header */}
      <div className="flex items-center gap-2">
        {previewRate && (
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-200 bg-slate-50 text-xs">
            <span className="text-slate-500 font-medium">{previewRate.currency_code}:</span>
            <span className="font-mono font-semibold text-slate-800">
              {Number(previewRate.rate_value).toFixed(2)} Bs.
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition ${
            isOpen
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span>Calculadora</span>
          <span className="text-[10px] opacity-70">({isOpen ? 'Cerrar' : 'Abrir'})</span>
        </button>
      </div>

      {/* Popover / Panel flotante */}
      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute right-0 top-full mt-2 w-88 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-300 bg-white p-5 shadow-lg z-50">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Conversión de Moneda
                </h4>
                <p className="text-xs text-slate-500">
                  Tasas activas de la empresa
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-xs font-medium text-slate-400 hover:text-slate-700 px-1 py-0.5"
              >
                Cerrar
              </button>
            </div>

            {rates.length > 0 ? (
              <div className="mt-4 space-y-4">
                {/* Selector de moneda */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Moneda de referencia:
                  </label>
                  <select
                    value={selectedCurrency}
                    onChange={(e) => setSelectedCurrency(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-500"
                  >
                    {rates.map((r) => (
                      <option key={r.currency_code} value={r.currency_code}>
                        {r.currency_code} — {Number(r.rate_value).toFixed(2)} Bs.
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sentido de la conversión */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Sentido de cálculo:
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded bg-slate-100 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setDirection('CURRENCY_TO_VES')}
                      className={`rounded py-1.5 px-2 text-center font-medium transition ${
                        direction === 'CURRENCY_TO_VES'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {selectedCurrency} a Bs.
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirection('VES_TO_CURRENCY')}
                      className={`rounded py-1.5 px-2 text-center font-medium transition ${
                        direction === 'VES_TO_CURRENCY'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Bs. a {selectedCurrency}
                    </button>
                  </div>
                </div>

                {/* Input de monto */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {direction === 'CURRENCY_TO_VES'
                      ? `Monto en ${selectedCurrency}:`
                      : 'Monto en Bolívares (VES):'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-sm font-semibold text-slate-900 focus:outline-none focus:border-slate-500"
                  />
                </div>

                {/* Resultado */}
                <div className="rounded border border-slate-200 bg-slate-50 p-3 text-center">
                  <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                    Equivalencia
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold text-slate-900">
                    {direction === 'CURRENCY_TO_VES'
                      ? `${converted.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`
                      : `${converted.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${selectedCurrency}`}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Tasa aplicada: {rateValue.toFixed(4)} Bs. / {selectedCurrency}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 py-6 text-center text-xs text-slate-500">
                No hay tasas registradas para realizar cálculos.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
