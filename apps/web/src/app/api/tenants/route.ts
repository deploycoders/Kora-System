import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { getAvailableTenants } from '@/lib/tenant/context';
import { backendErrorResponse } from '@/lib/errors/backend-error';

export async function GET() {
  try {
    const supabase = await createClient();
    const user = await requireAuthenticatedUser(supabase);
    const memberships = await getAvailableTenants(supabase, user);

    return Response.json({
      data: memberships.map(({ tenant_id, role, tenants }) => ({
        id: tenant_id,
        name: tenants!.name,
        rif: tenants!.rif,
        role,
      })),
    });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
