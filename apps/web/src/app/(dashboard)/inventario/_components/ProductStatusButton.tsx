'use client';

import { useActionState } from 'react';
import { setProductActiveAction, type InventoryActionState } from '@/app/actions/inventory';

export default function ProductStatusButton({
  productId,
  isActive,
}: {
  productId: string;
  isActive: boolean;
}) {
  const [state, formAction, isPending] = useActionState<InventoryActionState, FormData>(
    async (_prevState, formData) => setProductActiveAction(_prevState, formData),
    {}
  );

  return (
    <form action={formAction}>
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="is_active" value={isActive ? 'false' : 'true'} />
      <button
        type="submit"
        disabled={isPending}
        className="text-xs font-medium text-slate-600 underline disabled:opacity-50"
      >
        {isPending ? '...' : isActive ? 'Desactivar' : 'Activar'}
      </button>
      {state?.error && <p className="mt-1 text-[11px] text-red-600">{state.error}</p>}
    </form>
  );
}
