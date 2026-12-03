'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import {
  createProductCategoryAction,
  deleteProductCategoryAction,
  updateProductCategoryAction,
  type InventoryActionState,
} from '@/app/actions/inventory';
import type { ProductCategoryRow } from '@kora/db';

function CategoryRowItem({ category }: { category: ProductCategoryRow }) {
  const [editing, setEditing] = useState(false);
  const [updateState, updateAction, isUpdating] = useActionState<InventoryActionState, FormData>(
    async (_prev, formData) => updateProductCategoryAction(_prev, formData),
    {}
  );
  const [deleteState, deleteAction, isDeleting] = useActionState<InventoryActionState, FormData>(
    async (_prev, formData) => deleteProductCategoryAction(_prev, formData),
    {}
  );

  useEffect(() => {
    if (updateState?.success) setEditing(false);
  }, [updateState?.success]);

  const error = updateState?.error || deleteState?.error;

  if (editing) {
    return (
      <li className="rounded border border-slate-200 bg-slate-50 p-3 space-y-2">
        <form action={updateAction} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input type="hidden" name="category_id" value={category.id} />
          <input
            name="name"
            required
            maxLength={80}
            defaultValue={category.name}
            className="sm:col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            name="description"
            defaultValue={category.description ?? ''}
            placeholder="Descripción (opcional)"
            className="sm:col-span-5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <div className="sm:col-span-3 flex gap-1.5">
            <button
              type="submit"
              disabled={isUpdating}
              className="rounded bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-slate-600"
            >
              Cancelar
            </button>
          </div>
        </form>
        {error && <p className="text-[11px] text-red-600">{error}</p>}
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2 text-xs">
      <div>
        <span className="font-medium text-slate-900">{category.name}</span>
        {category.description && (
          <span className="ml-2 text-slate-500">— {category.description}</span>
        )}
        {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
        >
          Editar
        </button>
        <form action={deleteAction}>
          <input type="hidden" name="category_id" value={category.id} />
          <button
            type="submit"
            disabled={isDeleting}
            className="rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            {isDeleting ? 'Eliminando...' : 'Eliminar'}
          </button>
        </form>
      </div>
    </li>
  );
}

export default function CategoryManager({
  categories,
}: {
  categories: ProductCategoryRow[];
}) {
  const [createState, createAction, isCreating] = useActionState<InventoryActionState, FormData>(
    async (_prev, formData) => createProductCategoryAction(_prev, formData),
    {}
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (createState?.success) {
      formRef.current?.reset();
    }
  }, [createState?.success]);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-4">
      <div className="border-b border-slate-100 pb-3">
        <h3 className="text-base font-semibold text-slate-900">Categorías de productos</h3>
        <p className="mt-1 text-xs text-slate-500">
          Organiza tu catálogo por categoría. No se pueden eliminar categorías que tengan productos asociados.
        </p>
      </div>

      {createState?.error && (
        <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {createState.error}
        </div>
      )}
      {createState?.success && (
        <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
          Categoría creada correctamente.
        </div>
      )}

      <form ref={formRef} action={createAction} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <input
          name="name"
          required
          maxLength={80}
          placeholder="Nueva categoría (ej. Bebidas)"
          className="sm:col-span-4 rounded border border-slate-300 px-3 py-2 text-xs"
        />
        <input
          name="description"
          placeholder="Descripción opcional"
          className="sm:col-span-6 rounded border border-slate-300 px-3 py-2 text-xs"
        />
        <button
          type="submit"
          disabled={isCreating}
          className="sm:col-span-2 rounded bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {isCreating ? 'Creando...' : 'Agregar'}
        </button>
      </form>

      {categories.length > 0 ? (
        <ul className="space-y-2">
          {categories.map((category) => (
            <CategoryRowItem key={category.id} category={category} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-500">Aún no hay categorías registradas en esta empresa.</p>
      )}
    </section>
  );
}
