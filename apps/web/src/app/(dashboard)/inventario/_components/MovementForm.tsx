'use client';

import { useActionState, useEffect, useRef } from 'react';
import { registerInventoryMovementAction, type InventoryActionState } from '@/app/actions/inventory';
import { MANUAL_INVENTORY_MOVEMENT_TYPES, type ProductRow } from '@kora/db';

const MOVEMENT_LABELS: Record<(typeof MANUAL_INVENTORY_MOVEMENT_TYPES)[number], string> = {
  purchase_in: 'Compra / entrada',
  internal_use: 'Consumo interno',
  waste: 'Merma',
  adjustment: 'Ajuste',
};

export default function MovementForm({ products }: { products: ProductRow[] }) {
  const [state, formAction, isPending] = useActionState<InventoryActionState, FormData>(
    async (_prevState, formData) => registerInventoryMovementAction(_prevState, formData),
    {}
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
    }
  }, [state?.success]);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="border-b border-slate-100 pb-4 mb-6">
        <h3 className="text-base font-semibold text-slate-900">Registrar movimiento</h3>
        <p className="mt-1 text-xs text-slate-500">
          Las salidas de venta y las reposiciones por anulación las genera la nota de entrega, no este formulario.
        </p>
      </div>

      {state?.error && (
        <div className="mb-6 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {state.error}
        </div>
      )}
      {state?.success && (
        <div className="mb-6 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 font-medium">
          Movimiento registrado. El stock del producto se actualizó en el servidor.
        </div>
      )}

      <form ref={formRef} action={formAction} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="product_id">
            Producto *
          </label>
          <select
            id="product_id"
            name="product_id"
            required
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
            defaultValue=""
          >
            <option value="" disabled>
              Selecciona un producto
            </option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name} · stock {product.stock_qty} {product.unit}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="movement_type">
            Tipo *
          </label>
          <select
            id="movement_type"
            name="movement_type"
            required
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
            defaultValue="purchase_in"
          >
            {MANUAL_INVENTORY_MOVEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {MOVEMENT_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="qty">
            Cantidad *
          </label>
          <input
            id="qty"
            name="qty"
            type="number"
            step="any"
            min="0.0001"
            required
            className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="unit_cost_usd">
            Costo unitario USD
          </label>
          <input
            id="unit_cost_usd"
            name="unit_cost_usd"
            type="number"
            step="any"
            min="0"
            className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="notes">
            Nota
          </label>
          <input
            id="notes"
            name="notes"
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={isPending || products.length === 0}
            className="px-4 py-2 rounded bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isPending ? 'Registrando...' : 'Registrar movimiento'}
          </button>
        </div>
      </form>
    </div>
  );
}
