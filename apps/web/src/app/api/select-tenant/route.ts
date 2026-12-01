import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { tenantSelectionErrorPath } from '@/lib/tenant/selection';
import { TENANT_COOKIE_NAME, TENANT_COOKIE_OPTIONS } from '@/lib/tenant/cookie';
import { toBackendError } from '@/lib/errors/backend-error';

// POST is used for selection so a state-changing request is never performed by a link preview.
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    // La sesión se comprueba antes de leer el cuerpo del formulario.
    const user = await requireAuthenticatedUser(supabase);

    let tenantId: string | null = null;
    try {
      const formData = await request.formData();
      const value = formData.get('tenantId');
      tenantId = typeof value === 'string' ? value.trim() || null : null;
    } catch {
      // Invalid form bodies follow the same safe redirect as a missing selection.
    }

    if (!tenantId) {
      return NextResponse.redirect(new URL(tenantSelectionErrorPath('selection'), request.url));
    }

    // La selección no depende del estado de la suscripción (DEF-01); sí exige
    // membresía activa y negocio activo. El acceso comercial se sigue validando
    // en cada Server Action y RPC.
    const context = await resolveTenantNavigationContext(supabase, user, tenantId);

    const response = NextResponse.redirect(new URL('/', request.url));
    response.cookies.set(TENANT_COOKIE_NAME, context.tenant.id, TENANT_COOKIE_OPTIONS);
    return response;
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[tenant-selection] Could not validate selected tenant', error);
    }
    // El parámetro de error desactiva la selección automática y evita redirecciones circulares.
    const destination =
      backendError.status === 401 ? '/login' : tenantSelectionErrorPath('selection');
    return NextResponse.redirect(new URL(destination, request.url));
  }
}
