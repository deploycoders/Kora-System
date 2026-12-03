import type { TenantInvitation, TenantMember, TenantSubscription } from '@kora/db';

export type TeamSeatQuota = {
  maxUsers: number | null;
  activeMembersCount: number;
  pendingInvitationsCount: number;
  occupiedSeats: number;
  availableSeats: number | null;
  isAtLimit: boolean;
  planName: string | null;
};

/**
 * Calcula los cupos de usuarios utilizados vs disponibles del plan del negocio
 * (DEF-QA-09), replicando la regla exacta de `public.create_tenant_invitation` (00014):
 * los cupos comprometidos son `miembros activos + invitaciones pendientes vigentes`.
 * La validación autoritativa permanece siempre en PostgreSQL.
 */
export function computeTeamSeatQuota(input: {
  members: readonly Pick<TenantMember, 'is_active'>[];
  invitations: readonly Pick<TenantInvitation, 'status' | 'expires_at'>[];
  subscription: Pick<TenantSubscription, 'max_users_snapshot' | 'plan_name_snapshot'> | null;
  nowMs?: number;
}): TeamSeatQuota {
  const nowMs = input.nowMs ?? Date.now();
  const activeMembersCount = input.members.filter((m) => m.is_active).length;
  const pendingInvitationsCount = input.invitations.filter(
    (inv) => inv.status === 'pending' && Date.parse(inv.expires_at) > nowMs
  ).length;
  const occupiedSeats = activeMembersCount + pendingInvitationsCount;

  const rawMax = input.subscription?.max_users_snapshot;
  const maxUsers =
    typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax > 0 ? Math.trunc(rawMax) : null;

  const availableSeats =
    maxUsers !== null ? Math.max(0, maxUsers - occupiedSeats) : null;

  return {
    maxUsers,
    activeMembersCount,
    pendingInvitationsCount,
    occupiedSeats,
    availableSeats,
    isAtLimit: maxUsers !== null && occupiedSeats >= maxUsers,
    planName: input.subscription?.plan_name_snapshot ?? null,
  };
}
