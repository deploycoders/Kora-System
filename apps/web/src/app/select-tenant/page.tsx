import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAvailableTenants } from '@/lib/tenant/context';
import { requireAuthenticatedUser, type AuthenticatedUser } from '@/lib/auth/session';
import { isPlatformAdmin, type TenantMembershipWithTenant } from '@kora/db';
import { selectTenantAction, logoutAction } from '@/app/actions/auth';
import AutoSelectForm from './_components/AutoSelectForm';
import {
  parseTenantSelectionError,
  shouldAutoSelectTenant,
  tenantSelectionErrorMessage,
  TENANT_SELECTION_ERROR_PARAM,
} from '@/lib/tenant/selection';

export default async function SelectTenantPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const selectionError = parseTenantSelectionError(
    (await searchParams)[TENANT_SELECTION_ERROR_PARAM]
  );
  const supabase = await createClient();
  let user: AuthenticatedUser;
  try {
    user = await requireAuthenticatedUser(supabase);
  } catch {
    redirect('/login');
  }

  const { data: isGlobalAdmin } = await isPlatformAdmin(supabase);

  let memberships: TenantMembershipWithTenant[];
  let membershipError = false;
  try {
    memberships = await getAvailableTenants(supabase, user);
  } catch (error) {
    console.error('[tenant-selection] Could not load memberships', error);
    memberships = [];
    membershipError = true;
  }

  // Un solo tenant activo: mostrar AutoSelectForm que hace POST a /api/select-tenant
  // sin exponer el tenantId en la query string del navegador. Se desactiva tras un
  // fallo de selección o de contexto para evitar redirecciones circulares (DEF-01).
  if (
    shouldAutoSelectTenant({
      isGlobalAdmin: Boolean(isGlobalAdmin),
      membershipError,
      membershipCount: memberships.length,
      selectionError,
    }) &&
    memberships[0]?.tenants
  ) {
    const { id, name } = memberships[0].tenants;
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="mb-4 text-xl font-bold text-slate-900">Kora</h1>
          <AutoSelectForm tenantId={id} tenantName={name} />
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Selecciona una Empresa</h1>
        <p className="mt-1 text-sm text-slate-500">
          Tu cuenta ({user.email}) tiene acceso a las siguientes empresas:
        </p>

        {isGlobalAdmin && (
          <Link href="/platform" className="mt-5 flex items-center justify-between rounded-lg bg-slate-900 px-4 py-3 text-sm font-medium text-white hover:bg-slate-700">
            <span>Administración global de Kora</span><span aria-hidden="true">→</span>
          </Link>
        )}

        {membershipError && (
          <div className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700 border border-red-200">
            No fue posible consultar tus negocios. Intenta nuevamente.
          </div>
        )}

        {selectionError && (
          <div role="alert" className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900 border border-amber-200">
            {tenantSelectionErrorMessage(selectionError)}
          </div>
        )}

        <div className="mt-6 space-y-3">
          {memberships.length > 0 ? (
            memberships.map((m) => {
              const tenant = m.tenants;
              if (!tenant) return null;
              return (
                <form
                  key={m.id}
                  action={async () => {
                    'use server';
                    await selectTenantAction(tenant.id);
                  }}
                >
                  <button
                    type="submit"
                    className="w-full text-left flex items-center justify-between rounded-lg border border-slate-200 p-4 hover:border-slate-400 hover:bg-slate-50 transition"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{tenant.name}</p>
                      <p className="text-xs text-slate-500">
                        RIF: {tenant.rif || 'N/A'} · Rol:{' '}
                        <span className="font-medium capitalize">{m.role}</span>
                      </p>
                    </div>
                    <span className="text-sm font-medium text-blue-600">Entrar &rarr;</span>
                  </button>
                </form>
              );
            })
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              No tienes empresas o membresías activas. Contacta al administrador del sistema.
            </div>
          )}
        </div>

        <div className="mt-6 border-t border-slate-100 pt-4 flex justify-between items-center text-xs">
          <span className="text-slate-400">¿Deseas salir?</span>
          <form action={logoutAction}>
            <button type="submit" className="text-red-600 hover:underline">
              Cerrar Sesión
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
