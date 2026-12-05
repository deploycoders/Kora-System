'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Link2,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { AppRole, CreatedTenantInvitation, InvitableTenantRole } from '@kora/db';
import { createTenantInvitationAction } from '@/app/actions/members';
import { Badge, Button, Dialog, FormField, Input, notify } from '@/components/ui';
import type { TeamSeatQuota } from '@/lib/team/seat-quota';
import {
  TEAM_ROLE_META,
  formatTeamDate,
  getInvitableRolesForActor,
} from '../_lib/team-helpers';

const ACTIVATION_PATH = '/activar-acceso';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actorRole: AppRole;
  canInvite: boolean;
  seatQuota?: TeamSeatQuota;
}

export default function InviteMemberDialog({
  open,
  onOpenChange,
  actorRole,
  canInvite,
  seatQuota,
}: InviteMemberDialogProps) {
  const router = useRouter();
  const submittingRef = useRef(false);
  const invitableRoles = useMemo(() => getInvitableRolesForActor(actorRole), [actorRole]);

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InvitableTenantRole>('cajero');
  const [expiresInDays, setExpiresInDays] = useState('7');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [createdInvitation, setCreatedInvitation] =
    useState<CreatedTenantInvitation | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmail('');
    setRole(invitableRoles[0] ?? 'cajero');
    setExpiresInDays('7');
    setEmailError(null);
    setServerError(null);
    setCreatedInvitation(null);
    setCopiedField(null);
  }, [open, invitableRoles]);

  const isSeatLimitReached = Boolean(seatQuota?.isAtLimit);
  const canSubmit = canInvite && !isSeatLimitReached && !submitting;

  const activationCode = createdInvitation
    ? createdInvitation.activation_code || createdInvitation.invite_token
    : '';

  const copyToClipboard = async (text: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      notify.success(
        field === 'code'
          ? 'Código de activación copiado'
          : 'Enlace de activación copiado'
      );
    } catch {
      notify.error('No se pudo copiar al portapapeles. Cópialo manualmente.');
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || !canSubmit) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      setEmailError('Ingresa un correo electrónico válido.');
      return;
    }

    const parsedDays = Number.parseInt(expiresInDays.trim(), 10);
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 30) {
      setServerError('La vigencia debe ser un número entero entre 1 y 30 días.');
      return;
    }

    setEmailError(null);
    setServerError(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.set('email', trimmedEmail);
      formData.set('role', role);
      formData.set('expires_in_days', String(parsedDays));

      const result = await createTenantInvitationAction(null, formData);
      if (result.error || !result.invitation) {
        const message =
          result.error ?? 'No se pudo generar el código de activación.';
        setServerError(message);
        notify.error(message);
        return;
      }

      setCreatedInvitation(result.invitation);
      notify.success('Código de activación generado', {
        description: `Entrégalo personalmente a ${result.invitation.email}.`,
      });
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const showingReceipt = Boolean(createdInvitation);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && submitting) return;
        onOpenChange(nextOpen);
      }}
      closeOnEscape={!submitting && !showingReceipt}
      closeOnOverlayClick={!submitting && !showingReceipt}
      maxWidthClassName="max-w-xl"
      title={
        showingReceipt
          ? 'Código de activación listo'
          : 'Invitar miembro al equipo'
      }
      description={
        showingReceipt
          ? 'Guarda y entrega este código personal de un solo uso antes de cerrar esta ventana.'
          : 'Genera un código de activación de un solo uso para que el empleado configure su propia contraseña sin envío de correos.'
      }
      footer={
        showingReceipt ? (
          <Button
            type="button"
            variant="primary"
            onClick={() => onOpenChange(false)}
          >
            Entendido, ya guardé el código
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="invite-member-form"
              variant="primary"
              loading={submitting}
              disabled={!canSubmit}
            >
              <UserPlus className="size-3.5" />
              Generar código
            </Button>
          </>
        )
      }
    >
      {showingReceipt && createdInvitation ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--success-border) bg-(--success-bg) px-4 py-3 text-xs text-(--success-fg)">
            <div className="flex items-center gap-2 font-medium">
              <ShieldCheck className="size-4 shrink-0" />
              <span>
                Acceso preparado para{' '}
                <strong className="font-semibold">{createdInvitation.email}</strong>
              </span>
            </div>
            <Badge variant={TEAM_ROLE_META[createdInvitation.role].badgeVariant}>
              {TEAM_ROLE_META[createdInvitation.role].label}
            </Badge>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-3.5 py-3 text-xs leading-relaxed text-(--warning-fg)">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-semibold">Este código se muestra una sola vez</p>
              <p className="mt-0.5 text-(--fg-secondary)">
                Kora no envía correos electrónicos ni almacena el código en texto plano.
                Entrégalo por un canal privado y separado del enlace de acceso. Vence el{' '}
                <span className="font-medium text-(--fg-primary)">
                  {formatTeamDate(createdInvitation.expires_at)}
                </span>
                .
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-(--fg-secondary)">
                <KeyRound className="size-3.5 text-(--fg-muted)" />
                Código personal de activación
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => copyToClipboard(activationCode, 'code')}
              >
                {copiedField === 'code' ? (
                  <>
                    <Check className="size-3.5 text-(--success-fg)" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" />
                    Copiar código
                  </>
                )}
              </Button>
            </div>
            <code className="block break-all rounded-xl border border-(--border-strong) bg-(--bg-surface-subtle) px-3.5 py-3 font-mono text-xs font-semibold tracking-wide text-(--fg-primary) select-all">
              {activationCode}
            </code>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-(--fg-secondary)">
                <Link2 className="size-3.5 text-(--fg-muted)" />
                Página de activación (sin secretos en la URL)
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  copyToClipboard(
                    `${typeof window !== 'undefined' ? window.location.origin : ''}${ACTIVATION_PATH}`,
                    'link'
                  )
                }
              >
                {copiedField === 'link' ? (
                  <>
                    <Check className="size-3.5 text-(--success-fg)" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" />
                    Copiar enlace
                  </>
                )}
              </Button>
            </div>
            <code className="block break-all rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-3.5 py-2.5 font-mono text-xs text-(--fg-secondary) select-all">
              {ACTIVATION_PATH}
            </code>
          </div>
        </div>
      ) : (
        <form id="invite-member-form" onSubmit={handleSubmit} className="space-y-4">
          {seatQuota && seatQuota.maxUsers !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-3.5 py-2.5 text-xs">
              <span className="text-(--fg-secondary)">
                Cupos ocupados:{' '}
                <strong className="font-mono font-semibold text-(--fg-primary) tabular-nums">
                  {seatQuota.occupiedSeats}/{seatQuota.maxUsers}
                </strong>
                {seatQuota.planName ? ` · Plan ${seatQuota.planName}` : ''}
              </span>
              <Badge variant={seatQuota.isAtLimit ? 'warning' : 'success'}>
                {seatQuota.isAtLimit
                  ? 'Límite alcanzado'
                  : `${seatQuota.availableSeats} ${
                      seatQuota.availableSeats === 1 ? 'disponible' : 'disponibles'
                    }`}
              </Badge>
            </div>
          )}

          {!canInvite && (
            <div className="rounded-xl border border-(--warning-border) bg-(--warning-bg) px-3.5 py-3 text-xs text-(--warning-fg)">
              La emisión de códigos no está disponible mientras la suscripción del negocio no esté activa.
            </div>
          )}

          {canInvite && isSeatLimitReached && (
            <div className="rounded-xl border border-(--warning-border) bg-(--warning-bg) px-3.5 py-3 text-xs text-(--warning-fg)">
              Alcanzaste el límite de usuarios de tu plan. Revoca un código pendiente o desactiva un miembro inactivo para liberar cupo.
            </div>
          )}

          {serverError && (
            <div
              role="alert"
              className="rounded-xl border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs text-(--danger-fg)"
            >
              {serverError}
            </div>
          )}

          <FormField
            label="Correo electrónico del empleado"
            htmlFor="invite-member-email"
            required
            error={emailError ?? undefined}
            hint="El empleado deberá activar su acceso con este mismo correo."
          >
            <div className="relative">
              <Mail
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-(--fg-muted)"
              />
              <Input
                id="invite-member-email"
                type="email"
                autoComplete="email"
                placeholder="empleado@empresa.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError(null);
                }}
                hasError={Boolean(emailError)}
                disabled={!canSubmit}
                className="pl-9"
                required
              />
            </div>
          </FormField>

          <fieldset className="space-y-2" disabled={!canSubmit}>
            <legend className="text-xs font-medium text-(--fg-primary)">
              Rol a asignar <span className="text-(--danger-fg)">*</span>
            </legend>
            <div className="grid grid-cols-1 gap-2">
              {invitableRoles.map((roleOption) => {
                const meta = TEAM_ROLE_META[roleOption];
                const selected = role === roleOption;
                return (
                  <label
                    key={roleOption}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                      selected
                        ? 'border-(--border-strong) bg-(--bg-surface-subtle)'
                        : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong)'
                    } ${!canSubmit ? 'cursor-not-allowed opacity-60' : ''}`}
                  >
                    <input
                      type="radio"
                      name="invite-role-option"
                      value={roleOption}
                      checked={selected}
                      onChange={() => setRole(roleOption)}
                      className="mt-0.5 size-4 accent-(--bg-primary)"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-(--fg-primary)">
                          {meta.label}
                        </span>
                        <Badge variant={meta.badgeVariant}>{meta.summary}</Badge>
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
                Solo el propietario puede invitar nuevos administradores.
              </p>
            )}
          </fieldset>

          <FormField
            label="Vigencia del código (días)"
            htmlFor="invite-expires-days"
            hint="Entre 1 y 30 días. Los códigos pendientes ocupan un cupo hasta activarse o expirar."
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-24">
                <Input
                  id="invite-expires-days"
                  type="number"
                  min={1}
                  max={30}
                  value={expiresInDays}
                  onChange={(event) => setExpiresInDays(event.target.value)}
                  disabled={!canSubmit}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['3', '7', '15', '30'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => setExpiresInDays(preset)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      expiresInDays === preset
                        ? 'border-(--border-strong) bg-(--bg-primary) text-(--fg-on-primary)'
                        : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:border-(--border-strong) hover:text-(--fg-primary)'
                    } disabled:opacity-50`}
                  >
                    {preset} días
                  </button>
                ))}
              </div>
            </div>
          </FormField>
        </form>
      )}
    </Dialog>
  );
}
