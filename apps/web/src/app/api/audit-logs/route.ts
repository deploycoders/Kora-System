import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getAuditLogs, getTenantMembers } from '@kora/db';
import { isBusinessOriginatedAuditLog } from '@/lib/audit/origin-filter';

const AUDIT_ROLES = ['owner', 'admin'] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const uuidSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return NextResponse.json(
      { error: { code: 'TENANT_REQUIRED', message: 'No se encontró una empresa activa seleccionada.' } },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  let resolvedTenantId: string;
  try {
    const context = await requireTenantRole(supabase, AUDIT_ROLES, tenantId, {
      allowInactiveSubscription: true,
    });
    resolvedTenantId = context.tenant.id;
  } catch (error) {
    const backendError = toBackendError(error);
    return NextResponse.json(
      { error: { code: backendError.code, message: backendError.message } },
      { status: backendError.status }
    );
  }

  const sp = request.nextUrl.searchParams;
  const fromParam = sp.get('from')?.trim() ?? '';
  const toParam = sp.get('to')?.trim() ?? '';
  const actorIdParam = sp.get('actorId')?.trim() ?? '';
  const actionParam = sp.get('action')?.trim() ?? '';
  const entityTypeParam = sp.get('entityType')?.trim() ?? '';
  const pageParam = sp.get('page')?.trim() ?? '1';
  const pageSizeParam = sp.get('pageSize')?.trim() ?? '25';

  let fromIso: string | undefined;
  let toIso: string | undefined;

  if (fromParam) {
    if (!DATE_RE.test(fromParam) || Number.isNaN(Date.parse(`${fromParam}T00:00:00.000Z`))) {
      return NextResponse.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Fecha de inicio inválida (usa YYYY-MM-DD).' } },
        { status: 400 }
      );
    }
    fromIso = `${fromParam}T00:00:00.000Z`;
  }

  if (toParam) {
    const parsedEnd = Date.parse(`${toParam}T00:00:00.000Z`);
    if (!DATE_RE.test(toParam) || Number.isNaN(parsedEnd)) {
      return NextResponse.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Fecha de fin inválida (usa YYYY-MM-DD).' } },
        { status: 400 }
      );
    }
    toIso = new Date(parsedEnd + 24 * 60 * 60 * 1000).toISOString();
  }

  if (fromIso && toIso && Date.parse(fromIso) >= Date.parse(toIso)) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'La fecha de inicio no puede ser posterior a la fecha de fin.' } },
      { status: 400 }
    );
  }

  if (actorIdParam && !uuidSchema.safeParse(actorIdParam).success) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Identificador de actor inválido.' } },
      { status: 400 }
    );
  }

  if (actionParam.length > 100 || entityTypeParam.length > 60) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Filtro de acción o entidad demasiado largo.' } },
      { status: 400 }
    );
  }

  const page = Number.parseInt(pageParam, 10);
  const pageSize = Number.parseInt(pageSizeParam, 10);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Parámetros de paginación inválidos.' } },
      { status: 400 }
    );
  }

  const membersResult = await getTenantMembers(supabase, resolvedTenantId);
  const members = Array.isArray(membersResult.data) ? membersResult.data : [];
  const memberUserIds = members.map((member) => member.user_id).filter(Boolean);
  const tenantMemberIds = memberUserIds.length > 0 ? new Set(memberUserIds) : null;

  const result = await getAuditLogs(supabase, resolvedTenantId, {
    from: fromIso,
    to: toIso,
    actorId: actorIdParam || undefined,
    allowedActorIds: memberUserIds.length > 0 ? memberUserIds : undefined,
    action: actionParam || undefined,
    entityType: entityTypeParam || undefined,
    page,
    pageSize,
  });

  if (result.error) {
    console.error('[api/audit-logs] Could not query audit logs', result.error);
    const backendError = toBackendError(result.error);
    return NextResponse.json(
      { error: { code: backendError.code, message: backendError.message } },
      { status: backendError.status >= 400 ? backendError.status : 500 }
    );
  }

  const fetched = result.data ?? [];
  const businessLogs = fetched.filter((log) =>
    isBusinessOriginatedAuditLog(log, { tenantMemberIds })
  );
  const excludedCount = fetched.length - businessLogs.length;
  const total = Math.max(0, result.count - excludedCount);
  const totalPages = Math.max(1, Math.ceil(total / result.pageSize));

  return NextResponse.json({
    data: businessLogs,
    pagination: {
      page: result.page,
      pageSize: result.pageSize,
      total,
      totalPages,
      hasNextPage: result.page < totalPages,
      hasPrevPage: result.hasPrevPage,
    },
  });
}
