'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { createDeliveryNoteAction, type SalesActionState } from '@/app/actions/sales';
import {
  SQL_PAYMENT_METHOD_CURRENCY,
  type CustomerRow,
  type ProductRow,
  type SqlPaymentMethod,
} from '@kora/db';
import { reconcileCanonicalPayments, roundMoney } from '@kora/domain';

const PAYMENT_METHOD_OPTIONS: ReadonlyArray<{
  value: SqlPaymentMethod;
  label: string;
}> = [
  { value: 'cash_usd', label: 'Efectivo USD' },
  { value: 'cash_bs', label: 'Efectivo Bs.' },
  { value: 'pago_movil', label: 'Pago móvil (Bs.)' },
  { value: 'transfer_bs', label: 'Transferencia Bs.' },
  { value: 'usdt', label: 'USDT' },
];

type ItemDraft = {
  id: number;
  productId: string;
  qty: string;
  unitPriceUsd: string;
};

type PaymentDraft = {
  id: number;
  method: SqlPaymentMethod;
  amount: string;
  exchangeRate: string;
  reference: string;
};

function createInitialItems(): ItemDraft[] {
  return [{ id: 1, productId: '', qty: '1', unitPriceUsd: '' }];
}

function createPaymentDraft(id: number, method: SqlPaymentMethod, defaultBcvRate?: number): PaymentDraft {
  const currency = SQL_PAYMENT_METHOD_CURRENCY[method];
  return {
    id,
    method,
    amount: '',
    exchangeRate: currency === 'BS' ? (defaultBcvRate ? String(defaultBcvRate) : '') : '1',
    reference: '',
  };
}

