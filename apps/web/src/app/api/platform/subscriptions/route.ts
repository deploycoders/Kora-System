import { z } from 'zod';
import {
  assignPlatformSubscription,
  getPlatformTenantSubscriptions,
  replacePlatformSubscription,
  setPlatformSubscriptionStatus,
} from '@kora/db';
import { parseSubscriptionReplacementMode } from '@kora/domain';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { BackendError, backendErrorResponse } from '@/lib/errors/backend-error';
import { parseJsonBody } from '@/lib/http/parse-json';

const subscriptionWriteSchema = z.object({
  mode: z.enum(['assign', 'replace']),
  applyMode: z.string().trim().optional(),
  tenantId: z.string().uuid(),
  billingOptionId: z.string().uuid(),
  startsAt: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional(),
});

const subscriptionStatusSchema = z.object({
  tenantId: z.string().uuid(),
  newStatus: z.enum(['active', 'suspended', 'cancelled']),
  reason: z.string().trim().max(500).optional(),
});

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const { searchParams } = new URL(request.url);
    const tenantId = searchParams.get('tenantId');
    if (!tenantId || !z.string().uuid().safeParse(tenantId).success) {
      throw new BackendError('VALIDATION_ERROR');
    }

    const { data, error } = await getPlatformTenantSubscriptions(supabase, tenantId);
    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: data ?? [] });
  } catch (error) {
    return backendErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const body = await parseJsonBody(request);
    const parsed = subscriptionWriteSchema.safeParse(body);
    if (!parsed.success) throw new BackendError('VALIDATION_ERROR');

    let data: string | null = null;
    let error: unknown = null;

    if (parsed.data.mode === 'assign') {
      ({ data, error } = await assignPlatformSubscription(supabase, parsed.data));
    } else {
      const replacementModeResult =
        parsed.data.applyMode !== undefined
          ? parseSubscriptionReplacementMode(parsed.data.applyMode)
          : ({ ok: true, value: 'scheduled' } as const);
      if (!replacementModeResult.ok) {
        throw new BackendError('VALIDATION_ERROR', replacementModeResult.error);
      }
      ({ data, error } = await replacePlatformSubscription(supabase, {
        tenantId: parsed.data.tenantId,
        billingOptionId: parsed.data.billingOptionId,
        notes: parsed.data.notes ?? null,
        mode: replacementModeResult.value,
      }));
    }

    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: { id: data } }, { status: 201 });
  } catch (error) {
    return backendErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const body = await parseJsonBody(request);
    const parsed = subscriptionStatusSchema.safeParse(body);
    if (!parsed.success) throw new BackendError('VALIDATION_ERROR');

    const { data, error } = await setPlatformSubscriptionStatus(supabase, parsed.data);
    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: { id: data } });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
