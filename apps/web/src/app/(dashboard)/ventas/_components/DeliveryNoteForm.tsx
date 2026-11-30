'use client';

import { useActionState, useEffect, useRef } from 'react';
import { createDeliveryNoteAction, type SalesActionState } from '@/app/actions/sales';
import type { CustomerRow, ProductRow } from '@kora/db';

const PAYMENT_METHODS = [
  { value: 'CASH_USD', label: 'Efectivo USD' },
  { value: 'CASH_VES', label: 'Efectivo Bs.' },
  { value: 'PAGO_MOVIL', label: 'Pago móvil' },
  { value: 'TRANSFER_VES', label: 'Transferencia Bs.' },
  { value: 'USDT_BINANCE', label: 'USDT' },
] as const;

export default function DeliveryNoteForm({
  products,
  customers,
  defaultIva,
}: {
  products: ProductRow[];
  customers: CustomerRow[];
  defaultIva: number;
}) {
  const [state, formAction, isPending] = useActionState<SalesActionState, FormData>(
    async (_prevState, formData) => createDeliveryNoteAction(_prevState, formData),
    {}
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
    }
  }, [state?.success]);

  const activeProducts = products.filter((product) => product.is_active);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="border-b border-slate-100 pb-4 mb-6">
        <h3 className="text-base font-semibold text-slate-900">Nueva nota de entrega</h3>
        <p className="mt-1 text-xs text-slate-500">
          La emisión, el correlativo, el IVA y el descuento de stock se resuelven en PostgreSQL.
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

      <form ref={formRef} action={formAction} className="space-y-4">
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
              IVA
            </label>
            <input
              id="iva_rate"
              name="iva_rate"
              type="number"
              step="any"
              min="0"
              defaultValue={defaultIva}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>
        </div>

        <div className="rounded border border-slate-200 p-4 space-y-3">
          <p className="text-xs font-semibold text-slate-700">Líneas</p>
          {[0, 1, 2].map((index) => (
            <div key={index} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                name="item_product_id"
                className="rounded border border-slate-300 px-3 py-2 text-xs"
                defaultValue=""
              >
                <option value="">Producto {index + 1}</option>
                {activeProducts.map((product) => (
                  <option key={`${product.id}-${index}`} value={product.id}>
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
                className="rounded border border-slate-300 px-3 py-2 font-mono text-xs"
              />
              <input
                name="item_unit_price_usd"
                type="number"
                step="any"
                min="0"
                placeholder="Precio USD (opcional)"
                className="rounded border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="payment_method">
              Método de pago
            </label>
            <select
              id="payment_method"
              name="payment_method"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
              defaultValue=""
            >
              <option value="">Sin pago ahora</option>
              {PAYMENT_METHODS.map((method) => (
                <option key={method.value} value={method.value}>
                  {method.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="payment_currency">
              Moneda
            </label>
            <input
              id="payment_currency"
              name="payment_currency"
              defaultValue="USD"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="payment_amount">
              Monto original
            </label>
            <input
              id="payment_amount"
              name="payment_amount"
              type="number"
              step="any"
              min="0"
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="payment_exchange_rate">
              Tasa usada
            </label>
            <input
              id="payment_exchange_rate"
              name="payment_exchange_rate"
              type="number"
              step="any"
              min="0"
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
            />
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
