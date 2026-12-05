'use client';

import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { registerDeliveryNoteRefundAction, type SalesActionState } from '@/app/actions/sales';
import {
  SQL_PAYMENT_METHOD_ALLOWED_CURRENCIES,
  SQL_PAYMENT_METHOD_CURRENCY,
  type SqlPaymentCurrency,
  type SqlPaymentMethod,
} from '@kora/db';
import { convertToUsd, roundMoney } from '@kora/domain';
import { Button, Dialog, FormField, Input, Select, cn, notify } from '@/components/ui';
import { PAYMENT_METHOD_OPTIONS, formatUsd } from '../_lib/sales-helpers';

export default function RegisterRefundDialog({
  deliveryNoteId,
  correlativeNumber,
  defaultBcvRate,
}: {
  deliveryNoteId: string;
  correlativeNumber: number;
  defaultBcvRate?: number;
}) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<SqlPaymentMethod>('cash_usd');
  const [currency, setCurrency] = useState<SqlPaymentCurrency>('USD');
  const [amount, setAmount] = useState('');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [reason, setReason] = useState('');
  const [submitSeq, setSubmitSeq] = useState(0);

  const [state, formAction, isPending] = useActionState<SalesActionState, FormData>(
    async (_prevState, formData) => registerDeliveryNoteRefundAction(_prevState, formData),
    {}
  );

  useEffect(() => {
    if (submitSeq === 0) return;
    if (state?.success) {
      notify.success(`Reembolso registrado en la nota #${correlativeNumber}.`);
      setAmount('');
      setReason('');
      setOpen(false);
    } else if (state?.error) {
      notify.error(state.error);
    }
  }, [submitSeq, state?.success, state?.error, correlativeNumber]);

  const allowedCurrencies = SQL_PAYMENT_METHOD_ALLOWED_CURRENCIES[method];
  const supportsMultiCurrency = allowedCurrencies.length > 1;
  const isBs = currency === 'BS';

  const parsedAmount = Number(amount);
  const parsedRate = Number(exchangeRate);
  const usdEquivalent =
    Number.isFinite(parsedAmount) && parsedAmount > 0 && Number.isFinite(parsedRate) && parsedRate > 0
      ? isBs
        ? convertToUsd(parsedAmount, parsedRate)
        : roundMoney(parsedAmount)
      : null;

  const handleMethodChange = (nextMethod: SqlPaymentMethod) => {
    setMethod(nextMethod);
    const nextCurrency = SQL_PAYMENT_METHOD_CURRENCY[nextMethod];
    setCurrency(nextCurrency);
    setExchangeRate(nextCurrency === 'BS' ? (defaultBcvRate ? String(defaultBcvRate) : '') : '1');
  };

  const handleCurrencyChange = (nextCurrency: SqlPaymentCurrency) => {
    setCurrency(nextCurrency);
    setExchangeRate(nextCurrency === 'BS' ? (defaultBcvRate ? String(defaultBcvRate) : '') : '1');
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;
    const formData = new FormData();
    formData.set('delivery_note_id', deliveryNoteId);
    formData.set('method', method);
    formData.set('currency', currency);
    formData.set('amount_original', amount);
    formData.set('exchange_rate_used', exchangeRate);
    formData.set('reason', reason.trim());
    setSubmitSeq((n) => n + 1);
    startTransition(() => {
      formAction(formData);
    });
  };

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <RotateCcw className="size-3.5" />
        Registrar reembolso
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!isPending) setOpen(next);
        }}
        title={`Registrar reembolso · Nota #${correlativeNumber}`}
        description="Registra manualmente una devolución realizada, vinculada a esta nota y a la sesión de caja activa."
        maxWidthClassName="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {state?.error && (
            <div
              role="alert"
              className="rounded-lg border border-(--danger-border) bg-(--danger-bg) px-3 py-2.5 text-xs text-(--danger-fg)"
            >
              {state.error}
            </div>
          )}

          <FormField label="Método de devolución" htmlFor="refund_method" required>
            <Select
              id="refund_method"
              value={method}
              onChange={(event) => handleMethodChange(event.target.value as SqlPaymentMethod)}
              disabled={isPending}
            >
              {PAYMENT_METHOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.allowedCurrencies.length > 1
                    ? `${opt.label} (${opt.allowedCurrencies.join(' / ')})`
                    : `${opt.label} (${opt.currency})`}
                </option>
              ))}
            </Select>
          </FormField>

          {supportsMultiCurrency && (
            <FormField
              label="Moneda de devolución"
              required
              hint="Indica en qué moneda se efectuó la devolución o reverso con tarjeta."
            >
              <div
                role="group"
                aria-label="Moneda de devolución con tarjeta"
                className="grid grid-cols-2 gap-1.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-1"
              >
                {allowedCurrencies.map((curr) => {
                  const active = currency === curr;
                  return (
                    <button
                      key={curr}
                      type="button"
                      aria-pressed={active}
                      disabled={isPending}
                      onClick={() => handleCurrencyChange(curr)}
                      className={cn(
                        'rounded-md py-1.5 font-mono text-xs font-semibold transition-colors',
                        active
                          ? 'bg-(--bg-primary) text-(--fg-on-primary) shadow-xs'
                          : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                      )}
                    >
                      {curr === 'BS' ? 'Bolívares (BS)' : 'Dólares (USD)'}
                    </button>
                  );
                })}
              </div>
            </FormField>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label={`Monto (${currency})`} htmlFor="refund_amount" required>
              <Input
                id="refund_amount"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                required
                placeholder="0.00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={isPending}
                className="font-mono tabular-nums"
              />
            </FormField>

            <FormField
              label={isBs ? 'Tasa (Bs./USD)' : 'Tasa (fija)'}
              htmlFor="refund_rate"
              required
            >
              <Input
                id="refund_rate"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                required
                readOnly={!isBs}
                value={exchangeRate}
                onChange={(event) => setExchangeRate(event.target.value)}
                disabled={isPending}
                className="font-mono tabular-nums"
              />
            </FormField>
          </div>

          {usdEquivalent !== null && (
            <div className="flex items-center justify-between rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle)/60 px-3 py-2 text-xs">
              <span className="text-(--fg-secondary)">Equivalente a devolver</span>
              <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                {formatUsd(usdEquivalent)} USD
              </span>
            </div>
          )}

          <FormField
            label="Motivo del reembolso"
            htmlFor="refund_reason"
            required
            hint="Mínimo 3 caracteres."
          >
            <Input
              id="refund_reason"
              required
              minLength={3}
              placeholder="Ej. Devolución por anulación de nota"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={isPending}
            />
          </FormField>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end pt-1">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={isPending}
              disabled={reason.trim().length < 3 || !amount || !exchangeRate}
            >
              {isPending ? 'Registrando...' : 'Confirmar reembolso'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
