import Link from 'next/link';
import { cookies } from 'next/headers';
import { ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { Card, EmptyState, ErrorState } from '@/components/ui';
import { loadBitacoraPageData } from './_lib/load-bitacora';
import BitacoraWorkspace from './_components/BitacoraWorkspace';

export default async function BitacoraPage({
  searchParams,
}: {
  searchParams?: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    actorId?: string;
    category?: string;
    page?: string;
  }>;
}) {
  const params = (await searchParams) ?? {};
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para consultar el historial de actividades."
          action={
            <Link
              href="/select-tenant"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Seleccionar negocio
            </Link>
          }
        />
      </Card>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);
  const isAuthorized = context.role === 'owner' || context.role === 'admin';

  if (!isAuthorized) {
    return (
      <Card className="p-6">
        <EmptyState
          icon={<ShieldAlert className="size-4" />}
          title="Acceso reservado a administración"
          description="La bitácora de actividades del negocio está disponible exclusivamente para los roles Propietario y Administrador."
        />
      </Card>
    );
  }

  const data = await loadBitacoraPageData(supabase, context.tenant.id, params);

  if (data.error) {
    return (
      <Card className="p-6">
        <ErrorState
          title="No pudimos cargar la bitácora"
          description="Ocurrió un problema temporal al consultar el historial de actividades del negocio. Intenta recargar la página."
          action={
            <Link
              href="/bitacora"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Reintentar
            </Link>
          }
        />
      </Card>
    );
  }

  return <BitacoraWorkspace data={data} />;
}
