import type { AppRole, InvitableTenantRole, TenantInvitation, TenantMember } from '@kora/db';
import type { BadgeVariant } from '@/components/ui';
import { matchesNormalizedQuery } from '@/lib/search/normalize-search';

export type MemberStatusFilter = 'all' | 'active' | 'inactive';
export type MemberRoleFilter = 'all' | AppRole;
export type EffectiveInvitationStatus =
  | 'pending'
  | 'accepted'
  | 'revoked'
  | 'rejected'
  | 'expired';
export type InvitationStatusFilter = 'all' | EffectiveInvitationStatus;

export interface RoleMetadata {
  value: AppRole;
  label: string;
  shortLabel: string;
  summary: string;
  description: string;
  badgeVariant: BadgeVariant;
  sortOrder: number;
}

export const TEAM_ROLE_META: Record<AppRole, RoleMetadata> = {
  owner: {
    value: 'owner',
    label: 'Propietario',
    shortLabel: 'Owner',
    summary: 'Propietario del negocio',
    description:
      'Control total del negocio, administración de administradores y transferencia de propiedad.',
    badgeVariant: 'info',
    sortOrder: 0,
  },
  admin: {
    value: 'admin',
    label: 'Administrador',
    shortLabel: 'Admin',
    summary: 'Administración operativa',
    description:
      'Gestión diaria del negocio, reportes, inventario y administración de cajeros y almacén.',
    badgeVariant: 'neutral',
    sortOrder: 1,
  },
  cajero: {
    value: 'cajero',
    label: 'Cajero',
    shortLabel: 'Cajero',
    summary: 'Operaciones de caja y ventas',
    description:
      'Apertura y cierre de caja, registro de ventas, cobros y atención comercial.',
    badgeVariant: 'success',
    sortOrder: 2,
  },
  almacen: {
    value: 'almacen',
    label: 'Almacén',
    shortLabel: 'Almacén',
    summary: 'Operaciones de inventario',
    description:
      'Control de productos, movimientos de stock, entradas, ajustes y proveedores.',
    badgeVariant: 'warning',
    sortOrder: 3,
  },
};

export const ALL_TEAM_ROLES: readonly AppRole[] = ['owner', 'admin', 'cajero', 'almacen'];

export const INVITATION_STATUS_META: Record<
  EffectiveInvitationStatus,
  { label: string; badgeVariant: BadgeVariant }
> = {
  pending: { label: 'Pendiente', badgeVariant: 'warning' },
  accepted: { label: 'Activado', badgeVariant: 'success' },
  revoked: { label: 'Revocado', badgeVariant: 'danger' },
  rejected: { label: 'Rechazado', badgeVariant: 'neutral' },
  expired: { label: 'Expirado', badgeVariant: 'neutral' },
};

export interface MemberActionPermissions {
  isSelf: boolean;
  isOwnerTarget: boolean;
  canEditRole: boolean;
  editableRoles: readonly InvitableTenantRole[];
  canToggleActive: boolean;
  canTransferOwnership: boolean;
  restrictionReason: string | null;
}

export const PASSWORD_RECOVERY_POLICY = {
  automatedEmailResetAvailable: false,
  headline: 'Restablecimiento por enlace seguro no habilitado aún',
  summary:
    'Por seguridad, Kora nunca muestra contraseñas ni permite que un administrador establezca contraseñas ajenas. La identidad del usuario es global entre negocios.',
  missingCapabilities: [
    'Proveedor SMTP transaccional configurado en Supabase Auth (actualmente el entorno opera sin envío de correos).',
    'Ruta de verificación y cambio de contraseña por enlace de recuperación (/auth/callback y actualización de contraseña con expiración) registrada en redirect_urls.',
    'Endpoint servidor auditado para disparar enlaces de recuperación verificando membresía activa y rate-limiting.',
  ],
} as const;

export function getInvitableRolesForActor(actorRole: AppRole): readonly InvitableTenantRole[] {
  if (actorRole === 'owner') {
    return ['cajero', 'almacen', 'admin'];
  }
  if (actorRole === 'admin') {
    return ['cajero', 'almacen'];
  }
  return [];
}

