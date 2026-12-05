import type { AuditLogWithActor } from '@kora/db';

export type AuditEventOrigin = 'business' | 'platform_admin';

const SAFE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Acciones que en PostgreSQL solo pueden ser ejecutadas por `platform_admin`
 * (verifican `public.is_platform_admin()` en lugar de pertenencia al tenant).
 */
export const PLATFORM_ONLY_ACTIONS = new Set<string>([
  'owner.activation_code_issued',
  'tenant.activated',
  'tenant.deactivated',
]);

/**
 * Entidades pertenecientes exclusivamente al catálogo administrativo global.
 */
export const PLATFORM_ONLY_ENTITY_TYPES = new Set<string>([
  'plan',
  'plan_billing_option',
]);

/**
 * Única acción del ciclo de vida del negocio que puede ejecutar un usuario que
 * todavía no posee fila en `tenant_memberships` (el invitado al rechazar).
 */
export const NON_MEMBER_TENANT_ACTIONS = new Set<string>([
  'member.invitation_rejected',
]);

export interface AuditOriginContext {
  /**
   * Conjunto completo de `user_id` presentes en `tenant_memberships` para el
   * negocio activo (incluye miembros activos e inactivos). Cuando es `null` o
   * vacío, solo se aplican señales de metadatos y contexto explícito.
   */
  tenantMemberIds?: ReadonlySet<string> | null;
}

function asMetaObject(metadata: unknown): Record<string, unknown> | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null;
  }
  return metadata as Record<string, unknown>;
}

function hasPlatformMetadataProvenance(meta: Record<string, unknown> | null): boolean {
  if (!meta) return false;

  if (meta.created_by_platform_admin === true) return true;
  if (meta.reason === 'platform_admin_onboarding') return true;
  if (meta.source === 'platform_admin') return true;
  if (meta.origin === 'platform_admin') return true;
  if (meta.actor_scope === 'platform_admin') return true;
  if (meta.scope === 'platform') return true;
  if (meta.invitation_purpose === 'owner_onboarding') return true;

  return false;
}

/**
 * Clasifica el origen de un registro de `audit_logs` usando su contexto real
 * (metadatos de procedencia, pertenencia del actor al tenant y operaciones
 * exclusivas de plataforma), evitando excluir acciones comerciales legítimas
 * ejecutadas por el propietario o miembros del negocio por el solo nombre de acción.
 */
export function classifyAuditEventOrigin(
  log: Pick<AuditLogWithActor, 'actor_id' | 'action' | 'entity_type' | 'metadata'>,
  context: AuditOriginContext = {}
): AuditEventOrigin {
  const meta = asMetaObject(log.metadata);

  // 1) Procedencia administrativa explícita en metadatos
  if (hasPlatformMetadataProvenance(meta)) {
    return 'platform_admin';
  }

  // 2) Operaciones o entidades exclusivas de administración global
  if (
    log.action.startsWith('platform.') ||
    PLATFORM_ONLY_ACTIONS.has(log.action) ||
    PLATFORM_ONLY_ENTITY_TYPES.has(log.entity_type)
  ) {
    return 'platform_admin';
  }

  // 3) Actor fuera del padrón de membresías del negocio (`tenant_memberships`).
  // En Kora todas las RPCs operativas del negocio exigen membresía en el tenant;
  // solo un `platform_admin` (vía `is_platform_admin()`) puede escribir registros
  // sobre un negocio sin pertenecer a él (salvo rechazo de invitación por el invitado).
  const roster = context.tenantMemberIds;
  if (
    log.actor_id &&
    roster &&
    roster.size > 0 &&
    !roster.has(log.actor_id) &&
    !NON_MEMBER_TENANT_ACTIONS.has(log.action)
  ) {
    return 'platform_admin';
  }

  return 'business';
}

export function isBusinessOriginatedAuditLog(
  log: Pick<AuditLogWithActor, 'actor_id' | 'action' | 'entity_type' | 'metadata'>,
  context: AuditOriginContext = {}
): boolean {
  return classifyAuditEventOrigin(log, context) === 'business';
}

/**
 * Construye el filtro PostgREST `.or(...)` para excluir a nivel de consulta
 * en PostgreSQL los registros cuyo `actor_id` no pertenece al padrón de
 * membresías del negocio, manteniendo eventos sin actor (`actor_id IS NULL`)
 * y rechazos de invitación (`member.invitation_rejected`).
 */
export function buildBusinessActorOriginOrFilter(
  memberUserIds: readonly string[]
): string | undefined {
  const validIds = Array.from(
    new Set(memberUserIds.map((id) => id.trim()).filter((id) => SAFE_UUID_RE.test(id)))
  );
  if (validIds.length === 0) return undefined;
  return `actor_id.in.(${validIds.join(',')}),actor_id.is.null,action.eq.member.invitation_rejected`;
}
