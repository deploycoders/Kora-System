import { z } from 'zod';
import {
  createPlatformPlan,
  getPlatformBillingOptions,
  getPlatformPlans,
  type Json,
} from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { BackendError, backendErrorResponse } from '@/lib/errors/backend-error';
import { parseJsonBody } from '@/lib/http/parse-json';

const createPlanBodySchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(1).max(500),
  maxUsers: z.number().int().min(1).max(10000),
  features: z.record(z.unknown()).optional(),
});

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get('activeOnly') === 'true';

    const [{ data: plans, error: plansError }, { data: billingOptions, error: optionsError }] =
      await Promise.all([
        getPlatformPlans(supabase, { activeOnly }),
        getPlatformBillingOptions(supabase, undefined, { activeOnly }),
      ]);

    if (plansError) throw new BackendError('SUPABASE_ERROR', undefined, { cause: plansError });
    if (optionsError) throw new BackendError('SUPABASE_ERROR', undefined, { cause: optionsError });

    return Response.json({
      data: {
        plans: plans ?? [],
        billingOptions: billingOptions ?? [],
      },
    });
  } catch (error) {
    return backendErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const body = await parseJsonBody(request);
    const parsed = createPlanBodySchema.safeParse(body);
    if (!parsed.success) throw new BackendError('VALIDATION_ERROR');

    const { data, error } = await createPlatformPlan(supabase, {
      code: parsed.data.code,
      name: parsed.data.name,
      description: parsed.data.description,
      maxUsers: parsed.data.maxUsers,
      features: (parsed.data.features ?? {}) as Json,
    });

    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: { id: data } }, { status: 201 });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
