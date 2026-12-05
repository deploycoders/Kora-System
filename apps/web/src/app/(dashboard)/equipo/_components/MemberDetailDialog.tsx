'use client';

import Link from 'next/link';
import {
  ArrowRightLeft,
  Calendar,
  KeyRound,
  Mail,
  Power,
  Shield,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import type { AppRole, TenantMember } from '@kora/db';
import { Badge, Button, Dialog } from '@/components/ui';
import {
  TEAM_ROLE_META,
  formatTeamDateTime,
  getMemberDisplayName,
  getMemberInitials,
  type MemberActionPermissions,
} from '../_lib/team-helpers';

const ROLE_CAPABILITIES: Record<AppRole, readonly string[]> = {
  owner: [
    'Control completo sobre ventas, caja, inventario, clientes, reportes y configuración.',
    'Gestión integral del equipo, incluyendo administradores y transferencia de propiedad.',
    'Acceso a auditoría y datos fiscales del negocio.',
  ],
  admin: [
    'Operación comercial completa: ventas, caja, inventario, clientes y reportes.',
    'Gestión de miembros operativos (Cajero y Almacén) e invitaciones correspondientes.',
    'No puede modificar al propietario ni a otros administradores.',
  ],
  cajero: [
    'Emisión de notas de entrega, cobros multimoneda y devoluciones permitidas.',
    'Apertura, operaciones y arqueo/cierre de caja.',
    'Consulta de directorio de clientes y reportes comerciales.',
  ],
  almacen: [
    'Gestión de catálogo de productos, existencias, entradas y ajustes de inventario.',
    'Administración de proveedores y seguimiento de alertas de stock.',
    'Sin acceso a operaciones de caja, reportes financieros ni gestión de equipo.',
  ],
};

interface MemberDetailDialogProps {
  member: TenantMember | null;
  permissions: MemberActionPermissions | null;
  onClose: () => void;
  onEditRole: (member: TenantMember) => void;
  onToggleActive: (member: TenantMember) => void;
  onTransferOwnership: (member: TenantMember) => void;
  onOpenPasswordInfo: (member: TenantMember) => void;
}

export default function MemberDetailDialog({
  member,
  permissions,
  onClose,
  onEditRole,
  onToggleActive,
  onTransferOwnership,
  onOpenPasswordInfo,
}: MemberDetailDialogProps) {
  if (!member || !permissions) return null;

  const displayName = getMemberDisplayName(member);
  const initials = getMemberInitials(member.full_name, member.email);
  const roleMeta = TEAM_ROLE_META[member.role as AppRole];
  const capabilities = ROLE_CAPABILITIES[member.role as AppRole] ?? [];

  return (
    <Dialog
      open={Boolean(member)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClassName="max-w-lg"
      title="Detalle del miembro"
      description="Información de membresía, permisos vigentes y acciones disponibles en este negocio."
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {permissions.isSelf ? (
              <Link
                href="/perfil"
                className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary) hover:border-(--border-strong) hover:bg-(--bg-surface-subtle)"
              >
                <KeyRound className="size-3.5" />
                Ir a mi perfil
              </Link>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenPasswordInfo(member);
                }}
              >
                <KeyRound className="size-3.5" />
                Contraseña
              </Button>
            )}

            {permissions.canEditRole && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  onEditRole(member);
                }}
              >
                <Shield className="size-3.5" />
                Cambiar rol
              </Button>
            )}

            {permissions.canToggleActive && (
              <Button
                type="button"
                variant={member.is_active ? 'destructive' : 'primary'}
                size="sm"
                onClick={() => {
                  onClose();
                  onToggleActive(member);
                }}
              >
                <Power className="size-3.5" />
                {member.is_active ? 'Revocar acceso' : 'Reactivar acceso'}
              </Button>
            )}
          </div>

          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Identidad */}
        <div className="flex items-start gap-3.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) p-4">
          <div
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-full border border-(--border-strong) bg-(--bg-surface) text-sm font-semibold text-(--fg-primary)"
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-(--fg-primary)">
                {displayName}
              </h3>
              {permissions.isSelf && <Badge variant="info">Tú</Badge>}
              <Badge variant={member.is_active ? 'success' : 'neutral'} dot>
                {member.is_active ? 'Activo' : 'Inactivo'}
              </Badge>
            </div>
            <p className="flex items-center gap-1.5 truncate text-xs text-(--fg-secondary)">
              <Mail className="size-3.5 shrink-0 text-(--fg-muted)" />
              <span className="truncate">{member.email ?? 'Sin correo registrado'}</span>
            </p>
          </div>
        </div>

        {/* Datos de membresía */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-3.5">
            <span className="text-[11px] font-medium text-(--fg-muted)">Rol asignado</span>
            <div className="mt-1.5 flex items-center gap-2">
              <Badge variant={roleMeta.badgeVariant}>{roleMeta.label}</Badge>
              <span className="font-mono text-[11px] text-(--fg-muted)">
                {roleMeta.shortLabel}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-(--fg-secondary)">{roleMeta.summary}</p>
          </div>

          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-3.5">
            <span className="text-[11px] font-medium text-(--fg-muted)">
              Fecha de incorporación
            </span>
            <p className="mt-1.5 flex items-center gap-1.5 font-mono text-xs font-medium text-(--fg-primary) tabular-nums">
              <Calendar className="size-3.5 text-(--fg-muted)" />
              {formatTeamDateTime(member.joined_at)}
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-(--fg-muted)">
              Ref: {member.membership_id.slice(0, 8)}
            </p>
          </div>
        </div>

        {/* Alcance del rol */}
        <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-(--fg-primary)">
            <UserCheck className="size-3.5 text-(--fg-muted)" />
            Alcance operativo del rol
          </div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-(--fg-secondary)">
            {capabilities.map((item) => (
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

        {permissions.canTransferOwnership && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-4 py-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-(--fg-primary)">
                Transferencia de propiedad
              </p>
              <p className="text-[11px] text-(--fg-secondary)">
                Solo el propietario puede transferir la titularidad a otro miembro activo.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                onTransferOwnership(member);
              }}
            >
              <ArrowRightLeft className="size-3.5" />
              Transferir propiedad
            </Button>
          </div>
        )}

        {permissions.restrictionReason && (
          <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-3.5 py-2.5 text-xs text-(--fg-secondary)">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
            <span>{permissions.restrictionReason}</span>
          </div>
        )}
      </div>
    </Dialog>
  );
}
