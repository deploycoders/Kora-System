import Link from 'next/link';
import { cookies } from 'next/headers';
import { ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getTenantInvitations, getTenantMembers } from '@kora/db';
import { computeTeamSeatQuota } from '@/lib/team/seat-quota';
import { Card, EmptyState, ErrorState } from '@/components/ui';
import TeamManagementPanel from './_components/TeamManagementPanel';

export default async function EquipoPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para gestionar los miembros del equipo y sus códigos de activación."
          action={
            <Link
              href="/select-tenant"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Seleccionar negocio
            </Link>
          }
        />
      </Card>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);

  const isManager = context.role === 'owner' || context.role === 'admin';
  if (!isManager) {
    return (
      <Card className="p-6">
        <EmptyState
          icon={<ShieldAlert className="size-4" />}
          title="Acceso reservado a administración"
          description="La gestión de miembros, roles y códigos de activación es exclusiva para los roles Propietario y Administrador."
        />
      </Card>
    );
  }

  const [membersResult, invitationsResult] = await Promise.all([
    getTenantMembers(supabase, context.tenant.id),
    getTenantInvitations(supabase, context.tenant.id),
  ]);

  if (membersResult.error) {
    return (
      <Card className="p-6">
        <ErrorState
          title="No pudimos cargar el equipo del negocio"
          description="Ocurrió un problema al consultar los miembros actuales. Recarga la página para reintentar."
          action={
            <Link
              href="/equipo"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Reintentar
            </Link>
          }
        />
      </Card>
    );
  }

  const members = membersResult.data ?? [];
  const invitations = invitationsResult.data ?? [];
  const seatQuota = computeTeamSeatQuota({
    members,
    invitations,
    subscription: context.subscription,
  });

  const readOnlyReason = !context.subscriptionActive
    ? 'La suscripción del negocio no está activa en este momento. Puedes consultar el equipo en modo solo lectura.'
    : null;

  return (
    <TeamManagementPanel
      actorRole={context.role}
      actorUserId={user.id}
      tenantName={context.tenant.name}
      canInvite={context.subscriptionActive}
      readOnlyReason={readOnlyReason}
      members={members}
      invitations={invitations}
      seatQuota={seatQuota}
    />
  );
}
