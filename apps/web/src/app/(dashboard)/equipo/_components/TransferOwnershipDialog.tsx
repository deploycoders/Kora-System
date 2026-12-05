'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowRightLeft } from 'lucide-react';
import type { TenantMember } from '@kora/db';
import { transferTenantOwnershipAction } from '@/app/actions/members';
import { Button, Checkbox, Dialog, notify } from '@/components/ui';
import { getMemberDisplayName } from '../_lib/team-helpers';

interface TransferOwnershipDialogProps {
  member: TenantMember | null;
  tenantName?: string | null;
  onClose: () => void;
}

export default function TransferOwnershipDialog({
  member,
  tenantName,
  onClose,
}: TransferOwnershipDialogProps) {
  const router = useRouter();
  const submittingRef = useRef(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!member) return;
    setAcknowledged(false);
    setServerError(null);
  }, [member]);

  if (!member) return null;

  const displayName = getMemberDisplayName(member);

  const handleTransfer = async () => {
    if (submittingRef.current || !acknowledged) return;
    setServerError(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.set('user_id', member.user_id);

      const result = await transferTenantOwnershipAction(null, formData);
      if (result.error) {
        setServerError(result.error);
        notify.error(result.error);
        return;
      }

      notify.success('Propiedad transferida', {
        description: `${displayName} es ahora el propietario${tenantName ? ` de ${tenantName}` : ''}. Tu cuenta pasó a rol Administrador.`,
      });
      onClose();
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={Boolean(member)}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
      closeOnEscape={!submitting}
      closeOnOverlayClick={!submitting}
      title="Transferir propiedad del negocio"
      description="Esta acción cambia inmediatamente quién es el propietario titular de este negocio."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={submitting}
            disabled={!acknowledged}
            onClick={handleTransfer}
          >
            <ArrowRightLeft className="size-3.5" />
            Confirmar transferencia
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-(--warning-border) bg-(--warning-bg) p-4 text-xs leading-relaxed text-(--warning-fg)">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">
              {displayName} pasará a ser el nuevo Propietario
              {tenantName ? ` de ${tenantName}` : ''}.
            </p>
            <p className="text-(--fg-secondary)">
              Tu cuenta conservará acceso como <strong>Administrador</strong>, pero ya no
              podrás gestionar otros administradores ni revertir esta transferencia por tu
              cuenta.
            </p>
          </div>
        </div>

        {serverError && (
          <div
            role="alert"
            className="rounded-xl border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs text-(--danger-fg)"
          >
            {serverError}
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-3.5 text-xs text-(--fg-primary)">
          <Checkbox
            checked={acknowledged}
            disabled={submitting}
            onChange={(event) => setAcknowledged(event.target.checked)}
            className="mt-0.5"
          />
          <span className="leading-relaxed">
            Confirmo que deseo transferir la propiedad del negocio a{' '}
            <strong>{displayName}</strong>
            {member.email ? ` (${member.email})` : ''} y cambiar mi rol actual a
            Administrador.
          </span>
        </label>
      </div>
    </Dialog>
  );
}
