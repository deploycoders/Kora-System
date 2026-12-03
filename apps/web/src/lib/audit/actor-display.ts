import type { AuditLogWithActor, TenantMember } from '@kora/db';

const UUID_LIKE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuidString(value: string): boolean {
  return UUID_LIKE_RE.test(value.trim());
}

/**
 * Resuelve una etiqueta legible para el actor de la bitácora (DEF-QA-10).
 * - Prioriza `profiles.full_name` y `profiles.email` (o membresía del tenant).
 * - Identifica eventos sin actor como `Sistema` y acciones de plataforma como
 *   `Administrador de plataforma`.
 * - Nunca muestra un UUID crudo de 36 caracteres en la columna Actor ni inventa
 *   nombres personales ficticios.
 */
export function resolveAuditActorLabel(
  log: Pick<AuditLogWithActor, 'actor_id' | 'action' | 'metadata' | 'profiles'>,
  membersById?: ReadonlyMap<string, Pick<TenantMember, 'full_name' | 'email'>>
): string {
  const profileName = log.profiles?.full_name?.trim();
  if (profileName && !isUuidString(profileName)) {
    return profileName;
  }

  const profileEmail = log.profiles?.email?.trim();
  if (profileEmail) {
    return profileEmail;
  }

  if (log.actor_id && membersById) {
    const member = membersById.get(log.actor_id);
    const memberName = member?.full_name?.trim();
    if (memberName && !isUuidString(memberName)) {
      return memberName;
    }
    const memberEmail = member?.email?.trim();
    if (memberEmail) {
      return memberEmail;
    }
  }

  if (!log.actor_id) {
    return 'Sistema';
  }

  const meta =
    log.metadata && typeof log.metadata === 'object' && !Array.isArray(log.metadata)
      ? (log.metadata as Record<string, unknown>)
      : null;

  if (
    log.action.startsWith('platform.') ||
    meta?.created_by_platform_admin === true ||
    meta?.source === 'platform_admin' ||
    meta?.origin === 'platform_admin' ||
    meta?.invitation_purpose === 'owner_onboarding'
  ) {
    return 'Administrador de plataforma';
  }

  return 'Usuario del sistema';
}

export function resolveMemberFilterLabel(
  member: Pick<TenantMember, 'full_name' | 'email' | 'role'>
): string {
  const name = member.full_name?.trim();
  if (name && !isUuidString(name)) return name;
  const email = member.email?.trim();
  if (email) return email;
  return `Usuario (${member.role})`;
}
