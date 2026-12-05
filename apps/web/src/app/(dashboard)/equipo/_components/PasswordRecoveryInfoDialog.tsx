'use client';

import Link from 'next/link';
import { Info, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { TenantMember } from '@kora/db';
import { Badge, Button, Dialog } from '@/components/ui';
import {
  PASSWORD_RECOVERY_POLICY,
  getMemberDisplayName,
} from '../_lib/team-helpers';

interface PasswordRecoveryInfoDialogProps {
  member: TenantMember | null;
  isSelf: boolean;
  onClose: () => void;
}

export default function PasswordRecoveryInfoDialog({
  member,
  isSelf,
  onClose,
}: PasswordRecoveryInfoDialogProps) {
  if (!member) return null;

  const displayName = getMemberDisplayName(member);

  return (
    <Dialog
      open={Boolean(member)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClassName="max-w-lg"
      title="Restablecimiento de contraseña"
      description={`Política de seguridad y estado de recuperación para ${displayName}.`}
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          {isSelf && (
            <Link
              href="/perfil"
              className="kora-pressable inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary) hover:bg-(--bg-primary-hover)"
            >
              <KeyRound className="size-3.5" />
              Cambiar mi contraseña en Perfil
            </Link>
          )}
          <Button type="button" variant="secondary" onClick={onClose}>
            Entendido
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-4">
          <div
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-(--border-subtle) bg-(--bg-surface) text-(--fg-primary)"
          >
            <Lock className="size-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-(--fg-primary)">
                {PASSWORD_RECOVERY_POLICY.headline}
              </p>
              <Badge variant="warning">No configurado</Badge>
            </div>
            <p className="text-xs leading-relaxed text-(--fg-secondary)">
              {PASSWORD_RECOVERY_POLICY.summary}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-(--fg-primary)">
            <Info className="size-3.5 text-(--fg-muted)" />
            Qué se requiere para habilitar recuperación por enlace seguro
          </div>
          <ul className="space-y-2 text-xs leading-relaxed text-(--fg-secondary)">
            {PASSWORD_RECOVERY_POLICY.missingCapabilities.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-(--fg-muted)"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-(--info-border) bg-(--info-bg) p-3.5 text-xs leading-relaxed text-(--info-fg)">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-1 text-(--fg-secondary)">
            <p className="font-semibold text-(--info-fg)">Opciones seguras disponibles hoy</p>
            <p>
              Si el miembro aún tiene acceso a su cuenta, puede actualizar su contraseña
              personalmente desde <strong className="text-(--fg-primary)">Mi perfil</strong>.
              Si existe sospecha de compromiso de cuenta, revoca inmediatamente su acceso a
              este negocio desde el menú de acciones.
            </p>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