/**
 * Calcula los permisos de UI para operar sobre un miembro específico.
 * Espeja exactamente las reglas autoritativas de `apps/web/src/app/actions/members.ts`
 * y las funciones PostgreSQL (`update_tenant_member_role`, `set_tenant_member_active`,
 * `transfer_tenant_ownership`).
 */
export function getMemberActionPermissions(input: {
  actorRole: AppRole;
  actorUserId: string | null;
  target: Pick<TenantMember, 'user_id' | 'role' | 'is_active'>;
  canManage: boolean;
}): MemberActionPermissions {
  const { actorRole, actorUserId, target, canManage } = input;
  const isSelf = Boolean(actorUserId && target.user_id === actorUserId);
  const isOwnerTarget = target.role === 'owner';

  if (isSelf) {
    return {
      isSelf: true,
      isOwnerTarget,
      canEditRole: false,
      editableRoles: [],
      canToggleActive: false,
      canTransferOwnership: false,
      restrictionReason: 'No puedes modificar tu propio rol ni desactivar tu propia membresía.',
    };
  }

  if (isOwnerTarget) {
    return {
      isSelf: false,
      isOwnerTarget: true,
      canEditRole: false,
      editableRoles: [],
      canToggleActive: false,
      canTransferOwnership: false,
      restrictionReason: 'El propietario del negocio no puede ser editado ni desactivado.',
    };
  }

  if (!canManage) {
    return {
      isSelf: false,
      isOwnerTarget: false,
      canEditRole: false,
      editableRoles: [],
      canToggleActive: false,
      canTransferOwnership: false,
      restrictionReason:
        'La gestión de miembros requiere una suscripción activa del negocio.',
    };
  }

  if (actorRole === 'owner') {
    return {
      isSelf: false,
      isOwnerTarget: false,
      canEditRole: true,
      editableRoles: ['admin', 'cajero', 'almacen'],
      canToggleActive: true,
      canTransferOwnership: target.is_active,
      restrictionReason: null,
    };
  }

  if (actorRole === 'admin') {
    if (target.role === 'admin') {
      return {
        isSelf: false,
        isOwnerTarget: false,
        canEditRole: false,
        editableRoles: [],
        canToggleActive: false,
        canTransferOwnership: false,
        restrictionReason: 'Solo el propietario puede gestionar a otros administradores.',
      };
    }

    return {
      isSelf: false,
      isOwnerTarget: false,
      canEditRole: true,
      editableRoles: ['cajero', 'almacen'],
      canToggleActive: true,
      canTransferOwnership: false,
      restrictionReason: null,
    };
  }

  return {
    isSelf: false,
    isOwnerTarget: false,
    canEditRole: false,
    editableRoles: [],
    canToggleActive: false,
    canTransferOwnership: false,
    restrictionReason: 'Tu rol no tiene permisos para gestionar miembros.',
  };
}

export function getEffectiveInvitationStatus(
  invitation: Pick<TenantInvitation, 'status' | 'expires_at'>,
  nowMs: number = Date.now()
): EffectiveInvitationStatus {
  if (invitation.status === 'pending' && Date.parse(invitation.expires_at) <= nowMs) {
    return 'expired';
  }
  switch (invitation.status) {
    case 'pending':
    case 'accepted':
    case 'revoked':
    case 'rejected':
    case 'expired':
      return invitation.status;
    default:
      return 'expired';
  }
}

export function canRevokeInvitation(input: {
  actorRole: AppRole;
  canManage: boolean;
  invitation: Pick<TenantInvitation, 'status' | 'role' | 'expires_at'>;
  nowMs?: number;
}): boolean {
  if (!input.canManage) return false;
  const effectiveStatus = getEffectiveInvitationStatus(input.invitation, input.nowMs);
  if (effectiveStatus !== 'pending') return false;
  if (input.actorRole === 'owner') return true;
  if (input.actorRole === 'admin') {
    return input.invitation.role !== 'admin' && input.invitation.role !== 'owner';
  }
  return false;
}

export interface TeamMetrics {
  totalMembers: number;
  activeMembers: number;
  inactiveMembers: number;
  pendingInvitations: number;
  byRole: Record<AppRole, number>;
  activeByRole: Record<AppRole, number>;
}

