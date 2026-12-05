import type { AppSupabaseClient } from '../client/server';
import type { Database } from '../types/database';

export type AuditLogRow = Database['public']['Tables']['audit_logs']['Row'];

export type AuditLogWithActor = AuditLogRow & {
  profiles?: {
    id: string;
    full_name: string | null;
    email: string | null;
  } | null;
};

const SAFE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AuditLogQueryOptions = {
  from?: string;
  to?: string;
  actorId?: string;
  /**
   * Padrón de `user_id` pertenecientes al negocio (`tenant_memberships`).
   * Cuando se indica, excluye en PostgreSQL registros generados por actores
   * externos al negocio (por ejemplo `platform_admin`), preservando eventos
   * sin actor (`actor_id IS NULL`) y rechazos de invitación del invitado.
   */
  allowedActorIds?: readonly string[];
  action?: string;
  actions?: readonly string[];
  entityType?: string;
  page?: number;
  pageSize?: number;
};

export type PaginatedAuditLogsResult = {
  data: AuditLogWithActor[] | null;
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  error: unknown;
};

/**
 * Consulta la bitácora de auditoría del negocio con filtros, paginación real en
 * servidor y orden estable (`created_at DESC, id DESC`), siempre acotada por `tenant_id`.
 */
export async function getAuditLogs(
  client: AppSupabaseClient,
  tenantId: string,
  options: AuditLogQueryOptions = {}
): Promise<PaginatedAuditLogsResult> {
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? 25)));
  const rangeFrom = (page - 1) * pageSize;
  const rangeTo = rangeFrom + pageSize - 1;

  const validAllowedActorIds =
    options.allowedActorIds && options.allowedActorIds.length > 0
      ? Array.from(
          new Set(
            options.allowedActorIds
              .map((id) => id.trim())
              .filter((id) => SAFE_UUID_RE.test(id))
          )
        )
      : null;

  if (options.actorId && validAllowedActorIds && !validAllowedActorIds.includes(options.actorId)) {
    return {
      data: [],
      count: 0,
      page,
      pageSize,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
      error: null,
    };
  }

  let query = client
    .from('audit_logs')
    .select(
      `
      *,
      profiles!audit_logs_actor_id_fkey (
        id,
        full_name,
        email
      )
    `,
      { count: 'exact' }
    )
    .eq('tenant_id', tenantId);

  if (options.from) {
    query = query.gte('created_at', options.from);
  }
  if (options.to) {
    query = query.lt('created_at', options.to);
  }
  if (options.actorId) {
    query = query.eq('actor_id', options.actorId);
  } else if (validAllowedActorIds && validAllowedActorIds.length > 0) {
    query = query.or(
      `actor_id.in.(${validAllowedActorIds.join(',')}),actor_id.is.null,action.eq.member.invitation_rejected`
    );
  }
  if (options.action) {
    query = query.eq('action', options.action);
  } else if (options.actions && options.actions.length > 0) {
    query = query.in('action', [...options.actions]);
  }
  if (options.entityType) {
    query = query.eq('entity_type', options.entityType);
  }

  query = query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(rangeFrom, rangeTo);

  const { data, count, error } = await query;
  const total = typeof count === 'number' ? count : (data?.length ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    data: (data as unknown as AuditLogWithActor[] | null) ?? null,
    count: total,
    page,
    pageSize,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
    error,
  };
}
