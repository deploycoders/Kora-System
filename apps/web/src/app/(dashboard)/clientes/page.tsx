import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export default async function ClientesPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  let planName: string | null = null;
  let customersEnabled = true;

  if (tenantId) {
    try {
      const supabase = await createClient();
      const user = await requireAuthenticatedUser(supabase);
      const context = await resolveTenantNavigationContext(supabase, user, tenantId);
      planName = context.subscription?.plan_name_snapshot ?? null;
      const snapshot = context.subscription?.features_snapshot;
      if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)) {
        if ((snapshot as Record<string, unknown>).customers === false) {
          customersEnabled = false;
        }
      }
    } catch {
      // Mantiene estado seguro por defecto si no se resuelve el contexto
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Control de Clientes</h2>
          <p className="text-sm text-slate-500">
            Directorio de clientes, historial crediticio y cuentas por cobrar asociadas a tus notas de entrega.
          </p>
        </div>
        {!customersEnabled && (
          <span className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
            No incluido en el plan actual
          </span>
        )}
      </div>

      {!customersEnabled ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-xs text-amber-950 space-y-2">
          <p className="font-semibold text-sm">
            Módulo bloqueado por el plan actual{planName ? ` (${planName})` : ''}
          </p>
          <p>
            La gestión dedicada de clientes no está habilitada en la suscripción vigente de este negocio. Puedes continuar emitiendo ventas a consumidor ocasional desde el módulo de Ventas, o solicitar una actualización de plan al administrador de la plataforma.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          El módulo de Clientes está habilitado en tu plan y reservado para una iteración posterior de gestión de cartera y cuentas por cobrar.
        </div>
      )}
    </div>
  );
}
