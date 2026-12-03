import { z } from 'zod';
import { getPlatformTenants, setPlatformTenantActive } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { BackendError, backendErrorResponse } from '@/lib/errors/backend-error';
import { parseJsonBody } from '@/lib/http/parse-json';
import { provisionPlatformTenantService } from '@/lib/platform/tenant-provisioning-service';

const createTenantBodySchema = z.object({
  name: z.string().trim().min(2).max(160),
  ownerEmail: z.string().trim().email(),
  billingOptionId: z.string().uuid(),
  rif: z.string().trim().max(40).optional(),
  defaultIva: z.number().finite().min(0).max(100).optional(),
  startsAt: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

const patchTenantActiveBodySchema = z.object({
  tenantId: z.string().uuid(),
  isActive: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get('activeOnly') === 'true';
    const search = searchParams.get('search')?.trim() || undefined;

    const { data, error } = await getPlatformTenants(supabase, { activeOnly, search });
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
    const parsed = createTenantBodySchema.safeParse(body);
    if (!parsed.success) throw new BackendError('VALIDATION_ERROR');

    const headerIdempotencyKey =
      request.headers?.get?.('idempotency-key')?.trim() || undefined;
    const result = await provisionPlatformTenantService({
      supabase,
      input: {
        ...parsed.data,
        idempotencyKey: parsed.data.idempotencyKey ?? headerIdempotencyKey,
      },
    });

    if (!result.ok) {
      return Response.json(
        {
          error: {
            code: result.code,
            message: result.error,
          },
        },
        { status: result.status }
      );
    }

    return Response.json(
      {
        data: {
          id: result.tenantId,
          ownerMode: result.ownerMode,
          activation: result.activation,
          recoveredRetry: Boolean(result.recoveredRetry || result.recoveredAfterNetworkError),
          partialActivationPending: Boolean(result.partialActivationPending),
          warning: result.warning,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return backendErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const body = await parseJsonBody(request);
    const parsed = patchTenantActiveBodySchema.safeParse(body);
    if (!parsed.success) throw new BackendError('VALIDATION_ERROR');

    const { data, error } = await setPlatformTenantActive(
      supabase,
      parsed.data.tenantId,
      parsed.data.isActive,
      parsed.data.reason
    );
    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: { id: data, isActive: parsed.data.isActive } });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
