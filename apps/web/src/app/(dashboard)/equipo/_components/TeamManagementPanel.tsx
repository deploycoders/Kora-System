'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRightLeft,
  Calendar,
  Eye,
  KeyRound,
  Mail,
  MoreHorizontal,
  Power,
  Shield,
  ShieldAlert,
  Ticket,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AppRole, TenantInvitation, TenantMember } from '@kora/db';
import {
  revokeTenantInvitationAction,
  setTenantMemberActiveAction,
} from '@/app/actions/members';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DropdownMenu,
  EmptyState,
  SearchBox,
  Select,
  Tooltip,
  notify,
} from '@/components/ui';
import type { TeamSeatQuota } from '@/lib/team/seat-quota';
import {
  ALL_TEAM_ROLES,
  INVITATION_STATUS_META,
  TEAM_ROLE_META,
  canRevokeInvitation,
  computeTeamMetrics,
  filterAndSortMembers,
  filterInvitations,
  formatTeamDate,
  getEffectiveInvitationStatus,
  getMemberActionPermissions,
  getMemberDisplayName,
  getMemberInitials,
  type InvitationStatusFilter,
  type MemberRoleFilter,
  type MemberStatusFilter,
} from '../_lib/team-helpers';
import EditMemberRoleDialog from './EditMemberRoleDialog';
import InviteMemberDialog from './InviteMemberDialog';
import MemberDetailDialog from './MemberDetailDialog';
import PasswordRecoveryInfoDialog from './PasswordRecoveryInfoDialog';
import TransferOwnershipDialog from './TransferOwnershipDialog';

type ActiveTab = 'members' | 'invitations';

export interface TeamManagementPanelProps {
  actorRole: AppRole;
  actorUserId?: string | null;
  tenantName?: string | null;
  canInvite: boolean;
  readOnlyReason?: string | null;
  members: TenantMember[];
  invitations: TenantInvitation[];
  seatQuota?: TeamSeatQuota;
}

