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

export type AuditLogQueryOptions = {
  from?: string;
  to?: string;
  actorId?: string;
  action?: string;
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
  }
  if (options.action) {
    query = query.eq('action', options.action);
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
