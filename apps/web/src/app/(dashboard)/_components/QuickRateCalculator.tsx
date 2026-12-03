'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Calculator, X } from 'lucide-react';
import { formatExchangeRateLabel } from '@kora/domain';
import { cn } from '@/components/ui/cn';

export type QuickRate = {
  currency_code: string;
  rate_value: number;
  label?: string;
};

export default function QuickRateCalculator({
  rates,
}: {
  rates: QuickRate[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<string>(
    rates[0]?.currency_code || 'bcv_usd'
  );
  const [amount, setAmount] = useState<string>('1');
  const [direction, setDirection] = useState<'CURRENCY_TO_VES' | 'VES_TO_CURRENCY'>(
    'CURRENCY_TO_VES'
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  const closeCalculator = useCallback(() => {
    setIsOpen(false);
    requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, []);

  // Sincroniza modo popover (>= 768px) vs Bottom Sheet (< 768px)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileSheet(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Escape, clic exterior (escritorio), bloqueo de scroll (móvil) y foco inicial
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeCalculator();
      }
    };

    const onPointerDown = (event: MouseEvent) => {
      if (isMobileSheet) return;
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);

    const prevOverflow = document.body.style.overflow;
    if (isMobileSheet) {
      document.body.style.overflow = 'hidden';
    }

    const focusTimer = window.setTimeout(() => {
      if (isMobileSheet) {
        panelRef.current?.focus();
      } else {
        amountInputRef.current?.focus();
      }
    }, 30);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
      if (isMobileSheet) {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [isOpen, isMobileSheet, closeCalculator]);

  const activeRateObj = rates.find((r) => r.currency_code === selectedCurrency) || rates[0];
  const rateValue = activeRateObj ? Number(activeRateObj.rate_value) : 0;
  const activeLabel = activeRateObj
    ? activeRateObj.label || formatExchangeRateLabel(activeRateObj.currency_code)
    : formatExchangeRateLabel(selectedCurrency);

  const numAmount = parseFloat(amount) || 0;
  let converted = 0;
  if (rateValue > 0) {
    if (direction === 'CURRENCY_TO_VES') {
      converted = numAmount * rateValue;
    } else {
      converted = numAmount / rateValue;
    }
  }

  const previewRate =
    rates.find((r) => r.currency_code === 'bcv_usd') ||
    rates.find(
      (r) =>
        r.currency_code.toLowerCase().includes('usd') ||
        r.currency_code.toLowerCase().includes('bcv')
    ) ||
    rates[0];

  const previewLabel = previewRate
    ? previewRate.label || formatExchangeRateLabel(previewRate.currency_code)
    : null;

  const calculatorBody =
    rates.length > 0 ? (
      <div className="space-y-4">
        <div>
          <label
            htmlFor="kora-calc-currency"
            className="mb-1.5 block text-[11px] font-medium text-(--fg-secondary)"
          >
            Moneda de referencia
          </label>
          <select
            id="kora-calc-currency"
            value={activeRateObj?.currency_code ?? selectedCurrency}
            onChange={(e) => setSelectedCurrency(e.target.value)}
            className="h-11 md:h-9 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 text-base md:text-xs font-medium text-(--fg-primary) focus:border-(--focus-ring) focus:outline-none focus:ring-2 focus:ring-(--focus-ring-soft)"
          >
            {rates.map((r) => (
              <option key={r.currency_code} value={r.currency_code}>
                {r.label || formatExchangeRateLabel(r.currency_code)} —{' '}
                {Number(r.rate_value).toFixed(2)} Bs.
              </option>
            ))}
          </select>
        </div>

        <div>
          <div
            role="group"
            aria-label="Dirección de conversión"
            className="grid grid-cols-2 gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-1 text-xs"
          >
            <button
              type="button"
              onClick={() => setDirection('CURRENCY_TO_VES')}
              className={cn(
                'kora-pressable min-h-[38px] md:min-h-[30px] rounded-md px-2.5 py-1.5 text-center font-medium transition-colors',
                direction === 'CURRENCY_TO_VES'
                  ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                  : 'text-(--fg-secondary) hover:text-(--fg-primary)'
              )}
            >
              {activeLabel} a Bs.
            </button>
            <button
              type="button"
              onClick={() => setDirection('VES_TO_CURRENCY')}
              className={cn(
                'kora-pressable min-h-[38px] md:min-h-[30px] rounded-md px-2.5 py-1.5 text-center font-medium transition-colors',
                direction === 'VES_TO_CURRENCY'
                  ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                  : 'text-(--fg-secondary) hover:text-(--fg-primary)'
              )}
            >
              Bs. a {activeLabel}
            </button>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="kora-calc-amount"
              className="block text-[11px] font-medium text-(--fg-secondary)"
            >
              {direction === 'CURRENCY_TO_VES'
                ? `Monto en ${activeLabel}`
                : 'Monto en Bolívares (VES)'}
            </label>
            <button
              type="button"
              onClick={() =>
                setDirection((prev) =>
                  prev === 'CURRENCY_TO_VES' ? 'VES_TO_CURRENCY' : 'CURRENCY_TO_VES'
                )
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-(--fg-muted) hover:text-(--fg-primary) transition-colors"
            >
              <ArrowLeftRight className="size-3" />
              Invertir
            </button>
          </div>
          <input
            ref={amountInputRef}
            id="kora-calc-amount"
            type="number"
            inputMode="decimal"
            enterKeyHint="done"
            step="any"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="h-11 md:h-9 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 font-mono text-base md:text-sm font-semibold tabular-nums text-(--fg-primary) focus:border-(--focus-ring) focus:outline-none focus:ring-2 focus:ring-(--focus-ring-soft)"
          />
        </div>

        <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-3.5 text-center">
          <div className="text-[11px] font-medium text-(--fg-muted)">
            Equivalencia estimada
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-(--fg-primary)">
            {direction === 'CURRENCY_TO_VES'
              ? `${converted.toLocaleString('es-VE', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })} Bs.`
              : `${converted.toLocaleString('es-VE', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 4,
                })} ${activeLabel}`}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-(--fg-muted)">
            Tasa aplicada: {rateValue.toFixed(4)} Bs. / {activeLabel}
          </div>
        </div>
      </div>
    ) : (
      <div className="py-6 text-center text-xs text-(--fg-muted)">
        No hay tasas registradas para realizar cálculos.
      </div>
    );

  return (
    <div ref={rootRef} className="relative">
      <div className="flex items-center gap-1.5">
        {previewRate && previewLabel && (
          <div className="hidden md:flex items-center gap-1.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) px-2.5 py-1.5 text-xs select-none">
            <span className="font-medium text-(--fg-muted)">{previewLabel}</span>
            <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
              {Number(previewRate.rate_value).toFixed(2)} Bs.
            </span>
          </div>
        )}

        <button
          ref={triggerRef}
          type="button"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label="Abrir calculadora rápida de conversión"
          onClick={() => setIsOpen((prev) => !prev)}
          className={cn(
            'kora-pressable inline-flex h-9 md:h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium',
            isOpen
              ? 'border-transparent bg-(--bg-primary) text-(--fg-on-primary)'
              : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)'
          )}
        >
          <Calculator className="size-4 md:size-3.5 shrink-0" strokeWidth={1.85} />
          <span className="hidden sm:inline">Calculadora</span>
        </button>
      </div>

      {/* Escritorio (>= 768px): Popover anclado al trigger */}
      {isOpen && !isMobileSheet && (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={headingId}
          aria-label="Conversión rápida de moneda"
          className="absolute right-0 top-full z-50 mt-2 w-[336px] max-w-[calc(100vw-2rem)] origin-top-right rounded-xl border border-(--border-subtle) bg-(--bg-surface-elevated) p-4 text-(--fg-primary) shadow-(--shadow-floating) kora-animate-panel"
        >
          <div className="mb-3.5 flex items-center justify-between border-b border-(--border-subtle) pb-3">
            <div>
              <h4 id={headingId} className="text-sm font-semibold text-(--fg-primary)">
                Conversión rápida
              </h4>
              <p className="text-[11px] text-(--fg-muted)">
                Tasas operativas activas del negocio
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar calculadora"
              onClick={closeCalculator}
              className="kora-pressable inline-flex size-7 items-center justify-center rounded-lg text-(--fg-muted) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
            >
              <X className="size-4" />
            </button>
          </div>
          {calculatorBody}
        </div>
      )}

      {/* Móvil (< 768px): Bottom Sheet nativo con safe-areas y portal */}
      {isOpen &&
        isMobileSheet &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex flex-col justify-end"
            role="presentation"
          >
            <div
              className="fixed inset-0 bg-(--bg-overlay) backdrop-blur-[2px] kora-animate-fade"
              onClick={closeCalculator}
              aria-hidden="true"
            />
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={headingId}
              aria-label="Conversión rápida de moneda"
              tabIndex={-1}
              data-presentation="bottom-sheet"
              className="relative z-10 flex max-h-[85dvh] w-full flex-col rounded-t-2xl border-t border-(--border-subtle) bg-(--bg-surface-elevated) text-(--fg-primary) shadow-(--shadow-modal) kora-animate-sheet outline-none"
            >
              {/* Indicador de hoja inferior */}
              <div className="flex justify-center pt-2.5 pb-1" aria-hidden="true">
                <span className="h-1 w-10 rounded-full bg-(--border-strong)" />
              </div>

              <div className="flex items-center justify-between border-b border-(--border-subtle) px-4 pb-3 pt-1">
                <div>
                  <h4 id={headingId} className="text-sm font-semibold text-(--fg-primary)">
                    Conversión rápida
                  </h4>
                  <p className="text-[11px] text-(--fg-muted)">
                    Tasas operativas activas del negocio
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar calculadora"
                  onClick={closeCalculator}
                  className="kora-pressable inline-flex size-10 items-center justify-center rounded-lg text-(--fg-muted) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
                >
                  <X className="size-5" />
                </button>
              </div>

              <div className="overflow-y-auto px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                {calculatorBody}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
