import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import {
  getCustomers,
  getDeliveryNotes,
  getOpenCashRegister,
  getProductCategories,
  getProducts,
  type AppRole,
  type CustomerRow,
  type ProductCategoryRow,
  type ProductRow,
} from '@kora/db';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { loadTenantEffectiveRates } from '@/lib/rates/tenant-rates-resolver';
import { Card, EmptyState } from '@/components/ui';
import VentasWorkspace, { type VentasTabMode } from './_components/VentasWorkspace';
import type { DeliveryNoteListRow } from './_lib/sales-helpers';

function isCustomersFeatureEnabled(featuresSnapshot: unknown): boolean {
  if (!featuresSnapshot || typeof featuresSnapshot !== 'object' || Array.isArray(featuresSnapshot)) {
    return true;
  }
  const map = featuresSnapshot as Record<string, unknown>;
  if ('customers' in map && map.customers === false) {
    return false;
  }
  return true;
}

export default async function VentasPage({
  searchParams,
}: {
  searchParams?: Promise<{ modo?: string }>;
}) {
  const resolvedParams = searchParams ? await searchParams : {};
  const initialMode: VentasTabMode =
    resolvedParams?.modo === 'nueva' ? 'nueva' : 'historial';

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  const supabase = await createClient();

  let defaultIva = 16;
  let activeTenantId: string | undefined;
  let subscriptionActive = true;
  let role: AppRole = 'owner';
  let customersEnabled = true;

  if (tenantId) {
    try {
      const user = await requireAuthenticatedUser(supabase);
      // DEF-01: con suscripción inactiva se mantiene visible el historial para las
      // operaciones correctivas (anulación/reembolso) autorizadas por el servidor.
      const context = await resolveTenantNavigationContext(supabase, user, tenantId);
      activeTenantId = context.tenant.id;
      subscriptionActive = context.subscriptionActive;
      defaultIva = Number(context.tenant.default_iva);
      role = context.role;
      customersEnabled = isCustomersFeatureEnabled(context.subscription?.features_snapshot);
    } catch {
      defaultIva = 16;
    }
  }

  if (role === 'almacen') {
    return (
      <Card className="p-6">
        <EmptyState
          title="Módulo reservado para roles comerciales"
          description="El registro y consulta de notas de entrega está disponible para propietario, administrador y cajero."
        />
      </Card>
    );
  }

  const canSell =
    Boolean(activeTenantId) &&
    subscriptionActive &&
    (role === 'owner' || role === 'admin' || role === 'cajero');
  const canVoid = role === 'owner' || role === 'admin';

  const [
    notesRes,
    openCashRes,
    productsRes,
    categoriesRes,
    customersRes,
    ratesBundle,
  ] = await Promise.all([
    activeTenantId
      ? getDeliveryNotes(supabase, activeTenantId, { limit: 60 })
      : Promise.resolve({ data: [] as DeliveryNoteListRow[] }),
    activeTenantId
      ? getOpenCashRegister(supabase, activeTenantId)
      : Promise.resolve({ data: null }),
    canSell && activeTenantId
      ? getProducts(supabase, activeTenantId)
      : Promise.resolve({ data: [] as ProductRow[] }),
    canSell && activeTenantId
      ? getProductCategories(supabase, activeTenantId)
      : Promise.resolve({ data: [] as ProductCategoryRow[] }),
    activeTenantId && customersEnabled
      ? getCustomers(supabase, activeTenantId)
      : Promise.resolve({ data: [] as CustomerRow[] }),
    canSell && activeTenantId
      ? loadTenantEffectiveRates(supabase, activeTenantId)
      : Promise.resolve(null),
  ]);

  const deliveryNotes = (notesRes.data ?? []) as DeliveryNoteListRow[];
  const products = (productsRes.data ?? []) as ProductRow[];
  const categories = (categoriesRes.data ?? []) as ProductCategoryRow[];
  const customers = (customersRes.data ?? []) as CustomerRow[];
  const defaultBcvRate = ratesBundle?.bcvUsdRate?.rate_value;
  const defaultBcvRateSource = ratesBundle?.bcvUsdRate?.source_label;
  const defaultBcvRateDate =
    ratesBundle?.bcvUsdRate?.effective_date ?? ratesBundle?.bcvUsdRate?.updated_at;
  const hasOpenCash = Boolean(openCashRes.data);

  return (
    <VentasWorkspace
      initialMode={initialMode}
      notes={deliveryNotes}
      products={products}
      categories={categories}
      customers={customers}
      customersEnabled={customersEnabled}
      defaultIva={defaultIva}
      defaultBcvRate={defaultBcvRate}
      defaultBcvRateSource={defaultBcvRateSource}
      defaultBcvRateDate={defaultBcvRateDate}
      canOverrideRate={role === 'owner' || role === 'admin'}
      canSell={canSell}
      canVoid={canVoid}
      hasOpenCash={hasOpenCash}
    />
  );
}
