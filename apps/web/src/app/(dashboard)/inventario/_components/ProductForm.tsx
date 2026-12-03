'use client';

import { useActionState, useEffect, useRef } from 'react';
import { createProductAction, type InventoryActionState } from '@/app/actions/inventory';
import type { ProductCategoryRow } from '@kora/db';

export default function ProductForm({
  categories = [],
}: {
  categories?: ProductCategoryRow[];
}) {
  const [state, formAction, isPending] = useActionState<InventoryActionState, FormData>(
    async (_prevState, formData) => createProductAction(_prevState, formData),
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
        <h3 className="text-base font-semibold text-slate-900">Registrar producto</h3>
        <p className="mt-1 text-xs text-slate-500">
          El stock inicial queda en cero. Las existencias se mueven con el kardex, no editando el catálogo.
        </p>
      </div>

      {state?.error && (
        <div className="mb-6 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {state.error}
        </div>
      )}
      {state?.success && (
        <div className="mb-6 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 font-medium">
          Producto creado correctamente.
        </div>
      )}

      <form ref={formRef} action={formAction} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="name">
            Nombre *
          </label>
          <input
            id="name"
            name="name"
            required
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="category_id">
            Categoría
          </label>
          <select
            id="category_id"
            name="category_id"
            defaultValue=""
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
          >
            <option value="">Sin categoría</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="sku">
            SKU
          </label>
          <input
            id="sku"
            name="sku"
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="unit">
            Unidad
          </label>
          <input
            id="unit"
            name="unit"
            defaultValue="und"
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="cost_usd">
            Costo USD
          </label>
          <input
            id="cost_usd"
            name="cost_usd"
            type="number"
            step="any"
            min="0"
            defaultValue="0"
            className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="price_usd">
            Precio USD
          </label>
          <input
            id="price_usd"
            name="price_usd"
            type="number"
            step="any"
            min="0"
            defaultValue="0"
            className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="min_stock_alert">
            Alerta de stock mínimo
          </label>
          <input
            id="min_stock_alert"
            name="min_stock_alert"
            type="number"
            step="any"
            min="0"
            defaultValue="0"
            className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="quantity_decimals">
            Decimales de cantidad
          </label>
          <input
            id="quantity_decimals"
            name="quantity_decimals"
            type="number"
            min="0"
            max="6"
            defaultValue="0"
            className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={isPending}
            className="px-4 py-2 rounded bg-slate-900 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isPending ? 'Guardando...' : 'Crear producto'}
          </button>
        </div>
      </form>
    </div>
  );
}
