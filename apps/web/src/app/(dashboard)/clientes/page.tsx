import Link from 'next/link';
import { cookies } from 'next/headers';
import { Lock } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getCustomers,
  getTenantCustomerPurchaseSummaries,
  type CustomerPurchaseSummaryRow,
  type CustomerRow,
} from '@kora/db';
import { Badge, Card, EmptyState, ErrorState } from '@/components/ui';
import CustomersWorkspace from './_components/CustomersWorkspace';
import { isCustomersFeatureEnabled } from './_lib/customer-helpers';

const COMMERCIAL_ROLES = new Set(['owner', 'admin', 'cajero']);

export default async function ClientesPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para gestionar el directorio de clientes y su historial comercial."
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

  if (!COMMERCIAL_ROLES.has(context.role)) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Módulo reservado para roles comerciales"
          description="La gestión de clientes está disponible para propietario, administrador y cajero."
        />
      </Card>
    );
  }

  const planName = context.subscription?.plan_name_snapshot ?? null;
  const customersEnabled = isCustomersFeatureEnabled(context.subscription?.features_snapshot);

  if (!customersEnabled) {
    return (
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary)">
              Clientes
            </h1>
            <p className="mt-1 text-xs text-(--fg-secondary)">
              Directorio de clientes e historial comercial asociado a tus notas de entrega.
            </p>
          </div>
          <Badge variant="warning">
            <Lock className="size-3" />
            No incluido en el plan actual
          </Badge>
        </div>

        <div className="rounded-xl border border-(--warning-border) bg-(--warning-bg) p-5 text-xs text-(--warning-fg) space-y-2">
          <p className="text-sm font-semibold">
            Módulo bloqueado por el plan actual{planName ? ` (${planName})` : ''}
          </p>
          <p className="leading-relaxed text-(--fg-secondary)">
            La gestión dedicada de clientes no está habilitada en la suscripción vigente de este negocio. Puedes continuar emitiendo ventas a consumidor ocasional desde Ventas o solicitar una actualización de plan al administrador de la plataforma.
          </p>
        </div>
      </Card>
    );
  }

  const activeTenantId = context.tenant.id;
  const canWriteCustomers =
    context.subscriptionActive && COMMERCIAL_ROLES.has(context.role);

  const [customersRes, summariesRes] = await Promise.all([
    getCustomers(supabase, activeTenantId),
    getTenantCustomerPurchaseSummaries(supabase, activeTenantId),
  ]);

  if (customersRes.error) {
    return (
      <Card className="p-6">
        <ErrorState
          title="No pudimos cargar los clientes"
          description="Ocurrió un error al consultar el directorio de clientes del negocio. Recarga la página para reintentar."
          action={
            <Link
              href="/clientes"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Reintentar
            </Link>
          }
        />
      </Card>
    );
  }

  const customers = (customersRes.data ?? []) as CustomerRow[];
  const purchaseSummaries = (summariesRes.data ?? []) as CustomerPurchaseSummaryRow[];

  const readOnlyReason = !context.subscriptionActive
    ? 'Tu suscripción no está activa en este momento. Puedes consultar el directorio y el historial en modo solo lectura.'
    : null;

  return (
    <CustomersWorkspace
      customers={customers}
      purchaseSummaries={purchaseSummaries}
      canWriteCustomers={canWriteCustomers}
      readOnlyReason={readOnlyReason}
    />
  );
}
