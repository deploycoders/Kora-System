'use client';

import { useActionState } from 'react';
import { voidDeliveryNoteAction, type SalesActionState } from '@/app/actions/sales';

export default function VoidNoteForm({ deliveryNoteId }: { deliveryNoteId: string }) {
  const [state, formAction, isPending] = useActionState<SalesActionState, FormData>(
    async (_prevState, formData) => voidDeliveryNoteAction(_prevState, formData),
    {}
  );

  return (
    <form action={formAction} className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input type="hidden" name="delivery_note_id" value={deliveryNoteId} />
      <input
        name="void_reason"
        required
        placeholder="Motivo de anulación"
        className="rounded border border-slate-300 px-2 py-1 text-xs"
      />
      <button
        type="submit"
        disabled={isPending}
        className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 disabled:opacity-50"
      >
        {isPending ? 'Anulando...' : 'Anular'}
      </button>
      {state?.error && <span className="text-[11px] text-red-600">{state.error}</span>}
    </form>
  );
}
