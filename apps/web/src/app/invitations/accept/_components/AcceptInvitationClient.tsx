'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import {
  acceptTenantInvitationAction,
  rejectTenantInvitationAction,
  type MembersActionState,
} from '@/app/actions/members';
import type { TenantInvitation } from '@kora/db';

function RejectButton({ invitationId }: { invitationId: string }) {
  const [state, action, isPending] = useActionState<MembersActionState, FormData>(
    async (_prev, formData) => rejectTenantInvitationAction(_prev, formData),
    {}
  );
  return (
    <div className="inline-flex flex-col items-end">
      <form action={action}>
        <input type="hidden" name="invitation_id" value={invitationId} />
        <button
          type="submit"
          disabled={isPending}
          className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {isPending ? 'Rechazando...' : 'Rechazar'}
        </button>
      </form>
      {state?.error && <span className="mt-1 text-[11px] text-red-600">{state.error}</span>}
    </div>
  );
}

export default function AcceptInvitationClient({
  initialToken,
  userEmail,
  pendingInvitations,
}: {
  initialToken: string;
  userEmail: string;
  pendingInvitations: TenantInvitation[];
}) {
  const [acceptState, acceptAction, isAccepting] = useActionState<MembersActionState, FormData>(
    async (_prev, formData) => acceptTenantInvitationAction(_prev, formData),
    {}
  );

  return (
    <div className="mx-auto max-w-lg space-y-6 p-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Aceptar invitación</h1>
          <p className="mt-1 text-xs text-slate-500">
            Sesión actual: <span className="font-mono text-slate-700">{userEmail}</span>. Solo puedes aceptar invitaciones dirigidas a este correo confirmado.
          </p>
        </div>

        {acceptState?.error && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {acceptState.error}
          </div>
        )}

        {acceptState?.success && (
          <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 space-y-2">
            <p className="font-semibold">Invitación aceptada. Ya eres miembro del negocio.</p>
            <Link
              href="/select-tenant"
              className="inline-block rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Seleccionar empresa
            </Link>
          </div>
        )}

        <form action={acceptAction} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="invite_token">
              Código de invitación
            </label>
            <input
              id="invite_token"
              name="token"
              required
              defaultValue={initialToken}
              placeholder="Pega el código recibido"
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={isAccepting}
            className="w-full rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isAccepting ? 'Validando...' : 'Aceptar invitación'}
          </button>
        </form>
      </div>

      {pendingInvitations.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Tus invitaciones pendientes
          </h2>
          <ul className="space-y-2">
            {pendingInvitations.map((inv) => (
              <li
                key={inv.id}
                className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-medium text-slate-900">{inv.role}</span>
                  <span className="ml-2 text-slate-500">
                    vence {new Date(inv.expires_at).toLocaleDateString('es-VE')}
                  </span>
                </div>
                <RejectButton invitationId={inv.id} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
