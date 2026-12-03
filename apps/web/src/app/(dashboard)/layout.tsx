import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getLatestExchangeRates } from '@kora/db';
import { logoutAction } from '@/app/actions/auth';
import QuickRateCalculator from './_components/QuickRateCalculator';
import { requireAuthenticatedUser, type AuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext, type TenantContext } from '@/lib/tenant/context';
import { tenantSelectionErrorPath } from '@/lib/tenant/selection';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

const navigationLinks = [
  { href: '/', label: 'Inicio' },
  { href: '/ventas', label: 'Ventas y Notas' },
  { href: '/tasas', label: 'Tasas de Cambio' },
  { href: '/inventario', label: 'Inventario' },
  { href: '/clientes', label: 'Clientes' },
  { href: '/caja', label: 'Cierre de Caja' },
  { href: '/reportes', label: 'Reportes' },
  { href: '/equipo', label: 'Equipo' },
  { href: '/bitacora', label: 'Bitácora' },
  { href: '/configuracion', label: 'Configuración' },
  { href: '/perfil', label: 'Mi Perfil' },
];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    redirect('/select-tenant');
  }

  const supabase = await createClient();
  let user: AuthenticatedUser;
  try {
    user = await requireAuthenticatedUser(supabase);
  } catch {
    redirect('/login');
  }

  let context: TenantContext;
  try {
    // DEF-01: el layout solo necesita el contexto de navegación. Una suscripción
    // vencida o suspendida no debe expulsar al usuario (evita el ciclo con
    // /select-tenant); las operaciones comerciales siguen restringidas en las
    // Server Actions y los RPC.
    context = await resolveTenantNavigationContext(supabase, user, tenantId);
  } catch {
    // El parámetro de error desactiva la selección automática en /select-tenant.
    redirect(tenantSelectionErrorPath('context'));
  }

  const [{ data: latestRates }] = await Promise.all([
    getLatestExchangeRates(supabase, tenantId),
  ]);

  const currentTenant = context.tenant;

  // Extraer lista limpia para la calculadora
  const distinctRatesMap = new Map<string, { currency_code: string; rate_value: number }>();
  if (latestRates && latestRates.length > 0) {
    latestRates.forEach((r: any) => {
      if (r.currency_code && r.rate_value && !distinctRatesMap.has(r.currency_code)) {
        distinctRatesMap.set(r.currency_code, {
          currency_code: r.currency_code,
          rate_value: Number(r.rate_value),
        });
      }
    });
  }
  const quickRates = Array.from(distinctRatesMap.values());

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar fijo a la izquierda */}
      <aside className="w-60 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between">
        <div>
          {/* Logo / Nombre de sistema */}
          <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between">
            <span className="font-bold text-base tracking-tight text-slate-900">KORA</span>
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider bg-slate-100 px-2 py-0.5 rounded">
              v0.1
            </span>
          </div>

          {/* Navegación */}
          <div className="p-4">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-3 mb-2">
              Módulos
            </div>
            <nav className="space-y-1">
              {navigationLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="block px-3 py-2 rounded text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>

        {/* Acciones de cuenta al fondo del sidebar */}
        <div className="p-4 border-t border-slate-200 space-y-2 bg-slate-50/50">
          <Link
            href="/select-tenant"
            className="block px-3 py-1.5 rounded text-xs font-medium text-slate-600 hover:bg-slate-200/60 transition"
          >
            Cambiar Empresa
          </Link>

          <form action={logoutAction}>
            <button
              type="submit"
              className="w-full text-left px-3 py-1.5 rounded text-xs font-medium text-red-600 hover:bg-red-50 transition"
            >
              Cerrar Sesión
            </button>
          </form>
        </div>
      </aside>

      {/* Contenedor central (Header superior + Contenido) */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Barra superior fija con datos del tenant y calculadora */}
        <header className="h-16 bg-white border-b border-slate-200 px-8 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-slate-900">
                  {currentTenant.name}
                </span>
                {currentTenant.rif && (
                  <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    RIF: {currentTenant.rif}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500">
                Rol: <span className="font-medium capitalize text-slate-700">{context.role}</span>
                <span className="mx-1.5 text-slate-300">|</span>
                <span>{user.email}</span>
              </div>
            </div>
          </div>

          {/* Acceso a calculadora en la barra superior */}
          <div>
            <QuickRateCalculator rates={quickRates} />
          </div>
        </header>

        {/* Contenido principal con padding adecuado */}
        <main className="flex-1 p-8 overflow-y-auto">
          <div className="max-w-6xl mx-auto">
            {!context.subscriptionActive && (
              <div
                role="status"
                className="mb-6 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
              >
                La suscripción de este negocio no está activa o ha vencido. Solo están disponibles
                las operaciones correctivas autorizadas (cierre de caja, anulaciones y devoluciones).
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
