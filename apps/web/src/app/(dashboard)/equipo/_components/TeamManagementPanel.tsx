'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import {
  createTenantInvitationAction,
  revokeTenantInvitationAction,
  type MembersActionState,
} from '@/app/actions/members';
import type { AppRole, TenantInvitation, TenantMember } from '@kora/db';
import type { TeamSeatQuota } from '@/lib/team/seat-quota';

function RevokeInviteButton({ invitationId }: { invitationId: string }) {
  const [state, action, isPending] = useActionState<MembersActionState, FormData>(
    async (_prev, formData) => revokeTenantInvitationAction(_prev, formData),
    {}
  );
  return (
    <div className="inline-flex flex-col items-end">
      <form action={action}>
        <input type="hidden" name="invitation_id" value={invitationId} />
        <button
          type="submit"
          disabled={isPending}
          className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
        >
          {isPending ? 'Revocando...' : 'Revocar'}
        </button>
      </form>
      {state?.error && <span className="mt-1 text-[11px] text-red-600">{state.error}</span>}
    </div>
  );
}

export default function TeamManagementPanel({
  actorRole,
  canInvite,
  members,
  invitations,
  seatQuota,
}: {
  actorRole: AppRole;
  canInvite: boolean;
  members: TenantMember[];
  invitations: TenantInvitation[];
  seatQuota?: TeamSeatQuota;
}) {
  const [inviteState, inviteAction, isInviting] = useActionState<MembersActionState, FormData>(
    async (_prev, formData) => createTenantInvitationAction(_prev, formData),
    {}
  );
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const isSeatLimitReached = Boolean(seatQuota?.isAtLimit);
  const canGenerateCode = canInvite && !isSeatLimitReached;

  useEffect(() => {
    if (inviteState?.success) {
      formRef.current?.reset();
      setCopiedField(null);
    }
  }, [inviteState?.success]);

  const invitableRoles =
    actorRole === 'owner'
      ? [
          { value: 'cajero', label: 'Cajero' },
          { value: 'almacen', label: 'Almacén' },
          { value: 'admin', label: 'Administrador' },
        ]
      : [
          { value: 'cajero', label: 'Cajero' },
          { value: 'almacen', label: 'Almacén' },
        ];

  const createdInvitation = inviteState?.success ? inviteState.invitation : null;
  const activationCode = createdInvitation
    ? createdInvitation.activation_code || createdInvitation.invite_token
    : '';
  // El enlace público nunca incluye el código ni secretos en parámetros de consulta.
  const activationPath = '/activar-acceso';

  async function copyToClipboard(text: string, field: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
    } catch {
      setCopiedField(null);
    }
  }

  return (
    <div className="space-y-6">
      {seatQuota && seatQuota.maxUsers !== null && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Cupo de usuarios del plan{seatQuota.planName ? ` (${seatQuota.planName})` : ''}
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-900">
                {seatQuota.occupiedSeats} de {seatQuota.maxUsers}{' '}
                {seatQuota.maxUsers === 1 ? 'cupo ocupado' : 'cupos ocupados'}{' '}
                ·{' '}
                <span className={seatQuota.isAtLimit ? 'text-amber-700' : 'text-emerald-700'}>
                  {seatQuota.availableSeats}{' '}
                  {seatQuota.availableSeats === 1 ? 'cupo disponible' : 'cupos disponibles'}
                </span>
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                Miembros activos: {seatQuota.activeMembersCount} · Códigos pendientes vigentes: {seatQuota.pendingInvitationsCount}
              </div>
            </div>
            <span
              className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                seatQuota.isAtLimit
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              {seatQuota.isAtLimit ? 'Límite alcanzado' : 'Cupos disponibles'}
            </span>
          </div>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-semibold text-slate-900">
            Dar de alta empleado — Generar código de activación
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Genera un código aleatorio de un solo uso para que el empleado configure personalmente su nombre y contraseña en <span className="font-mono">/activar-acceso</span>. No se envían correos electrónicos ni se asignan contraseñas desde aquí.
          </p>
        </div>

        {!canInvite && (
          <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            La emisión de nuevos códigos de activación no está disponible mientras la suscripción del negocio no esté activa.
          </div>
        )}

        {canInvite && isSeatLimitReached && seatQuota && (
          <div className="rounded border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5">
            <p className="font-semibold">
              No es posible generar nuevos códigos de activación: límite de usuarios alcanzado ({seatQuota.occupiedSeats}/{seatQuota.maxUsers}).
            </p>
            <p>
              Tu plan actual permite hasta {seatQuota.maxUsers}{' '}
              {seatQuota.maxUsers === 1 ? 'usuario activo' : 'usuarios activos'} (incluyendo códigos pendientes vigentes). Para agregar a otro integrante puedes:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {seatQuota.pendingInvitationsCount > 0 && (
                <li>Revocar un código de activación pendiente en la tabla inferior para liberar su cupo,</li>
              )}
              <li>Desactivar un miembro existente para liberar un cupo, o</li>
              <li>Solicitar una mejora de plan al administrador de la plataforma para ampliar el límite de usuarios.</li>
            </ul>
          </div>
        )}

        {inviteState?.error && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {inviteState.error}
          </div>
        )}

        {createdInvitation && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 space-y-3">
            <div className="space-y-1">
              <p className="font-semibold">
                Código de activación generado para {createdInvitation.email} ({createdInvitation.role}).
              </p>
              <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                <strong>Aviso de seguridad:</strong> este código se muestra <strong>una sola vez</strong> y no se envía por correo electrónico. Entrégalo personalmente al empleado por un canal privado externo (por separado de la dirección de acceso) y <strong>no lo publiques</strong>.
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700">Código de activación personal (entregar por separado)</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(activationCode, 'code')}
                  className="rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                >
                  {copiedField === 'code' ? 'Copiado' : 'Copiar código'}
                </button>
              </div>
              <code className="block break-all rounded bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 border border-emerald-200">
                {activationCode}
              </code>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700">Página de activación (sin código en la URL)</span>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(
                      `${typeof window !== 'undefined' ? window.location.origin : ''}${activationPath}`,
                      'link'
                    )
                  }
                  className="rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100"
                >
                  {copiedField === 'link' ? 'Enlace copiado' : 'Copiar enlace'}
                </button>
              </div>
              <code className="block break-all rounded bg-white px-3 py-2 font-mono text-[11px] text-slate-900 border border-emerald-200">
                {activationPath}
              </code>
            </div>
          </div>
        )}

        <form ref={formRef} action={inviteAction} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="invite_email">
              Correo electrónico del empleado
            </label>
            <input
              id="invite_email"
              name="email"
              type="email"
              required
              disabled={!canGenerateCode || isInviting}
              placeholder="empleado@empresa.com"
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="invite_role">
              Rol asignado
            </label>
            <select
              id="invite_role"
              name="role"
              defaultValue="cajero"
              disabled={!canGenerateCode || isInviting}
              className="w-full rounded border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100"
            >
              {invitableRoles.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="expires_in_days">
              Vigencia (días)
            </label>
            <input
              id="expires_in_days"
              name="expires_in_days"
              type="number"
              min={1}
              max={30}
              defaultValue={7}
              disabled={!canGenerateCode || isInviting}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs disabled:bg-slate-100"
            />
          </div>
          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={!canGenerateCode || isInviting}
              className="w-full rounded bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {isInviting ? 'Generando...' : 'Generar código'}
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Códigos de activación emitidos ({invitations.length})
        </h3>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {invitations.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Correo</th>
                    <th className="px-4 py-3">Rol</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Vence</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invitations.map((inv) => {
                    const isExpired = inv.status === 'pending' && Date.parse(inv.expires_at) <= Date.now();
                    const effectiveStatus = isExpired ? 'expired' : inv.status;
                    return (
                      <tr key={inv.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">{inv.email}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{inv.role}</td>
                        <td className="px-4 py-3 font-mono">{effectiveStatus}</td>
                        <td className="px-4 py-3 font-mono text-slate-500">
                          {new Date(inv.expires_at).toLocaleDateString('es-VE')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {effectiveStatus === 'pending' &&
                          !(actorRole === 'admin' && inv.role === 'admin') ? (
                            <RevokeInviteButton invitationId={inv.id} />
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-slate-500">
              No hay códigos de activación emitidos.
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Miembros actuales ({members.length})
        </h3>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {members.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-4 py-3">Rol</th>
                    <th className="px-4 py-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((member) => (
                    <tr key={member.membership_id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {member.full_name || member.email || 'Usuario sin perfil'}
                        </div>
                        {member.email && <div className="text-[11px] text-slate-500">{member.email}</div>}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">{member.role}</td>
                      <td className="px-4 py-3">
                        <span className={member.is_active ? 'text-emerald-700' : 'text-slate-400'}>
                          {member.is_active ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-slate-500">
              No se encontraron miembros registrados.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
