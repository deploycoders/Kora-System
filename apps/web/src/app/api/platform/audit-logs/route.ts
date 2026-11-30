import { z } from 'zod';
import { getPlatformAuditLogs } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { BackendError, backendErrorResponse } from '@/lib/errors/backend-error';

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const { searchParams } = new URL(request.url);
    const tenantId = searchParams.get('tenantId') || undefined;
    if (tenantId && !z.string().uuid().safeParse(tenantId).success) {
      throw new BackendError('VALIDATION_ERROR');
    }

    const entityType = searchParams.get('entityType')?.trim() || undefined;
    const action = searchParams.get('action')?.trim() || undefined;
    const limitParam = searchParams.get('limit');
    const limit = limitParam ? Number(limitParam) : undefined;
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 200)) {
      throw new BackendError('VALIDATION_ERROR');
    }

    const { data, error } = await getPlatformAuditLogs(supabase, {
      tenantId,
      entityType,
      action,
      limit,
    });
    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({
      data: (data ?? []).map((log) => ({
        id: log.id,
        adminUserId: log.admin_user_id,
        tenantId: log.tenant_id,
        action: log.action,
        entityType: log.entity_type,
        entityId: log.entity_id,
        metadata: log.metadata,
        createdAt: log.created_at,
      })),
    });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
