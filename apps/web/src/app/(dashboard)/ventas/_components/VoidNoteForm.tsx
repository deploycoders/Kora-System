'use client';

import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react';
import { Ban } from 'lucide-react';
import { voidDeliveryNoteAction, type SalesActionState } from '@/app/actions/sales';
import { Button, Dialog, FormField, Input, notify } from '@/components/ui';

export default function VoidNoteForm({
  deliveryNoteId,
  correlativeNumber,
  triggerLabel = 'Anular',
  triggerVariant = 'ghost',
  triggerSize = 'sm',
}: {
  deliveryNoteId: string;
  correlativeNumber?: number;
  triggerLabel?: string;
  triggerVariant?: 'ghost' | 'secondary' | 'destructive';
  triggerSize?: 'sm' | 'md';
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [submitSeq, setSubmitSeq] = useState(0);
  const [state, formAction, isPending] = useActionState<SalesActionState, FormData>(
    async (_prevState, formData) => voidDeliveryNoteAction(_prevState, formData),
    {}
  );

  useEffect(() => {
    if (submitSeq === 0) return;
    if (state?.success) {
      notify.success(
        correlativeNumber
          ? `Nota #${correlativeNumber} anulada correctamente.`
          : 'Nota de entrega anulada.'
      );
      setReason('');
      setOpen(false);
    } else if (state?.error) {
      notify.error(state.error);
    }
  }, [submitSeq, state?.success, state?.error, correlativeNumber]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;
    const formData = new FormData();
    formData.set('delivery_note_id', deliveryNoteId);
    formData.set('void_reason', reason.trim());
    setSubmitSeq((n) => n + 1);
    startTransition(() => {
      formAction(formData);
    });
  };

  return (
    <>
      <Button
        variant={triggerVariant}
        size={triggerSize}
        onClick={() => setOpen(true)}
        className={
          triggerVariant === 'ghost'
            ? 'text-(--danger-fg) hover:bg-(--danger-bg) hover:text-(--danger-fg)'
            : undefined
        }
      >
        <Ban className="size-3.5 shrink-0" strokeWidth={1.85} />
        {triggerLabel}
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!isPending) setOpen(next);
        }}
        title={
          correlativeNumber
            ? `Anular nota de entrega #${correlativeNumber}`
            : 'Anular nota de entrega'
        }
        description="Esta operación revertirá el movimiento de inventario asociado en ventas y dejará el registro solo en bitácora. No se puede deshacer."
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

          <FormField
            label="Motivo de anulación"
            htmlFor={`void-reason-${deliveryNoteId}`}
            required
            hint="Mínimo 3 caracteres. Quedará guardado en el detalle de la nota."
          >
            <Input
              id={`void-reason-${deliveryNoteId}`}
              name="void_reason"
              required
              minLength={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ej. Error en producto facturado o devolución del cliente"
              disabled={isPending}
              autoFocus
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
              variant="destructive"
              size="md"
              loading={isPending}
              disabled={reason.trim().length < 3}
            >
              {isPending ? 'Anulando...' : 'Confirmar anulación'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