export default function DeliveryNoteForm({
  products,
  customers,
  defaultIva,
  defaultBcvRate,
}: {
  products: ProductRow[];
  customers: CustomerRow[];
  defaultIva: number;
  defaultBcvRate?: number;
}) {
  const [state, formAction, isPending] = useActionState<SalesActionState, FormData>(
    async (_prevState, formData) => createDeliveryNoteAction(_prevState, formData),
    {}
  );
  const formRef = useRef<HTMLFormElement>(null);
  const nextIdRef = useRef(10);

  const [ivaRate, setIvaRate] = useState(String(defaultIva));
  const [items, setItems] = useState<ItemDraft[]>(createInitialItems);
  const [payments, setPayments] = useState<PaymentDraft[]>(() => [
    createPaymentDraft(1, 'cash_usd', defaultBcvRate),
  ]);

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      setIvaRate(String(defaultIva));
      setItems(createInitialItems());
      setPayments([createPaymentDraft(1, 'cash_usd', defaultBcvRate)]);
    }
  }, [state?.success, defaultIva, defaultBcvRate]);

  const activeProducts = useMemo(
    () => products.filter((product) => product.is_active),
    [products]
  );

  const productPriceById = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of activeProducts) {
      map.set(product.id, Number(product.price_usd));
    }
    return map;
  }, [activeProducts]);

  // Vista previa informativa para el cajero; el servidor y PostgreSQL siempre recalculan el total autoritativo.
  const preview = useMemo(() => {
    let subtotalUsd = 0;
    for (const item of items) {
      if (!item.productId) continue;
      const qty = Number(item.qty);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const catalogPrice = productPriceById.get(item.productId);
      const customPrice = item.unitPriceUsd.trim() !== '' ? Number(item.unitPriceUsd) : undefined;
      const unitPrice =
        customPrice !== undefined && Number.isFinite(customPrice) && customPrice >= 0
          ? customPrice
          : catalogPrice;
      if (unitPrice === undefined || !Number.isFinite(unitPrice)) continue;
      subtotalUsd = roundMoney(subtotalUsd + roundMoney(qty * unitPrice));
    }

    const parsedIva = Number(ivaRate);
    const effectiveIva = Number.isFinite(parsedIva) && parsedIva >= 0 && parsedIva <= 100 ? parsedIva : 0;
    const ivaUsd = roundMoney(subtotalUsd * (effectiveIva / 100));
    const totalUsd = roundMoney(subtotalUsd + ivaUsd);

    const validPayments = [];
    for (const payment of payments) {
      const amount = Number(payment.amount);
      const currency = SQL_PAYMENT_METHOD_CURRENCY[payment.method];
      const rate =
        currency === 'BS'
          ? Number(payment.exchangeRate)
          : payment.exchangeRate.trim() !== ''
            ? Number(payment.exchangeRate)
            : 1;
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) {
        continue;
      }
      validPayments.push({
        method: payment.method,
        currency,
        amountOriginal: amount,
        exchangeRateUsed: rate,
        referenceCode: payment.reference.trim() || null,
      });
    }

    let reconciliation = null;
    if (validPayments.length > 0) {
      try {
        reconciliation = reconcileCanonicalPayments(totalUsd, validPayments);
      } catch {
        reconciliation = null;
      }
    }

    return { subtotalUsd, ivaUsd, totalUsd, reconciliation };
  }, [items, ivaRate, payments, productPriceById]);

  const addItemRow = () => {
    nextIdRef.current += 1;
    setItems((prev) => [...prev, { id: nextIdRef.current, productId: '', qty: '1', unitPriceUsd: '' }]);
  };

  const removeItemRow = (id: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((row) => row.id !== id) : prev));
  };

  const addPaymentRow = () => {
    nextIdRef.current += 1;
    setPayments((prev) => [...prev, createPaymentDraft(nextIdRef.current, 'pago_movil', defaultBcvRate)]);
  };

  const removePaymentRow = (id: number) => {
    setPayments((prev) => (prev.length > 1 ? prev.filter((row) => row.id !== id) : prev));
  };

  const updatePaymentMethod = (id: number, method: SqlPaymentMethod) => {
    const currency = SQL_PAYMENT_METHOD_CURRENCY[method];
    setPayments((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              method,
              exchangeRate:
                currency === 'BS' ? (defaultBcvRate ? String(defaultBcvRate) : '') : '1',
            }
          : row
      )
    );
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="border-b border-slate-100 pb-4 mb-6">
        <h3 className="text-base font-semibold text-slate-900">Nueva nota de entrega</h3>
        <p className="mt-1 text-xs text-slate-500">
          La emisión, el correlativo, el IVA, los pagos mixtos y el descuento de stock se validan y resuelven en el servidor y PostgreSQL.
        </p>
      </div>

      {state?.error && (
        <div className="mb-6 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {state.error}
        </div>
      )}
      {state?.success && (
        <div className="mb-6 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 font-medium">
          Nota de entrega emitida.
        </div>
      )}

      <form ref={formRef} action={formAction} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="customer_id">
              Cliente
            </label>
            <select
              id="customer_id"
              name="customer_id"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
              defaultValue=""
            >
              <option value="">Consumidor ocasional</option>
              {customers
                .filter((customer) => customer.is_active)
                .map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="iva_rate">
              IVA (%)
            </label>
            <input
              id="iva_rate"
              name="iva_rate"
              type="number"
              step="any"
              min="0"
              max="100"
              value={ivaRate}
              onChange={(event) => setIvaRate(event.target.value)}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>
        </div>

        <div className="rounded border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-700">Productos</p>
            <button
              type="button"
              onClick={addItemRow}
              className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              + Agregar producto
            </button>
          </div>
          {items.map((item, index) => (
            <div key={item.id} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select
                name="item_product_id"
                value={item.productId}
                onChange={(event) =>
                  setItems((prev) =>
                    prev.map((row) =>
                      row.id === item.id ? { ...row, productId: event.target.value } : row
                    )
                  )
                }
                className="sm:col-span-5 rounded border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Producto {index + 1}</option>
                {activeProducts.map((product) => (
                  <option key={`${product.id}-${item.id}`} value={product.id}>
                    {product.name} · ${Number(product.price_usd).toFixed(2)}
                  </option>
                ))}
              </select>
              <input
                name="item_qty"
                type="number"
                step="any"
                min="0"
                placeholder="Cantidad"
                value={item.qty}
                onChange={(event) =>
                  setItems((prev) =>
                    prev.map((row) =>
                      row.id === item.id ? { ...row, qty: event.target.value } : row
                    )
                  )
                }
                className="sm:col-span-3 rounded border border-slate-300 px-3 py-2 font-mono text-xs"
              />
              <input
                name="item_unit_price_usd"
                type="number"
                step="any"
                min="0"
                placeholder="Precio USD (opcional)"
                value={item.unitPriceUsd}
                onChange={(event) =>
                  setItems((prev) =>
                    prev.map((row) =>
                      row.id === item.id ? { ...row, unitPriceUsd: event.target.value } : row
                    )
                  )
                }
                className="sm:col-span-3 rounded border border-slate-300 px-3 py-2 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => removeItemRow(item.id)}
                disabled={items.length <= 1}
                className="sm:col-span-1 rounded border border-slate-200 px-2 py-2 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                Quitar
              </button>
            </div>
          ))}
        </div>

        <div className="rounded border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-700">Pagos (simple o mixto)</p>
              <p className="text-[11px] text-slate-500">
                Puedes combinar varios métodos y monedas para cubrir el total de la venta.
              </p>
            </div>
            <button
              type="button"
              onClick={addPaymentRow}
              className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              + Agregar método de pago
            </button>
          </div>

          {payments.map((payment) => {
            const currency = SQL_PAYMENT_METHOD_CURRENCY[payment.method];
            const isBs = currency === 'BS';
            return (
              <div
                key={payment.id}
                className="grid grid-cols-1 gap-2 rounded border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Método
                  </label>
                  <select
                    name="payment_method"
                    value={payment.method}
                    onChange={(event) =>
                      updatePaymentMethod(payment.id, event.target.value as SqlPaymentMethod)
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    {PAYMENT_METHOD_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Moneda
                  </label>
                  <input
                    name="payment_currency"
                    value={currency}
                    readOnly
                    className="w-full rounded border border-slate-200 bg-slate-100 px-2 py-2 text-center font-mono text-xs text-slate-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Monto ({currency})
                  </label>
                  <input
                    name="payment_amount"
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder="0.00"
                    value={payment.amount}
                    onChange={(event) =>
                      setPayments((prev) =>
                        prev.map((row) =>
                          row.id === payment.id ? { ...row, amount: event.target.value } : row
                        )
                      )
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tasa {isBs ? '(Bs/USD)' : '(fija)'}
                  </label>
                  <input
                    name="payment_exchange_rate"
                    type="number"
                    step="any"
                    min="0"
                    required={isBs}
                    readOnly={!isBs}
                    placeholder={isBs ? 'Ej. 50.00' : '1'}
                    value={payment.exchangeRate}
                    onChange={(event) =>
                      setPayments((prev) =>
                        prev.map((row) =>
                          row.id === payment.id
                            ? { ...row, exchangeRate: event.target.value }
                            : row
                        )
                      )
                    }
                    className={`w-full rounded border px-2.5 py-2 font-mono text-xs ${
                      isBs
                        ? 'border-slate-300 bg-white'
                        : 'border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Referencia (opcional)
                  </label>
                  <input
                    name="payment_reference"
                    type="text"
                    placeholder="Nro. referencia"
                    value={payment.reference}
                    onChange={(event) =>
                      setPayments((prev) =>
                        prev.map((row) =>
                          row.id === payment.id ? { ...row, reference: event.target.value } : row
                        )
                      )
                    }
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  />
                </div>

                <div className="sm:col-span-1 flex items-end">
                  <button
                    type="button"
                    onClick={() => removePaymentRow(payment.id)}
                    disabled={payments.length <= 1}
                    className="w-full rounded border border-slate-200 bg-white px-2 py-2 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Quitar
                  </button>
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
            <div className="flex flex-wrap gap-4 font-mono text-slate-700">
              <span>Subtotal: ${preview.subtotalUsd.toFixed(2)}</span>
              <span>IVA: ${preview.ivaUsd.toFixed(2)}</span>
              <span className="font-semibold text-slate-900">
                Total est.: ${preview.totalUsd.toFixed(2)}
              </span>
            </div>
            {preview.reconciliation && (
              <div className="font-mono text-xs">
                {!preview.reconciliation.isValidCombination ? (
                  <span className="text-red-600">
                    {preview.reconciliation.errorMessage}
                  </span>
                ) : !preview.reconciliation.isFullyPaid ? (
                  <span className="text-amber-700">
                    Pagado: ${preview.reconciliation.totalUsdPaid.toFixed(2)} · Faltan: $
                    {preview.reconciliation.remainingUsd.toFixed(2)}
                  </span>
                ) : preview.reconciliation.changeUsd > 0 ? (
                  <span className="text-emerald-700">
                    Pagado: ${preview.reconciliation.totalUsdPaid.toFixed(2)} · Vuelto: $
                    {preview.reconciliation.changeUsd.toFixed(2)}
                    {preview.reconciliation.changeCurrency === 'BS'
                      ? ` (${preview.reconciliation.changeAmountOriginal.toFixed(2)} BS)`
                      : ''}
                  </span>
                ) : (
                  <span className="text-emerald-700">
                    Pago exacto: ${preview.reconciliation.totalUsdPaid.toFixed(2)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="notes">
            Observaciones
          </label>
          <input
            id="notes"
            name="notes"
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
          />
        </div>

        <button
          type="submit"
          disabled={isPending || activeProducts.length === 0}
          className="px-4 py-2 rounded bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {isPending ? 'Emitiendo...' : 'Emitir nota'}
        </button>
      </form>
    </div>
  );
}
