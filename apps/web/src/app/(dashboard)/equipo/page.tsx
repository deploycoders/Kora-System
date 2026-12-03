import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getTenantInvitations, getTenantMembers } from '@kora/db';
import { computeTeamSeatQuota } from '@/lib/team/seat-quota';
import TeamManagementPanel from './_components/TeamManagementPanel';

export default async function EquipoPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Selecciona una empresa activa para gestionar su equipo.
      </div>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);

  const isManager = context.role === 'owner' || context.role === 'admin';
  if (!isManager) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        La gestión del equipo e invitaciones es exclusiva para los roles propietario (owner) y administrador (admin).
      </div>
    );
  }

  const [membersResult, invitationsResult] = await Promise.all([
    getTenantMembers(supabase, context.tenant.id),
    getTenantInvitations(supabase, context.tenant.id),
  ]);

  const members = membersResult.data ?? [];
  const invitations = invitationsResult.data ?? [];
  const seatQuota = computeTeamSeatQuota({
    members,
    invitations,
    subscription: context.subscription,
  });

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Equipo y códigos de activación</h2>
        <p className="mt-1 text-sm text-slate-500">
          Registra empleados por correo y rol generando códigos de activación personales de un solo uso sin envío de correos electrónicos.
        </p>
      </div>

      <TeamManagementPanel
        actorRole={context.role}
        canInvite={context.subscriptionActive}
        members={members}
        invitations={invitations}
        seatQuota={seatQuota}
      />
    </div>
  );
}
