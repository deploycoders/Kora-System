import { z } from 'zod';
import { createPlatformBillingOption, getPlatformBillingOptions } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { BackendError, backendErrorResponse } from '@/lib/errors/backend-error';
import { parseJsonBody } from '@/lib/http/parse-json';

const createBillingOptionBodySchema = z.object({
  planId: z.string().uuid(),
  billingPeriod: z.enum(['monthly', 'quarterly', 'semiannual', 'annual']),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{3,10}$/),
  priceAmount: z.number().finite().nonnegative(),
});

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    await requirePlatformAdmin(supabase);

    const { searchParams } = new URL(request.url);
    const planIdParam = searchParams.get('planId') ?? undefined;
    if (planIdParam && !z.string().uuid().safeParse(planIdParam).success) {
      throw new BackendError('VALIDATION_ERROR');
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
    const parsed = createBillingOptionBodySchema.safeParse(body);
    if (!parsed.success) throw new BackendError('VALIDATION_ERROR');

    const { data, error } = await createPlatformBillingOption(supabase, parsed.data);
    if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });

    return Response.json({ data: { id: data } }, { status: 201 });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