export function computeTeamMetrics(
  members: readonly Pick<TenantMember, 'role' | 'is_active'>[],
  invitations: readonly Pick<TenantInvitation, 'status' | 'expires_at'>[],
  nowMs: number = Date.now()
): TeamMetrics {
  const byRole: Record<AppRole, number> = {
    owner: 0,
    admin: 0,
    cajero: 0,
    almacen: 0,
  };
  const activeByRole: Record<AppRole, number> = {
    owner: 0,
    admin: 0,
    cajero: 0,
    almacen: 0,
  };

  let activeMembers = 0;
  for (const member of members) {
    const role = member.role as AppRole;
    if (role in byRole) {
      byRole[role] += 1;
      if (member.is_active) {
        activeByRole[role] += 1;
      }
    }
    if (member.is_active) {
      activeMembers += 1;
    }
  }

  const pendingInvitations = invitations.filter(
    (inv) => getEffectiveInvitationStatus(inv, nowMs) === 'pending'
  ).length;

  return {
    totalMembers: members.length,
    activeMembers,
    inactiveMembers: members.length - activeMembers,
    pendingInvitations,
    byRole,
    activeByRole,
  };
}

export function getMemberDisplayName(
  member: Pick<TenantMember, 'full_name' | 'email'>
): string {
  const name = member.full_name?.trim();
  if (name) return name;
  const email = member.email?.trim();
  if (email) return email;
  return 'Usuario sin nombre';
}

export function getMemberInitials(
  fullName: string | null | undefined,
  email: string | null | undefined
): string {
  const cleanName = (fullName ?? '').trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = (email ?? '').trim();
  if (cleanEmail) {
    return cleanEmail.slice(0, 2).toUpperCase();
  }
  return 'US';
}

export function formatTeamDate(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const parsed = Date.parse(isoString);
  if (!Number.isFinite(parsed)) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Caracas',
  }).format(new Date(parsed));
}

export function formatTeamDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const parsed = Date.parse(isoString);
  if (!Number.isFinite(parsed)) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Caracas',
  }).format(new Date(parsed));
}

export function filterAndSortMembers(
  members: readonly TenantMember[],
  filters: {
    query: string;
    role: MemberRoleFilter;
    status: MemberStatusFilter;
  }
): TenantMember[] {
  const query = filters.query.trim();

  const filtered = members.filter((member) => {
    if (filters.status === 'active' && !member.is_active) return false;
    if (filters.status === 'inactive' && member.is_active) return false;
    if (filters.role !== 'all' && member.role !== filters.role) return false;

    if (query) {
      const roleMeta = TEAM_ROLE_META[member.role as AppRole];
      const haystack = [
        member.full_name,
        member.email,
        roleMeta?.label,
        roleMeta?.shortLabel,
      ]
        .filter(Boolean)
        .join(' ');
      if (!matchesNormalizedQuery(haystack, query)) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    const roleOrderA = TEAM_ROLE_META[a.role as AppRole]?.sortOrder ?? 99;
    const roleOrderB = TEAM_ROLE_META[b.role as AppRole]?.sortOrder ?? 99;
    if (roleOrderA !== roleOrderB) return roleOrderA - roleOrderB;
    return getMemberDisplayName(a).localeCompare(getMemberDisplayName(b), 'es', {
      sensitivity: 'base',
    });
  });
}

export function filterInvitations(
  invitations: readonly TenantInvitation[],
  filters: {
    query: string;
    role: MemberRoleFilter;
    status: InvitationStatusFilter;
  },
  nowMs: number = Date.now()
): TenantInvitation[] {
  const query = filters.query.trim();

  return invitations.filter((inv) => {
    const effectiveStatus = getEffectiveInvitationStatus(inv, nowMs);
    if (filters.status !== 'all' && effectiveStatus !== filters.status) return false;
    if (filters.role !== 'all' && inv.role !== filters.role) return false;
    if (query) {
      const roleMeta = TEAM_ROLE_META[inv.role as AppRole];
      const haystack = [inv.email, roleMeta?.label, roleMeta?.shortLabel]
        .filter(Boolean)
        .join(' ');
      if (!matchesNormalizedQuery(haystack, query)) {
        return false;
      }
    }
    return true;
  });
}
