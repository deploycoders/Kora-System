import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME, TENANT_COOKIE_OPTIONS } from '@/lib/tenant/cookie';
import { toBackendError } from '@/lib/errors/backend-error';

// POST is used for selection so a state-changing request is never performed by a link preview.
export async function POST(request: NextRequest) {
  let tenantId: string | null = null;
  try {
    const formData = await request.formData();
    const value = formData.get('tenantId');
    tenantId = typeof value === 'string' ? value : null;
  } catch {
    // Invalid form bodies follow the same safe redirect as a missing selection.
  }
  return handleSelectTenant(request, tenantId);
}

async function handleSelectTenant(request: NextRequest, tenantId: string | null) {
  const selectUrl = new URL('/select-tenant', request.url);
  const homeUrl = new URL('/', request.url);

  try {
    if (!tenantId) return NextResponse.redirect(selectUrl);
    const supabase = await createClient();
    const user = await requireAuthenticatedUser(supabase);
    await resolveTenantContext(supabase, user, tenantId);

    const response = NextResponse.redirect(homeUrl);
    response.cookies.set(TENANT_COOKIE_NAME, tenantId, TENANT_COOKIE_OPTIONS);
    return response;
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[tenant-selection] Could not validate selected tenant', error);
    }
    const destination = backendError.status === 401 ? '/login' : '/select-tenant';
    return NextResponse.redirect(new URL(destination, request.url));
  }
}
