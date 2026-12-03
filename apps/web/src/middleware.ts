import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { Database } from '@kora/db';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return response;
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // Re-valida el token de sesión con el servidor Auth de Supabase
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname === '/login';
  const isActivateAccessPage =
    pathname === '/activar-acceso' ||
    pathname.startsWith('/activar-acceso/') ||
    pathname === '/invitations/accept';
  const isSelectTenantPage = pathname === '/select-tenant';
  const isPlatformRoute = pathname.startsWith('/platform');
  // Excluir rutas API, activación de acceso y auth de la lógica de redirección de páginas
  const isApiRoute = pathname.startsWith('/api');
  const isAuthCallback = pathname.startsWith('/auth');
  const isPublic = isLoginPage || isActivateAccessPage || isAuthCallback || isApiRoute;

  // Sin sesión: redirigir a /login (excepto rutas públicas)
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  // Con sesión en /login: redirigir según tenga o no cookie de tenant
  if (user && isLoginPage) {
    const selectedTenant = request.cookies.get('kora_tenant_id')?.value;
    const url = request.nextUrl.clone();
    url.pathname = selectedTenant ? '/' : '/select-tenant';
    return NextResponse.redirect(url);
  }

  // Con sesión, en ruta operativa de dashboard (no /platform), sin cookie de tenant
  if (user && !isPublic && !isSelectTenantPage && !isPlatformRoute) {
    const selectedTenant = request.cookies.get('kora_tenant_id')?.value;
    if (!selectedTenant) {
      const url = request.nextUrl.clone();
      url.pathname = '/select-tenant';
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Coincidir con todas las rutas excepto:
     * - _next/static (archivos estáticos)
     * - _next/image (optimización de imágenes)
     * - favicon.ico, extensiones de archivo de medios
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
