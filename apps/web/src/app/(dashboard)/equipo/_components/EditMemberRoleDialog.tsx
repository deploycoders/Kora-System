'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Shield } from 'lucide-react';
import type { AppRole, InvitableTenantRole, TenantMember } from '@kora/db';
import { updateTenantMemberRoleAction } from '@/app/actions/members';
import { Badge, Button, Dialog, notify } from '@/components/ui';
import {
  TEAM_ROLE_META,
  getMemberDisplayName,
  getMemberInitials,
} from '../_lib/team-helpers';

interface EditMemberRoleDialogProps {
  member: TenantMember | null;
  editableRoles: readonly InvitableTenantRole[];
  actorRole: AppRole;
  onClose: () => void;
}

export default function EditMemberRoleDialog({
  member,
  editableRoles,
  actorRole,
  onClose,
}: EditMemberRoleDialogProps) {
  const router = useRouter();
  const submittingRef = useRef(false);
  const [selectedRole, setSelectedRole] = useState<InvitableTenantRole>('cajero');
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const memberId = member?.membership_id ?? null;
  const memberRole = member?.role ?? null;

  useEffect(() => {
    if (!memberId || !memberRole) return;
    const current = memberRole as InvitableTenantRole;
    setSelectedRole(editableRoles.includes(current) ? current : (editableRoles[0] ?? 'cajero'));
    setServerError(null);
    // Solo reinicializar al cambiar el miembro seleccionado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId, memberRole]);

  const isUnchanged = Boolean(member && selectedRole === member.role);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!member || submittingRef.current || isUnchanged) return;

    setServerError(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.set('membership_id', member.membership_id);
      formData.set('role', selectedRole);

      const result = await updateTenantMemberRoleAction(null, formData);
      if (result.error) {
        setServerError(result.error);
        notify.error(result.error);
        return;
      }

      const displayName = getMemberDisplayName(member);
      const roleLabel = TEAM_ROLE_META[selectedRole].label;
      notify.success('Rol actualizado', {
        description: `${displayName} ahora tiene el rol de ${roleLabel}.`,
      });
      onClose();
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!member) return null;

  const displayName = getMemberDisplayName(member);
  const initials = getMemberInitials(member.full_name, member.email);
  const currentRoleMeta = TEAM_ROLE_META[member.role as AppRole];

  return (
    <Dialog
      open={Boolean(member)}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
      closeOnEscape={!submitting}
      closeOnOverlayClick={!submitting}
      title="Cambiar rol del miembro"
      description="El cambio aplica inmediatamente sobre los permisos de este negocio y queda registrado en la bitácora."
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
            type="submit"
            form="edit-member-role-form"
            variant="primary"
            loading={submitting}
            disabled={isUnchanged || editableRoles.length === 0}
          >
            <Shield className="size-3.5" />
            Guardar rol
          </Button>
        </>
      }
    >
      <form id="edit-member-role-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-3.5">
          <div
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full border border-(--border-strong) bg-(--bg-surface) text-xs font-semibold text-(--fg-primary)"
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-(--fg-primary)">
                {displayName}
              </p>
              <Badge variant={currentRoleMeta.badgeVariant}>
                Actual: {currentRoleMeta.label}
              </Badge>
            </div>
            {member.email && (
              <p className="truncate text-xs text-(--fg-secondary)">{member.email}</p>
            )}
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

        <fieldset className="space-y-2" disabled={submitting}>
          <legend className="text-xs font-medium text-(--fg-primary)">
            Selecciona el nuevo rol
          </legend>
          <div className="space-y-2">
            {editableRoles.map((roleOption) => {
              const meta = TEAM_ROLE_META[roleOption];
              const isSelected = selectedRole === roleOption;
              const isCurrent = member.role === roleOption;
              return (
                <label
                  key={roleOption}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                    isSelected
                      ? 'border-(--border-strong) bg-(--bg-surface-subtle)'
                      : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong)'
                  }`}
                >
                  <input
                    type="radio"
                    name="member-new-role"
                    value={roleOption}
                    checked={isSelected}
                    onChange={() => setSelectedRole(roleOption)}
                    className="mt-0.5 size-4 accent-(--bg-primary)"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-(--fg-primary)">
                        {meta.label}
                      </span>
                      <Badge variant={meta.badgeVariant}>{meta.summary}</Badge>
                      {isCurrent && (
                        <span className="text-[11px] font-medium text-(--fg-muted)">
                          (Rol actual)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-(--fg-secondary)">
                      {meta.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>

          {actorRole === 'admin' && (
            <p className="text-[11px] text-(--fg-muted)">
              Como administrador puedes reasignar roles operativos entre Cajero y Almacén.
            </p>
          )}
        </fieldset>
      </form>
    </Dialog>
  );
}
