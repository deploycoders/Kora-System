import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Lock } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getCustomerById,
  getCustomerProductPurchaseSummary,
  getCustomerPurchaseHistory,
  getCustomerPurchaseSummary,
  getCustomers,
  type CustomerProductPurchaseSummaryRow,
  type CustomerPurchaseHistoryRow,
  type CustomerPurchaseSummaryRow,
  type CustomerRow,
} from '@kora/db';
import { Badge, Card, EmptyState } from '@/components/ui';
import CustomerDetailView from '../_components/CustomerDetailView';
import { isCustomersFeatureEnabled } from '../_lib/customer-helpers';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMERCIAL_ROLES = new Set(['owner', 'admin', 'cajero']);

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    notFound();
  }

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para consultar el perfil del cliente."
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
          title="Perfil reservado para roles comerciales"
          description="La consulta de clientes está disponible para propietario, administrador y cajero."
        />
      </Card>
    );
  }

  const customersEnabled = isCustomersFeatureEnabled(context.subscription?.features_snapshot);
  if (!customersEnabled) {
    return (
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold text-(--fg-primary)">Clientes</h1>
          <Badge variant="warning">
            <Lock className="size-3" />
            No incluido en el plan actual
          </Badge>
        </div>
        <p className="text-xs text-(--fg-secondary)">
          La gestión y consulta de clientes no está habilitada en la suscripción actual del negocio.
        </p>
      </Card>
    );
  }

  const activeTenantId = context.tenant.id;
  const canWriteCustomers =
    context.subscriptionActive && COMMERCIAL_ROLES.has(context.role);

  const [customerRes, allCustomersRes, summaryRes, historyRes, topProductsRes] =
    await Promise.all([
      getCustomerById(supabase, activeTenantId, id),
      canWriteCustomers
        ? getCustomers(supabase, activeTenantId)
        : Promise.resolve({ data: [] as CustomerRow[], error: null }),
      getCustomerPurchaseSummary(supabase, activeTenantId, id),
      getCustomerPurchaseHistory(supabase, activeTenantId, id),
      getCustomerProductPurchaseSummary(supabase, activeTenantId, id),
    ]);

  const customer = (customerRes.data ?? null) as CustomerRow | null;
  if (!customer) {
    notFound();
  }

  const existingCustomers = ((allCustomersRes.data ?? []) as CustomerRow[]).map((c) => ({
    id: c.id,
    name: c.name,
    document_id: c.document_id,
  }));
  const summaryRows = (summaryRes.data ?? []) as CustomerPurchaseSummaryRow[];
  const summary = summaryRows[0] ?? null;
  const history = (historyRes.data ?? []) as CustomerPurchaseHistoryRow[];
  const topProducts = (topProductsRes.data ?? []) as CustomerProductPurchaseSummaryRow[];

  return (
    <CustomerDetailView
      customer={customer}
      existingCustomers={existingCustomers}
      summary={summary}
      history={history}
      topProducts={topProducts}
      canWriteCustomers={canWriteCustomers}
    />
  );
}