export default function TeamManagementPanel({
  actorRole,
  actorUserId = null,
  tenantName = null,
  canInvite,
  readOnlyReason = null,
  members,
  invitations,
  seatQuota,
}: TeamManagementPanelProps) {
  const router = useRouter();
  const actionSubmittingRef = useRef(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('members');

  // Filtros de miembros
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState<MemberRoleFilter>('all');
  const [memberStatusFilter, setMemberStatusFilter] = useState<MemberStatusFilter>('all');

  // Filtros de invitaciones
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteRoleFilter, setInviteRoleFilter] = useState<MemberRoleFilter>('all');
  const [inviteStatusFilter, setInviteStatusFilter] =
    useState<InvitationStatusFilter>('all');

  // Diálogos
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [detailMember, setDetailMember] = useState<TenantMember | null>(null);
  const [editingRoleMember, setEditingRoleMember] = useState<TenantMember | null>(null);
  const [transferMember, setTransferMember] = useState<TenantMember | null>(null);
  const [passwordInfoMember, setPasswordInfoMember] = useState<TenantMember | null>(null);

  // Confirmaciones
  const [toggleMemberTarget, setToggleMemberTarget] = useState<TenantMember | null>(null);
  const [togglingMember, setTogglingMember] = useState(false);

  const [revokeInviteTarget, setRevokeInviteTarget] = useState<TenantInvitation | null>(null);
  const [revokingInvite, setRevokingInvite] = useState(false);

  const metrics = useMemo(
    () => computeTeamMetrics(members, invitations),
    [members, invitations]
  );

  const filteredMembers = useMemo(
    () =>
      filterAndSortMembers(members, {
        query: memberSearch,
        role: memberRoleFilter,
        status: memberStatusFilter,
      }),
    [members, memberSearch, memberRoleFilter, memberStatusFilter]
  );

  const filteredInvitations = useMemo(
    () =>
      filterInvitations(invitations, {
        query: inviteSearch,
        role: inviteRoleFilter,
        status: inviteStatusFilter,
      }),
    [invitations, inviteSearch, inviteRoleFilter, inviteStatusFilter]
  );

  const isSeatLimitReached = Boolean(seatQuota?.isAtLimit);
  const canGenerateCode = canInvite && !isSeatLimitReached;
  const inviteDisabledReason = !canInvite
    ? 'Requiere una suscripción activa para emitir nuevos códigos.'
    : isSeatLimitReached && seatQuota
      ? `Límite de usuarios alcanzado (${seatQuota.occupiedSeats}/${seatQuota.maxUsers}). Libera un cupo para invitar.`
      : null;

  const hasMemberFilters =
    Boolean(memberSearch.trim()) ||
    memberRoleFilter !== 'all' ||
    memberStatusFilter !== 'all';

  const hasInviteFilters =
    Boolean(inviteSearch.trim()) ||
    inviteRoleFilter !== 'all' ||
    inviteStatusFilter !== 'all';

  const resetMemberFilters = () => {
    setMemberSearch('');
    setMemberRoleFilter('all');
    setMemberStatusFilter('all');
  };

  const resetInviteFilters = () => {
    setInviteSearch('');
    setInviteRoleFilter('all');
    setInviteStatusFilter('all');
  };

  const handleConfirmToggleMember = async () => {
    if (!toggleMemberTarget || actionSubmittingRef.current) return;
    actionSubmittingRef.current = true;
    setTogglingMember(true);

    try {
      const nextActive = !toggleMemberTarget.is_active;
      const formData = new FormData();
      formData.set('membership_id', toggleMemberTarget.membership_id);
      formData.set('is_active', nextActive ? 'true' : 'false');

      const result = await setTenantMemberActiveAction(null, formData);
      if (result.error) {
        notify.error(result.error);
        return;
      }

      const displayName = getMemberDisplayName(toggleMemberTarget);
      notify.success(nextActive ? 'Acceso reactivado' : 'Acceso revocado', {
        description: nextActive
          ? `${displayName} vuelve a tener acceso a este negocio.`
          : `${displayName} ya no podrá acceder a este negocio.`,
      });
      setToggleMemberTarget(null);
      router.refresh();
    } finally {
      actionSubmittingRef.current = false;
      setTogglingMember(false);
    }
  };

  const handleConfirmRevokeInvitation = async () => {
    if (!revokeInviteTarget || actionSubmittingRef.current) return;
    actionSubmittingRef.current = true;
    setRevokingInvite(true);

    try {
      const formData = new FormData();
      formData.set('invitation_id', revokeInviteTarget.id);

      const result = await revokeTenantInvitationAction(null, formData);
      if (result.error) {
        notify.error(result.error);
        return;
      }

      notify.success('Código revocado', {
        description: `El código para ${revokeInviteTarget.email} fue invalidado y su cupo quedó libre.`,
      });
      setRevokeInviteTarget(null);
      router.refresh();
    } finally {
      actionSubmittingRef.current = false;
      setRevokingInvite(false);
    }
  };

  const detailMemberPermissions = useMemo(() => {
    if (!detailMember) return null;
    return getMemberActionPermissions({
      actorRole,
      actorUserId,
      target: detailMember,
      canManage: canInvite,
    });
  }, [actorRole, actorUserId, canInvite, detailMember]);

  const editingRolePermissions = useMemo(() => {
    if (!editingRoleMember) return null;
    return getMemberActionPermissions({
      actorRole,
      actorUserId,
      target: editingRoleMember,
      canManage: canInvite,
    });
  }, [actorRole, actorUserId, canInvite, editingRoleMember]);

  const seatProgressPct =
    seatQuota && seatQuota.maxUsers
      ? Math.min(100, Math.round((seatQuota.occupiedSeats / seatQuota.maxUsers) * 100))
      : 0;

  const renderMemberActionMenu = (member: TenantMember) => {
    const perms = getMemberActionPermissions({
      actorRole,
      actorUserId,
      target: member,
      canManage: canInvite,
    });
    const displayName = getMemberDisplayName(member);

    return (
      <DropdownMenu
        align="right"
        panelClassName="min-w-56"
        trigger={({ open, toggle }) => (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Acciones para ${displayName}`}
            aria-expanded={open}
            aria-haspopup="menu"
            onClick={toggle}
            className="size-8 text-(--fg-muted) hover:text-(--fg-primary)"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        )}
      >
        {({ close }) => (
          <div className="space-y-0.5 text-xs">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                setDetailMember(member);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-(--fg-primary) transition-colors hover:bg-(--bg-surface-subtle)"
            >
              <Eye className="size-3.5 text-(--fg-muted)" />
              <span>Ver detalles</span>
            </button>

            {perms.canEditRole && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  setEditingRoleMember(member);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-(--fg-primary) transition-colors hover:bg-(--bg-surface-subtle)"
              >
                <Shield className="size-3.5 text-(--fg-muted)" />
                <span>Cambiar rol</span>
              </button>
            )}

            {perms.isSelf ? (
              <Link
                href="/perfil"
                role="menuitem"
                onClick={close}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-(--fg-primary) transition-colors hover:bg-(--bg-surface-subtle)"
              >
                <KeyRound className="size-3.5 text-(--fg-muted)" />
                <span>Cambiar mi contraseña</span>
              </Link>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  setPasswordInfoMember(member);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-(--fg-primary) transition-colors hover:bg-(--bg-surface-subtle)"
              >
                <KeyRound className="size-3.5 text-(--fg-muted)" />
                <span>Restablecer contraseña</span>
              </button>
            )}

            {perms.canTransferOwnership && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  setTransferMember(member);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-(--fg-primary) transition-colors hover:bg-(--bg-surface-subtle)"
              >
                <ArrowRightLeft className="size-3.5 text-(--fg-muted)" />
                <span>Transferir propiedad</span>
              </button>
            )}

            {perms.canToggleActive && (
              <>
                <div className="my-1 border-t border-(--border-subtle)" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    setToggleMemberTarget(member);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left font-medium transition-colors ${
                    member.is_active
                      ? 'text-(--danger-fg) hover:bg-(--danger-bg)'
                      : 'text-(--success-fg) hover:bg-(--success-bg)'
                  }`}
                >
                  <Power className="size-3.5" />
                  <span>{member.is_active ? 'Revocar acceso' : 'Reactivar acceso'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </DropdownMenu>
    );
  };

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary)">
              Equipo
            </h1>
            {!canInvite && <Badge variant="neutral">Solo lectura</Badge>}
          </div>
          <p className="text-xs text-(--fg-secondary)">
            Administra miembros, roles operativos y códigos personales de activación de un solo uso.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {inviteDisabledReason ? (
            <Tooltip content={inviteDisabledReason} side="bottom">
              <span className="inline-flex">
                <Button type="button" variant="primary" disabled>
                  <UserPlus className="size-3.5" />
                  Invitar miembro
                </Button>
              </span>
            </Tooltip>
          ) : (
            <Button
              type="button"
              variant="primary"
              onClick={() => setInviteDialogOpen(true)}
            >
              <UserPlus className="size-3.5" />
              Invitar miembro
            </Button>
          )}
        </div>
      </div>

      {/* Avisos contextuales de suscripción o cupo */}
      {!canInvite && (
        <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-4 py-3 text-xs text-(--fg-secondary)">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
          <span>
            {readOnlyReason ??
              'La suscripción de este negocio no está activa. Puedes consultar el equipo en modo solo lectura.'}
          </span>
        </div>
      )}

      {canInvite && isSeatLimitReached && seatQuota && seatQuota.maxUsers !== null && (
        <div className="flex items-start gap-3 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3.5 text-xs text-(--warning-fg)">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">
              Límite de usuarios alcanzado ({seatQuota.occupiedSeats}/{seatQuota.maxUsers}
              {seatQuota.planName ? ` · Plan ${seatQuota.planName}` : ''})
            </p>
            <p className="leading-relaxed text-(--fg-secondary)">
              Para incorporar a otro integrante puedes{' '}
              {seatQuota.pendingInvitationsCount > 0
                ? 'revocar un código de activación pendiente, '
                : ''}
              revocar el acceso de un miembro que ya no opera o solicitar una mejora de plan.
            </p>
          </div>
        </div>
      )}

      {/* Indicadores resumidos */}
      <section
        aria-label="Indicadores del equipo"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <Card variant="hero" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium opacity-80">Miembros del equipo</span>
            <Users className="size-4 opacity-75" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {metrics.totalMembers}
          </p>
          <p className="mt-1 text-[11px] opacity-75 tabular-nums">
            {metrics.activeMembers} {metrics.activeMembers === 1 ? 'activo' : 'activos'} ·{' '}
            {metrics.inactiveMembers}{' '}
            {metrics.inactiveMembers === 1 ? 'inactivo' : 'inactivos'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Cupo del plan
            </span>
            {seatQuota?.maxUsers !== null && seatQuota?.maxUsers !== undefined ? (
              <Badge variant={seatQuota.isAtLimit ? 'warning' : 'success'}>
                {seatQuota.isAtLimit
                  ? 'Completo'
                  : `${seatQuota.availableSeats} libre${seatQuota.availableSeats === 1 ? '' : 's'}`}
              </Badge>
            ) : (
              <Shield className="size-4 text-(--fg-muted)" />
            )}
          </div>
          {seatQuota && seatQuota.maxUsers !== null ? (
            <>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
                {seatQuota.occupiedSeats}
                <span className="text-sm font-normal text-(--fg-muted)">
                  /{seatQuota.maxUsers}
                </span>
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-(--bg-surface-subtle)">
                <div
                  className={`h-full rounded-full transition-all ${
                    seatQuota.isAtLimit ? 'bg-(--warning-dot)' : 'bg-(--bg-primary)'
                  }`}
                  style={{ width: `${seatProgressPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-(--fg-muted) tabular-nums">
                {seatQuota.planName ? `Plan ${seatQuota.planName}` : 'Activos + códigos'}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
                {metrics.activeMembers}
              </p>
              <p className="mt-1 text-[11px] text-(--fg-muted)">
                Usuarios activos en este negocio
              </p>
            </>
          )}
        </Card>

        <button
          type="button"
          onClick={() => setActiveTab('invitations')}
          className={`group rounded-xl border p-4 text-left transition-colors ${
            activeTab === 'invitations'
              ? 'border-(--border-strong) bg-(--bg-surface-subtle)'
              : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong)'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Códigos pendientes
            </span>
            <Ticket
              className={`size-4 ${
                metrics.pendingInvitations > 0
                  ? 'text-(--warning-fg)'
                  : 'text-(--fg-muted)'
              }`}
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {metrics.pendingInvitations}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) group-hover:text-(--fg-secondary)">
            {invitations.length === 0
              ? 'Sin códigos emitidos'
              : `${invitations.length} en historial · Ver códigos`}
          </p>
        </button>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Distribución por rol
            </span>
            <Shield className="size-4 text-(--fg-muted)" />
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {ALL_TEAM_ROLES.map((roleKey) => (
              <div key={roleKey} className="flex items-center justify-between gap-1">
                <dt className="truncate text-[11px] text-(--fg-secondary)">
                  {TEAM_ROLE_META[roleKey].label}
                </dt>
                <dd className="font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                  {metrics.byRole[roleKey]}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </section>

      {/* Selector de sección */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--border-subtle) pb-3">
        <div
          role="tablist"
          aria-label="Secciones de Equipo"
          className="inline-flex items-center rounded-[10px] border border-(--border-subtle) bg-(--bg-surface) p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'members'}
            onClick={() => setActiveTab('members')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'members'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:text-(--fg-primary)'
            }`}
          >
            <span>Miembros</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                activeTab === 'members'
                  ? 'bg-white/15 text-(--fg-on-primary) dark:bg-black/10'
                  : 'bg-(--bg-surface-subtle) text-(--fg-muted)'
              }`}
            >
              {members.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'invitations'}
            onClick={() => setActiveTab('invitations')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'invitations'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:text-(--fg-primary)'
            }`}
          >
            <span>Códigos de activación</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                activeTab === 'invitations'
                  ? 'bg-white/15 text-(--fg-on-primary) dark:bg-black/10'
                  : metrics.pendingInvitations > 0
                    ? 'bg-(--warning-bg) text-(--warning-fg)'
                    : 'bg-(--bg-surface-subtle) text-(--fg-muted)'
              }`}
            >
              {metrics.pendingInvitations > 0
                ? `${metrics.pendingInvitations} pend.`
                : invitations.length}
            </span>
          </button>
        </div>

        <p className="text-[11px] text-(--fg-muted)">
          {activeTab === 'members'
            ? `Mostrando ${filteredMembers.length} de ${members.length} miembros`
            : `Mostrando ${filteredInvitations.length} de ${invitations.length} códigos`}
        </p>
      </div>

      {/* Pestaña: Miembros */}
      {activeTab === 'members' && (
        <div className="space-y-4">
          {/* Búsqueda y filtros */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="w-full sm:w-72">
                <SearchBox
                  value={memberSearch}
                  onChange={setMemberSearch}
                  placeholder="Buscar por nombre o correo..."
                  ariaLabel="Buscar miembros del equipo"
                />
              </div>

              <div
                role="group"
                aria-label="Filtrar miembros por estado"
                className="inline-flex items-center rounded-[10px] border border-(--border-subtle) bg-(--bg-surface) p-0.5"
              >
                {(
                  [
                    { key: 'all', label: 'Todos' },
                    { key: 'active', label: 'Activos' },
                    { key: 'inactive', label: 'Inactivos' },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={memberStatusFilter === option.key}
                    onClick={() => setMemberStatusFilter(option.key)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      memberStatusFilter === option.key
                        ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                        : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="w-full sm:w-44">
                <Select
                  aria-label="Filtrar por rol"
                  value={memberRoleFilter}
                  onChange={(event) =>
                    setMemberRoleFilter(event.target.value as MemberRoleFilter)
                  }
                >
                  <option value="all">Todos los roles</option>
                  {ALL_TEAM_ROLES.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {TEAM_ROLE_META[roleKey].label}
                    </option>
                  ))}
                </Select>
              </div>

              {hasMemberFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetMemberFilters}
                >
                  Limpiar filtros
                </Button>
              )}
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Users className="size-4" />}
                title={
                  hasMemberFilters
                    ? 'Ningún miembro coincide con los filtros'
                    : 'No hay miembros registrados'
                }
                description={
                  hasMemberFilters
                    ? 'Ajusta el término de búsqueda o los filtros de rol y estado para ver resultados.'
                    : 'Invita al primer integrante de tu equipo generando un código personal de activación.'
                }
                action={
                  hasMemberFilters ? (
                    <Button type="button" variant="secondary" onClick={resetMemberFilters}>
                      Restablecer filtros
                    </Button>
                  ) : canGenerateCode ? (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => setInviteDialogOpen(true)}
                    >
                      <UserPlus className="size-3.5" />
                      Invitar miembro
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <>
              {/* Tabla Desktop */}
              <Card className="hidden overflow-hidden md:block">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/70 text-[11px] font-semibold uppercase tracking-wider text-(--fg-muted)">
                      <tr>
                        <th className="px-4 py-3">Miembro</th>
                        <th className="px-4 py-3">Rol</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3">Incorporación</th>
                        <th className="px-4 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle)">
                      {filteredMembers.map((member) => {
                        const displayName = getMemberDisplayName(member);
                        const initials = getMemberInitials(member.full_name, member.email);
                        const roleMeta = TEAM_ROLE_META[member.role as AppRole];
                        const isSelf = Boolean(actorUserId && member.user_id === actorUserId);

                        return (
                          <tr
                            key={member.membership_id}
                            className="transition-colors hover:bg-(--bg-surface-subtle)/50"
                          >
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                <div
                                  aria-hidden="true"
                                  className={`grid size-9 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
                                    member.is_active
                                      ? 'border-(--border-strong) bg-(--bg-surface-subtle) text-(--fg-primary)'
                                      : 'border-(--border-subtle) bg-(--bg-surface-subtle)/50 text-(--fg-muted)'
                                  }`}
                                >
                                  {initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setDetailMember(member)}
                                      className="truncate text-left text-xs font-semibold text-(--fg-primary) hover:underline focus-visible:underline focus-visible:outline-none"
                                    >
                                      {displayName}
                                    </button>
                                    {isSelf && <Badge variant="info">Tú</Badge>}
                                  </div>
                                  <p className="truncate text-[11px] text-(--fg-secondary)">
                                    {member.email ?? 'Sin correo registrado'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <div className="space-y-0.5">
                                <Badge variant={roleMeta.badgeVariant}>
                                  {roleMeta.label}
                                </Badge>
                                <p className="text-[11px] text-(--fg-muted)">
                                  {roleMeta.summary}
                                </p>
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <Badge variant={member.is_active ? 'success' : 'neutral'} dot>
                                {member.is_active ? 'Activo' : 'Inactivo'}
                              </Badge>
                            </td>

                            <td className="px-4 py-3.5 font-mono text-xs text-(--fg-secondary) tabular-nums">
                              {formatTeamDate(member.joined_at)}
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              {renderMemberActionMenu(member)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Tarjetas Móvil */}
              <div className="space-y-3 md:hidden">
                {filteredMembers.map((member) => {
                  const displayName = getMemberDisplayName(member);
                  const initials = getMemberInitials(member.full_name, member.email);
                  const roleMeta = TEAM_ROLE_META[member.role as AppRole];
                  const isSelf = Boolean(actorUserId && member.user_id === actorUserId);

                  return (
                    <Card key={member.membership_id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            aria-hidden="true"
                            className={`grid size-10 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
                              member.is_active
                                ? 'border-(--border-strong) bg-(--bg-surface-subtle) text-(--fg-primary)'
                                : 'border-(--border-subtle) bg-(--bg-surface-subtle)/50 text-(--fg-muted)'
                            }`}
                          >
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailMember(member)}
                                className="truncate text-left text-sm font-semibold text-(--fg-primary)"
                              >
                                {displayName}
                              </button>
                              {isSelf && <Badge variant="info">Tú</Badge>}
                            </div>
                            <p className="flex items-center gap-1 truncate text-xs text-(--fg-secondary)">
                              <Mail className="size-3 shrink-0 text-(--fg-muted)" />
                              <span className="truncate">
                                {member.email ?? 'Sin correo registrado'}
                              </span>
                            </p>
                          </div>
                        </div>

                        {renderMemberActionMenu(member)}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--border-subtle) pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={roleMeta.badgeVariant}>{roleMeta.label}</Badge>
                          <Badge variant={member.is_active ? 'success' : 'neutral'} dot>
                            {member.is_active ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </div>

                        <span className="flex items-center gap-1 font-mono text-[11px] text-(--fg-muted) tabular-nums">
                          <Calendar className="size-3" />
                          {formatTeamDate(member.joined_at)}
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Pestaña: Códigos de activación */}
      {activeTab === 'invitations' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="w-full sm:w-72">
                <SearchBox
                  value={inviteSearch}
                  onChange={setInviteSearch}
                  placeholder="Buscar código por correo..."
                  ariaLabel="Buscar códigos de activación"
                />
              </div>

              <div className="w-full sm:w-44">
                <Select
                  aria-label="Filtrar códigos por estado"
                  value={inviteStatusFilter}
                  onChange={(event) =>
                    setInviteStatusFilter(event.target.value as InvitationStatusFilter)
                  }
                >
                  <option value="all">Todos los estados</option>
                  <option value="pending">Pendientes</option>
                  <option value="accepted">Activados</option>
                  <option value="expired">Expirados</option>
                  <option value="revoked">Revocados</option>
                  <option value="rejected">Rechazados</option>
                </Select>
              </div>

              <div className="w-full sm:w-44">
                <Select
                  aria-label="Filtrar códigos por rol"
                  value={inviteRoleFilter}
                  onChange={(event) =>
                    setInviteRoleFilter(event.target.value as MemberRoleFilter)
                  }
                >
                  <option value="all">Todos los roles</option>
                  {ALL_TEAM_ROLES.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {TEAM_ROLE_META[roleKey].label}
                    </option>
                  ))}
                </Select>
              </div>

              {hasInviteFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetInviteFilters}
                >
                  Limpiar filtros
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-4 py-3 text-xs text-(--fg-secondary)">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
            <span>
              Cada código de activación se muestra una sola vez al emitirse y se guarda cifrado.
              Si un empleado perdió su código pendiente, revócalo aquí y genera uno nuevo.
            </span>
          </div>

          {filteredInvitations.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Ticket className="size-4" />}
                title={
                  hasInviteFilters
                    ? 'Ningún código coincide con los filtros'
                    : 'No hay códigos de activación emitidos'
                }
                description={
                  hasInviteFilters
                    ? 'Prueba limpiar los filtros para ver todo el historial de códigos.'
                    : 'Cuando invites a un nuevo miembro, su código personal aparecerá registrado aquí.'
                }
                action={
                  hasInviteFilters ? (
                    <Button type="button" variant="secondary" onClick={resetInviteFilters}>
                      Restablecer filtros
                    </Button>
                  ) : canGenerateCode ? (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => setInviteDialogOpen(true)}
                    >
                      <UserPlus className="size-3.5" />
                      Generar código
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <>
              {/* Tabla Desktop de Invitaciones */}
              <Card className="hidden overflow-hidden md:block">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/70 text-[11px] font-semibold uppercase tracking-wider text-(--fg-muted)">
                      <tr>
                        <th className="px-4 py-3">Correo invitado</th>
                        <th className="px-4 py-3">Rol</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3">Emitido</th>
                        <th className="px-4 py-3">Vence</th>
                        <th className="px-4 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle)">
                      {filteredInvitations.map((inv) => {
                        const effectiveStatus = getEffectiveInvitationStatus(inv);
                        const statusMeta = INVITATION_STATUS_META[effectiveStatus];
                        const roleMeta = TEAM_ROLE_META[inv.role as AppRole];
                        const allowRevoke = canRevokeInvitation({
                          actorRole,
                          canManage: canInvite,
                          invitation: inv,
                        });

                        return (
                          <tr
                            key={inv.id}
                            className="transition-colors hover:bg-(--bg-surface-subtle)/50"
                          >
                            <td className="px-4 py-3.5 font-medium text-(--fg-primary)">
                              {inv.email}
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge variant={roleMeta.badgeVariant}>{roleMeta.label}</Badge>
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge variant={statusMeta.badgeVariant} dot>
                                {statusMeta.label}
                              </Badge>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-xs text-(--fg-secondary) tabular-nums">
                              {formatTeamDate(inv.created_at)}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-xs text-(--fg-secondary) tabular-nums">
                              {formatTeamDate(inv.expires_at)}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              {allowRevoke ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="text-(--danger-fg) hover:bg-(--danger-bg) hover:text-(--danger-fg)"
                                  onClick={() => setRevokeInviteTarget(inv)}
                                >
                                  <Trash2 className="size-3.5" />
                                  Revocar
                                </Button>
                              ) : (
                                <span className="text-(--fg-disabled)">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Tarjetas Móvil de Invitaciones */}
              <div className="space-y-3 md:hidden">
                {filteredInvitations.map((inv) => {
                  const effectiveStatus = getEffectiveInvitationStatus(inv);
                  const statusMeta = INVITATION_STATUS_META[effectiveStatus];
                  const roleMeta = TEAM_ROLE_META[inv.role as AppRole];
                  const allowRevoke = canRevokeInvitation({
                    actorRole,
                    canManage: canInvite,
                    invitation: inv,
                  });

                  return (
                    <Card key={inv.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="truncate text-sm font-semibold text-(--fg-primary)">
                            {inv.email}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={roleMeta.badgeVariant}>{roleMeta.label}</Badge>
                            <Badge variant={statusMeta.badgeVariant} dot>
                              {statusMeta.label}
                            </Badge>
                          </div>
                        </div>

                        {allowRevoke && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="shrink-0 text-(--danger-fg) hover:bg-(--danger-bg) hover:text-(--danger-fg)"
                            onClick={() => setRevokeInviteTarget(inv)}
                          >
                            Revocar
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-(--border-subtle) pt-2.5 text-[11px] text-(--fg-muted) tabular-nums">
                        <span>Emitido: {formatTeamDate(inv.created_at)}</span>
                        <span>Vence: {formatTeamDate(inv.expires_at)}</span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Diálogos */}
      <InviteMemberDialog
        open={inviteDialogOpen}
        onOpenChange={setInviteDialogOpen}
        actorRole={actorRole}
        canInvite={canInvite}
        seatQuota={seatQuota}
      />

      <MemberDetailDialog
        member={detailMember}
        permissions={detailMemberPermissions}
        onClose={() => setDetailMember(null)}
        onEditRole={(member) => setEditingRoleMember(member)}
        onToggleActive={(member) => setToggleMemberTarget(member)}
        onTransferOwnership={(member) => setTransferMember(member)}
        onOpenPasswordInfo={(member) => setPasswordInfoMember(member)}
      />

      <EditMemberRoleDialog
        member={editingRoleMember}
        editableRoles={editingRolePermissions?.editableRoles ?? []}
        actorRole={actorRole}
        onClose={() => setEditingRoleMember(null)}
      />

      <TransferOwnershipDialog
        member={transferMember}
        tenantName={tenantName}
        onClose={() => setTransferMember(null)}
      />

      <PasswordRecoveryInfoDialog
        member={passwordInfoMember}
        isSelf={Boolean(
          actorUserId && passwordInfoMember && passwordInfoMember.user_id === actorUserId
        )}
        onClose={() => setPasswordInfoMember(null)}
      />

      {/* Confirmación para revocar o reactivar acceso de un miembro */}
      <ConfirmDialog
        open={Boolean(toggleMemberTarget)}
        onOpenChange={(open) => {
          if (!open && !togglingMember) setToggleMemberTarget(null);
        }}
        destructive={Boolean(toggleMemberTarget?.is_active)}
        loading={togglingMember}
        title={
          toggleMemberTarget?.is_active
            ? 'Revocar acceso del miembro'
            : 'Reactivar acceso del miembro'
        }
        description={
          toggleMemberTarget
            ? toggleMemberTarget.is_active
              ? `¿Deseas revocar el acceso de ${getMemberDisplayName(toggleMemberTarget)} a este negocio? Perderá inmediatamente el acceso a sus módulos y liberará un cupo del plan.`
              : `¿Deseas reactivar el acceso de ${getMemberDisplayName(toggleMemberTarget)} con su rol actual (${TEAM_ROLE_META[toggleMemberTarget.role as AppRole].label})?`
            : ''
        }
        note={
          toggleMemberTarget?.is_active
            ? 'Su historial de ventas, caja y bitácora se conserva intacto. Podrás reactivarlo más adelante si hay cupo disponible.'
            : isSeatLimitReached
              ? 'Tu plan está en el límite de cupos. Si no hay cupos libres, el sistema impedirá la reactivación.'
              : 'Al reactivarlo ocupará 1 cupo de usuario en el plan vigente del negocio.'
        }
        confirmLabel={
          toggleMemberTarget?.is_active ? 'Revocar acceso' : 'Reactivar acceso'
        }
        onConfirm={handleConfirmToggleMember}
      />

      {/* Confirmación para revocar código de activación pendiente */}
      <ConfirmDialog
        open={Boolean(revokeInviteTarget)}
        onOpenChange={(open) => {
          if (!open && !revokingInvite) setRevokeInviteTarget(null);
        }}
        destructive
        loading={revokingInvite}
        title="Revocar código de activación"
        description={
          revokeInviteTarget
            ? `¿Deseas revocar el código pendiente emitido para ${revokeInviteTarget.email}? Dejará de funcionar inmediatamente.`
            : ''
        }
        note="El cupo reservado por este código quedará disponible de inmediato para otra invitación."
        confirmLabel="Revocar código"
        onConfirm={handleConfirmRevokeInvitation}
      />
    </div>
  );
}
