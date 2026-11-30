import { cookies } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantContext } from '@/lib/tenant/context';
import {
  backendErrorResponse,
  BackendError,
} from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME, TENANT_COOKIE_OPTIONS } from '@/lib/tenant/cookie';

const selectionSchema = z.object({ tenantId: z.string().uuid() });

function contextResponse(context: Awaited<ReturnType<typeof resolveTenantContext>>) {
  return {
    id: context.tenant.id,
    name: context.tenant.name,
    rif: context.tenant.rif,
    role: context.role,
    membershipId: context.membership.id,
    subscription: context.subscription
      ? {
          status: context.subscription.status,
          planCode: context.subscription.plan_code_snapshot,
          planName: context.subscription.plan_name_snapshot,
          maxUsers: context.subscription.max_users_snapshot,
          expiresAt: context.subscription.expires_at,
        }
      : null,
  };
}

export async function GET() {
  try {
    const supabase = await createClient();
    const user = await requireAuthenticatedUser(supabase);
    const cookieStore = await cookies();
    const selectedTenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
    const context = await resolveTenantContext(supabase, user, selectedTenantId);

    if (!selectedTenantId) {
      cookieStore.set(TENANT_COOKIE_NAME, context.tenant.id, TENANT_COOKIE_OPTIONS);
    }

    return Response.json({ data: contextResponse(context) });
  } catch (error) {
    return backendErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = selectionSchema.safeParse(body);
    if (!parsed.success) throw new BackendError('VALIDATION_ERROR');

    const supabase = await createClient();
    const user = await requireAuthenticatedUser(supabase);
    const context = await resolveTenantContext(supabase, user, parsed.data.tenantId);
    const cookieStore = await cookies();
    cookieStore.set(TENANT_COOKIE_NAME, context.tenant.id, TENANT_COOKIE_OPTIONS);

    return Response.json({ data: contextResponse(context) });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
