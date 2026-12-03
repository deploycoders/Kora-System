import { z } from 'zod';
import {
  createPlatformPlan,
  getPlatformBillingOptions,
  getPlatformPlans,
  type Json,
} from '@kora/db';
import {
  POS_BASIC_PLAN_FEATURES,
  canonicalPlanFeaturesInputSchema,
  validateCreatePlanMetadata,
} from '@kora/domain';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { BackendError, backendErrorResponse } from '@/lib/errors/backend-error';
import { parseJsonBody } from '@/lib/http/parse-json';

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

const createPlanRawObjectSchema = z
  .object({
    code: z.unknown(),
    name: z.unknown(),
    description: z.unknown(),
    maxUsers: z.unknown(),
    features: z.unknown().optional(),
  })
  .strict();

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const body = await parseJsonBody(request);
    const shapeParsed = createPlanRawObjectSchema.safeParse(body);
    if (!shapeParsed.success) {
      throw new BackendError('VALIDATION_ERROR', 'Los datos del plan no son válidos.');
    }

    const meta = validateCreatePlanMetadata(shapeParsed.data);
    if (!meta.ok) {
      throw new BackendError('VALIDATION_ERROR', meta.error);
    }

    let resolvedFeatures = { ...POS_BASIC_PLAN_FEATURES };
    if (shapeParsed.data.features !== undefined) {
      const featuresParsed = canonicalPlanFeaturesInputSchema.safeParse(shapeParsed.data.features);
      if (!featuresParsed.success) {
        throw new BackendError(
          'VALIDATION_ERROR',
          'Las funcionalidades del plan están mal configuradas.'
        );
      }
      resolvedFeatures = featuresParsed.data;
    }

    const { data, error } = await createPlatformPlan(supabase, {
      code: meta.data.code,
      name: meta.data.name,
      description: meta.data.description,
      maxUsers: meta.data.maxUsers,
      features: resolvedFeatures as Json,
    });

    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: { id: data } }, { status: 201 });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
