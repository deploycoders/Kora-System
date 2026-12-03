import { z } from 'zod';
import { createPlatformBillingOption, getPlatformBillingOptions } from '@kora/db';
import { validateCreateBillingOptionInput } from '@kora/domain';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { BackendError, backendErrorResponse } from '@/lib/errors/backend-error';
import { parseJsonBody } from '@/lib/http/parse-json';

const rawCreateBillingOptionBodySchema = z
  .object({
    planId: z.unknown(),
    billingPeriod: z.unknown(),
    currencyCode: z.unknown(),
    priceAmount: z.unknown(),
  })
  .strict();

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const { searchParams } = new URL(request.url);
    const planIdParam = searchParams.get('planId') ?? undefined;
    if (planIdParam && !z.string().uuid().safeParse(planIdParam).success) {
      throw new BackendError('VALIDATION_ERROR', 'El identificador del plan no es válido.');
    }
    const activeOnly = searchParams.get('activeOnly') === 'true';

    const { data, error } = await getPlatformBillingOptions(supabase, planIdParam, { activeOnly });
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
    const shapeParsed = rawCreateBillingOptionBodySchema.safeParse(body);
    if (!shapeParsed.success) {
      throw new BackendError(
        'VALIDATION_ERROR',
        'Los datos de la opción de facturación no tienen un formato válido.'
      );
    }

    const validated = validateCreateBillingOptionInput(shapeParsed.data);
    if (!validated.ok) {
      throw new BackendError('VALIDATION_ERROR', validated.error);
    }

    const { data, error } = await createPlatformBillingOption(supabase, validated.data);
    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: { id: data } }, { status: 201 });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
