import {
  getAuditLogs,
  getTenantMembers,
  type AppSupabaseClient,
  type AuditLogWithActor,
  type TenantMember,
} from '@kora/db';
import { resolveMemberFilterLabel } from '@/lib/audit/actor-display';
import {
  buildBusinessActorOriginOrFilter,
  isBusinessOriginatedAuditLog,
} from '@/lib/audit/origin-filter';
import {
  AUDIT_CATEGORY_MAP,
  caracasDayStartIso,
  getActionsForCategory,
  getCaracasDateKey,
  resolveAuditPeriodRange,
  translateAuditEvent,
  type AuditCategoryKey,
  type AuditEntityLookup,
  type AuditPeriodPreset,
  type TranslatedAuditEvent,
} from './audit-translator';

export interface BitacoraMemberOption {
  userId: string;
  label: string;
}

export interface BitacoraSummaryMetrics {
  totalMatchingCount: number;
  todayCount: number;
  uniqueActorsInPage: number;
  totalTeamMembers: number;
  topCategoryLabel: string | null;
  topCategoryCount: number;
  sensitiveEventsInPage: number;
}

export interface BitacoraPageData {
  events: TranslatedAuditEvent[];
  members: BitacoraMemberOption[];
  metrics: BitacoraSummaryMetrics;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
  filters: {
    preset: AuditPeriodPreset;
    from: string;
    to: string;
    periodLabel: string;
    actorId: string;
    category: 'all' | AuditCategoryKey;
  };
  error: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_PRESETS = new Set<AuditPeriodPreset>([
  'all',
  'today',
  '7d',
  '30d',
  'month',
  'custom',
]);
const VALID_CATEGORIES = new Set<AuditCategoryKey>([
  'sales',
  'cash',
  'inventory',
  'customers',
  'team',
  'settings',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function collectBatchLookupIds(logs: readonly AuditLogWithActor[]) {
  const productIds = new Set<string>();
  const customerIds = new Set<string>();
  const supplierIds = new Set<string>();
  const categoryIds = new Set<string>();
  const deliveryNoteIds = new Set<string>();

  for (const log of logs) {
    const meta = isPlainObject(log.metadata) ? log.metadata : {};
    const before = isPlainObject(meta.before) ? meta.before : null;
    const after = isPlainObject(meta.after) ? meta.after : null;
    const hasMetaName = Boolean(
      (typeof after?.name === 'string' && after.name.trim()) ||
        (typeof meta.name === 'string' && meta.name.trim()) ||
        (typeof before?.name === 'string' && before.name.trim())
    );
    const hasMetaUnit = Boolean(
      (typeof after?.unit === 'string' && after.unit.trim()) ||
        (typeof meta.unit === 'string' && meta.unit.trim()) ||
        (typeof before?.unit === 'string' && before.unit.trim())
    );

    if (log.entity_id && UUID_RE.test(log.entity_id)) {
      if (log.entity_type === 'product' && (!hasMetaName || !hasMetaUnit)) {
        productIds.add(log.entity_id);
      } else if (log.entity_type === 'customer' && !hasMetaName) {
        customerIds.add(log.entity_id);
      } else if (log.entity_type === 'supplier' && !hasMetaName) {
        supplierIds.add(log.entity_id);
      } else if (log.entity_type === 'product_category' && !hasMetaName) {
        categoryIds.add(log.entity_id);
      } else if (
        log.entity_type === 'delivery_note' &&
        meta.correlative_number === undefined
      ) {
        deliveryNoteIds.add(log.entity_id);
      }
    }

    if (typeof meta.supplier_id === 'string' && UUID_RE.test(meta.supplier_id)) {
      supplierIds.add(meta.supplier_id);
    }
    if (typeof meta.delivery_note_id === 'string' && UUID_RE.test(meta.delivery_note_id)) {
      deliveryNoteIds.add(meta.delivery_note_id);
    }

    for (const candidate of [meta.category_id, before?.category_id, after?.category_id]) {
      if (typeof candidate === 'string' && UUID_RE.test(candidate)) {
        categoryIds.add(candidate);
      }
    }
  }

  return {
    productIds: [...productIds],
    customerIds: [...customerIds],
    supplierIds: [...supplierIds],
    categoryIds: [...categoryIds],
    deliveryNoteIds: [...deliveryNoteIds],
  };
}

/**
 * Resuelve nombres de entidades referenciadas en la página actual mediante a lo sumo
 * una consulta por lote (`.in('id', ids)`) por tipo de entidad, siempre acotada al
 * `tenant_id` activo. Evita completamente consultas N+1.
 */
async function resolveBatchEntityLookups(
  supabase: AppSupabaseClient,
  tenantId: string,
  logs: readonly AuditLogWithActor[],
  members: readonly TenantMember[]
): Promise<AuditEntityLookup> {
  const membersById = new Map(members.map((member) => [member.user_id, member]));
  const ids = collectBatchLookupIds(logs);

  const [productsRes, customersRes, suppliersRes, categoriesRes, notesRes] =
    await Promise.all([
      ids.productIds.length > 0
        ? supabase
            .from('products')
            .select('id, name, unit')
            .eq('tenant_id', tenantId)
            .in('id', ids.productIds)
        : Promise.resolve({ data: null }),
      ids.customerIds.length > 0
        ? supabase
            .from('customers')
            .select('id, name')
            .eq('tenant_id', tenantId)
            .in('id', ids.customerIds)
        : Promise.resolve({ data: null }),
      ids.supplierIds.length > 0
        ? supabase
            .from('suppliers')
            .select('id, name')
            .eq('tenant_id', tenantId)
            .in('id', ids.supplierIds)
        : Promise.resolve({ data: null }),
      ids.categoryIds.length > 0
        ? supabase
            .from('product_categories')
            .select('id, name')
            .eq('tenant_id', tenantId)
            .in('id', ids.categoryIds)
        : Promise.resolve({ data: null }),
      ids.deliveryNoteIds.length > 0
        ? supabase
            .from('delivery_notes')
            .select('id, correlative_number')
            .eq('tenant_id', tenantId)
            .in('id', ids.deliveryNoteIds)
        : Promise.resolve({ data: null }),
    ]);

  const productsById = new Map<string, string>();
  const productUnitsById = new Map<string, string>();
  for (const row of (productsRes.data ?? []) as Array<{
    id: string;
    name: string;
    unit?: string | null;
  }>) {
    if (row.id && row.name) productsById.set(row.id, row.name);
    if (row.id && typeof row.unit === 'string' && row.unit.trim()) {
      productUnitsById.set(row.id, row.unit.trim());
    }
  }

  const customersById = new Map<string, string>();
  for (const row of (customersRes.data ?? []) as Array<{ id: string; name: string }>) {
    if (row.id && row.name) customersById.set(row.id, row.name);
  }

  const suppliersById = new Map<string, string>();
  for (const row of (suppliersRes.data ?? []) as Array<{ id: string; name: string }>) {
    if (row.id && row.name) suppliersById.set(row.id, row.name);
  }

  const categoriesById = new Map<string, string>();
  for (const row of (categoriesRes.data ?? []) as Array<{ id: string; name: string }>) {
    if (row.id && row.name) categoriesById.set(row.id, row.name);
  }

  const deliveryNotesById = new Map<string, string>();
  for (const row of (notesRes.data ?? []) as Array<{
    id: string;
    correlative_number: number;
  }>) {
    if (row.id && typeof row.correlative_number === 'number') {
      deliveryNotesById.set(row.id, `venta #${row.correlative_number}`);
    }
  }

  return {
    membersById,
    productsById,
    productUnitsById,
    customersById,
    suppliersById,
    categoriesById,
    deliveryNotesById,
  };
}

export async function loadBitacoraPageData(
  supabase: AppSupabaseClient,
  tenantId: string,
  rawParams: {
    preset?: string;
    from?: string;
    to?: string;
    actorId?: string;
    category?: string;
    page?: string;
  }
): Promise<BitacoraPageData> {
  const nowMs = Date.now();
  const rawPreset = (rawParams.preset ?? '').trim() as AuditPeriodPreset;
  const preset: AuditPeriodPreset = VALID_PRESETS.has(rawPreset)
    ? rawPreset
    : rawParams.from || rawParams.to
      ? 'custom'
      : 'all';

  const period = resolveAuditPeriodRange(
    preset,
    (rawParams.from ?? '').trim(),
    (rawParams.to ?? '').trim(),
    nowMs
  );

  const actorId =
    rawParams.actorId && UUID_RE.test(rawParams.actorId.trim())
      ? rawParams.actorId.trim()
      : '';

  const rawCategory = (rawParams.category ?? '').trim() as AuditCategoryKey;
  const category: 'all' | AuditCategoryKey = VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : 'all';
  const actions = getActionsForCategory(category);
  const page = Math.max(1, Number.parseInt(rawParams.page ?? '1', 10) || 1);
  const pageSize = 25;

  const todayKey = getCaracasDateKey(nowMs);
  const todayStartIso = caracasDayStartIso(todayKey);

  // Primero cargamos el padrón de miembros del negocio (activos e inactivos) para
  // aplicar el filtro de origen en PostgreSQL sin consultas N+1.
  const membersResult = await getTenantMembers(supabase, tenantId);
  const members = Array.isArray(membersResult.data) ? membersResult.data : [];
  const memberUserIds = members.map((member) => member.user_id).filter(Boolean);
  const tenantMemberIds = memberUserIds.length > 0 ? new Set(memberUserIds) : null;
  const businessOriginOrFilter = buildBusinessActorOriginOrFilter(memberUserIds);

  let todayCountQuery = supabase
    .from('audit_logs')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .gte('created_at', todayStartIso);
  if (businessOriginOrFilter) {
    todayCountQuery = todayCountQuery.or(businessOriginOrFilter);
  }

  const [auditResult, todayCountResult] = await Promise.all([
    getAuditLogs(supabase, tenantId, {
      from: period.fromIso,
      to: period.toIso,
      actorId: actorId || undefined,
      allowedActorIds: memberUserIds.length > 0 ? memberUserIds : undefined,
      actions,
      page,
      pageSize,
    }),
    todayCountQuery,
  ]);

  const fetchedLogs = auditResult.data ?? [];
  const rawLogs = fetchedLogs.filter((log) =>
    isBusinessOriginatedAuditLog(log, { tenantMemberIds })
  );
  const excludedInMemoryCount = fetchedLogs.length - rawLogs.length;
  const effectiveTotal = Math.max(0, auditResult.count - excludedInMemoryCount);
  const effectiveTotalPages = Math.max(1, Math.ceil(effectiveTotal / pageSize));
  const lookup = await resolveBatchEntityLookups(supabase, tenantId, rawLogs, members);

  const events = rawLogs.map((log) => translateAuditEvent(log, lookup, nowMs));

  const uniqueActorKeys = new Set<string>();
  const categoryCounts = new Map<AuditCategoryKey, number>();
  let sensitiveEventsInPage = 0;

  for (let idx = 0; idx < rawLogs.length; idx += 1) {
    const raw = rawLogs[idx]!;
    const translated = events[idx]!;
    uniqueActorKeys.add(raw.actor_id ?? translated.actorName);
    categoryCounts.set(
      translated.category,
      (categoryCounts.get(translated.category) ?? 0) + 1
    );
    if (translated.severity === 'critical' || translated.severity === 'important') {
      sensitiveEventsInPage += 1;
    }
  }

  let topCategoryKey: AuditCategoryKey | null = null;
  let topCategoryCount = 0;
  for (const [catKey, count] of categoryCounts.entries()) {
    if (count > topCategoryCount) {
      topCategoryKey = catKey;
      topCategoryCount = count;
    }
  }

  const memberOptions: BitacoraMemberOption[] = members.map((member) => ({
    userId: member.user_id,
    label: resolveMemberFilterLabel(member),
  }));

  return {
    events,
    members: memberOptions,
    metrics: {
      totalMatchingCount: effectiveTotal,
      todayCount: typeof todayCountResult.count === 'number' ? todayCountResult.count : 0,
      uniqueActorsInPage: uniqueActorKeys.size,
      totalTeamMembers: members.length,
      topCategoryLabel: topCategoryKey
        ? AUDIT_CATEGORY_MAP[topCategoryKey].shortLabel
        : null,
      topCategoryCount,
      sensitiveEventsInPage,
    },
    pagination: {
      page: auditResult.page,
      pageSize: auditResult.pageSize,
      total: effectiveTotal,
      totalPages: effectiveTotalPages,
      hasNextPage: auditResult.page < effectiveTotalPages,
      hasPrevPage: auditResult.hasPrevPage,
    },
    filters: {
      preset: period.preset,
      from: period.from,
      to: period.to,
      periodLabel: period.label,
      actorId,
      category,
    },
    error: Boolean(auditResult.error),
  };
}
