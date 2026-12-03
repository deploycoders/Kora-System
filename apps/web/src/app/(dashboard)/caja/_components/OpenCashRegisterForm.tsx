'use client';

import { useActionState, useState } from 'react';
import {
  openCashRegisterAction,
  type CashRegisterActionState,
} from '@/app/actions/cash-register';
import { formatAmount } from '../_lib/cash-helpers';

export default function OpenCashRegisterForm({
  defaultBcvRate,
  hasPreviousClosure = false,
}: {
  defaultBcvRate?: number;
  hasPreviousClosure?: boolean;
}) {
  const [state, formAction, isPending] = useActionState<CashRegisterActionState, FormData>(
    async (prev, formData) => openCashRegisterAction(prev, formData),
    {}
  );

  const [openingCashUsd, setOpeningCashUsd] = useState('0');
  const [openingCashBs, setOpeningCashBs] = useState('0');
  const [openingRateBcvUsd, setOpeningRateBcvUsd] = useState(
    defaultBcvRate && defaultBcvRate > 0 ? String(defaultBcvRate) : ''
  );
  const [confirming, setConfirming] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  function validateInputs(): { usd: number; bs: number; rate: number } | null {
    const usdRaw = openingCashUsd.trim();
    const bsRaw = openingCashBs.trim();
    const rateRaw = openingRateBcvUsd.trim();

    if (usdRaw === '') {
      setClientError('El efectivo inicial en dólares es obligatorio.');
      return null;
    }
    const usd = Number(usdRaw);
    if (!Number.isFinite(usd) || usd < 0) {
      setClientError('El efectivo inicial en dólares debe ser un número mayor o igual a cero.');
      return null;
    }

    if (bsRaw === '') {
      setClientError('El efectivo inicial en bolívares es obligatorio.');
      return null;
    }
    const bs = Number(bsRaw);
    if (!Number.isFinite(bs) || bs < 0) {
      setClientError('El efectivo inicial en bolívares debe ser un número mayor o igual a cero.');
      return null;
    }

    if (rateRaw === '') {
      setClientError('La tasa BCV aplicable es obligatoria.');
      return null;
    }
    const rate = Number(rateRaw);
    if (!Number.isFinite(rate) || rate <= 0) {
      setClientError('La tasa BCV aplicable debe ser mayor a cero.');
      return null;
    }

    setClientError(null);
    return { usd, bs, rate };
  }

  function handlePrepareConfirm() {
    const parsed = validateInputs();
    if (!parsed) {
      setConfirming(false);
      return;
    }
    setConfirming(true);
  }

  const parsedUsd = Number(openingCashUsd);
  const parsedBs = Number(openingCashBs);
  const parsedRate = Number(openingRateBcvUsd);
  const activeError = clientError || state?.error;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="border-b border-slate-100 pb-4">
        <h3 className="text-base font-semibold text-slate-900">
          {hasPreviousClosure ? 'Abrir nueva sesión de caja' : 'Apertura de caja'}
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Registra el efectivo inicial disponible en caja y la tasa BCV vigente para habilitar ventas y cobros del turno.
        </p>
      </div>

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
          Sesión de caja abierta correctamente.
        </div>
      )}

      <form action={formAction} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              className="mb-1 block text-xs font-medium text-slate-700"
              htmlFor="opening_cash_usd"
            >
              Efectivo inicial USD *
            </label>
            <input
              id="opening_cash_usd"
              name="opening_cash_usd"
              type="number"
              step="0.01"
              min="0"
              required
              value={openingCashUsd}
              onChange={(event) => {
                setOpeningCashUsd(event.target.value);
                setConfirming(false);
                setClientError(null);
              }}
              disabled={isPending}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-medium text-slate-700"
              htmlFor="opening_cash_bs"
            >
              Efectivo inicial Bs. (VES) *
            </label>
            <input
              id="opening_cash_bs"
              name="opening_cash_bs"
              type="number"
              step="0.01"
              min="0"
              required
              value={openingCashBs}
              onChange={(event) => {
                setOpeningCashBs(event.target.value);
                setConfirming(false);
                setClientError(null);
              }}
              disabled={isPending}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-medium text-slate-700"
              htmlFor="opening_rate_bcv_usd"
            >
              Tasa BCV aplicable (Bs./USD) *
            </label>
            <input
              id="opening_rate_bcv_usd"
              name="opening_rate_bcv_usd"
              type="number"
              step="any"
              min="0.0001"
              required
              placeholder="Ej. 50.00"
              value={openingRateBcvUsd}
              onChange={(event) => {
                setOpeningRateBcvUsd(event.target.value);
                setConfirming(false);
                setClientError(null);
              }}
              disabled={isPending}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 disabled:bg-slate-100"
            />
            {defaultBcvRate && defaultBcvRate > 0 ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Precargada con la última tasa BCV registrada ({formatAmount(defaultBcvRate)} Bs.).
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-amber-700">
                No hay tasa BCV registrada aún; ingresa la tasa de apertura manualmente.
              </p>
            )}
          </div>
        </div>

        {!confirming ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handlePrepareConfirm}
              disabled={isPending}
              className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Abrir caja
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
            <p className="text-xs font-semibold text-amber-900">
              Confirma los valores antes de abrir la sesión de caja
            </p>
            <div className="grid grid-cols-1 gap-2 text-xs text-amber-950 sm:grid-cols-3 font-mono">
              <div>
                Efectivo USD:{' '}
                <span className="font-semibold">${formatAmount(parsedUsd)}</span>
              </div>
              <div>
                Efectivo Bs.:{' '}
                <span className="font-semibold">{formatAmount(parsedBs)} Bs.</span>
              </div>
              <div>
                Tasa BCV:{' '}
                <span className="font-semibold">{formatAmount(parsedRate)} Bs./USD</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={isPending}
                className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {isPending ? 'Abriendo caja...' : 'Confirmar apertura'}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={isPending}
                className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Editar datos
              </button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
