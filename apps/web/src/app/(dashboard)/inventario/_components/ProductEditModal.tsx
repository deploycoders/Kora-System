'use client';

import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react';
import { updateProductAction, type InventoryActionState } from '@/app/actions/inventory';
import type { ProductCategoryRow, ProductRow } from '@kora/db';

export default function ProductEditButton({
  product,
  categories,
}: {
  product: ProductRow;
  categories: ProductCategoryRow[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [state, formAction, isPending] = useActionState<InventoryActionState, FormData>(
    async (_prev, formData) => updateProductAction(_prev, formData),
    {}
  );

  const [name, setName] = useState(product.name);
  const [sku, setSku] = useState(product.sku ?? '');
  const [unit, setUnit] = useState(product.unit);
  const [categoryId, setCategoryId] = useState(product.category_id ?? '');
  const [costUsd, setCostUsd] = useState(String(product.cost_usd));
  const [priceUsd, setPriceUsd] = useState(String(product.price_usd));
  const [minStockAlert, setMinStockAlert] = useState(String(product.min_stock_alert));
  const [quantityDecimals, setQuantityDecimals] = useState(String(product.quantity_decimals));
  const [submittedVersion, setSubmittedVersion] = useState(0);

  const openModal = () => {
    setName(product.name);
    setSku(product.sku ?? '');
    setUnit(product.unit);
    setCategoryId(product.category_id ?? '');
    setCostUsd(String(product.cost_usd));
    setPriceUsd(String(product.price_usd));
    setMinStockAlert(String(product.min_stock_alert));
    setQuantityDecimals(String(product.quantity_decimals));
    setIsOpen(true);
  };

  useEffect(() => {
    if (isOpen && submittedVersion > 0 && state?.success) {
      setIsOpen(false);
    }
  }, [isOpen, submittedVersion, state?.success]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;
    const formData = new FormData();
    formData.set('product_id', product.id);
    formData.set('name', name);
    formData.set('sku', sku);
    formData.set('unit', unit);
    formData.set('category_id', categoryId);
    formData.set('cost_usd', costUsd);
    formData.set('price_usd', priceUsd);
    formData.set('min_stock_alert', minStockAlert);
    formData.set('quantity_decimals', quantityDecimals);
    setSubmittedVersion((v) => v + 1);
    startTransition(() => {
      formAction(formData);
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
      >
        Editar
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`edit-product-title-${product.id}`}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h4
                  id={`edit-product-title-${product.id}`}
                  className="text-base font-semibold text-slate-900"
                >
                  Editar producto
                </h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  Stock actual:{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {product.stock_qty} {product.unit}
                  </span>{' '}
                  (solo modificable mediante movimientos de inventario).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                Cerrar
              </button>
            </div>

            {submittedVersion > 0 && state?.error && (
              <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {state.error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-name-${product.id}`}>
                  Nombre *
                </label>
                <input
                  id={`edit-name-${product.id}`}
                  name="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-cat-${product.id}`}>
                  Categoría
                </label>
                <select
                  id={`edit-cat-${product.id}`}
                  name="category_id"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="">Sin categoría</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-sku-${product.id}`}>
                  SKU
                </label>
                <input
                  id={`edit-sku-${product.id}`}
                  name="sku"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-unit-${product.id}`}>
                  Unidad *
                </label>
                <input
                  id={`edit-unit-${product.id}`}
                  name="unit"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-cost-${product.id}`}>
                  Costo USD *
                </label>
                <input
                  id={`edit-cost-${product.id}`}
                  name="cost_usd"
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={costUsd}
                  onChange={(e) => setCostUsd(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-price-${product.id}`}>
                  Precio USD *
                </label>
                <input
                  id={`edit-price-${product.id}`}
                  name="price_usd"
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-min-${product.id}`}>
                  Stock mínimo alerta
                </label>
                <input
                  id={`edit-min-${product.id}`}
                  name="min_stock_alert"
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={minStockAlert}
                  onChange={(e) => setMinStockAlert(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor={`edit-dec-${product.id}`}>
                  Decimales de cantidad (0-4)
                </label>
                <input
                  id={`edit-dec-${product.id}`}
                  name="quantity_decimals"
                  type="number"
                  min="0"
                  max="4"
                  required
                  value={quantityDecimals}
                  onChange={(e) => setQuantityDecimals(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isPending}
                  className="rounded border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isPending ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
