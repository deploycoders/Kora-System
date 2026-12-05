import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getCurrentProfile, getLatestExchangeRates } from '@kora/db';
import { Card, EmptyState } from '@/components/ui';
import { resolveInitialSettingsSection } from './_lib/settings-helpers';
import SettingsWorkspace from './_components/SettingsWorkspace';

function isFeatureEnabled(features: unknown, key: string): boolean {
  if (!features || typeof features !== 'object' || Array.isArray(features)) return true;
  const val = (features as Record<string, unknown>)[key];
  return val !== false;
}

export default async function ConfiguracionPage({
  searchParams,
}: {
  searchParams?: Promise<{ seccion?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para consultar o administrar su configuración."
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

  const isRoleAuthorized = context.role === 'owner' || context.role === 'admin';
  const canEdit = isRoleAuthorized && context.subscriptionActive;
  const disabledReason = !isRoleAuthorized
    ? 'Solo el propietario o un administrador puede modificar los parámetros del negocio. Puedes consultar la información y ajustar tu tema de apariencia.'
    : !context.subscriptionActive
      ? 'La edición de la configuración del negocio no está disponible mientras la suscripción no esté activa.'
      : null;

  const inventoryEnabled = isFeatureEnabled(
    context.subscription?.features_snapshot,
    'inventory'
  );

  const [profileRes, ratesRes, productsRes, categoriesRes] = await Promise.all([
    getCurrentProfile(supabase, user.id),
    getLatestExchangeRates(supabase, context.tenant.id),
    inventoryEnabled
      ? supabase
          .from('products')
          .select('stock_qty, min_stock_alert, is_active')
          .eq('tenant_id', context.tenant.id)
          .eq('is_active', true)
      : Promise.resolve({ data: null }),
    inventoryEnabled
      ? supabase
          .from('product_categories')
          .select('id', { count: 'exact', head: true })
          .eq('tenant_id', context.tenant.id)
      : Promise.resolve({ count: 0 }),
  ]);

  const usdRate = (ratesRes.data ?? []).find((row) => {
    const code = (row.currency_code ?? '').toLowerCase();
    return code === 'bcv_usd' || code === 'usd';
  });

  const activeProducts = (productsRes.data ?? []) as Array<{
    stock_qty: number;
    min_stock_alert: number | null;
    is_active: boolean;
  }>;

  let productsWithAlertCount = 0;
  let lowStockProductsCount = 0;
  for (const product of activeProducts) {
    const minAlert =
      typeof product.min_stock_alert === 'number' ? product.min_stock_alert : null;
    if (minAlert !== null && minAlert > 0) {
      productsWithAlertCount += 1;
      if (Number(product.stock_qty) <= minAlert) {
        lowStockProductsCount += 1;
      }
    }
  }

  const maxUsersRaw = context.subscription?.max_users_snapshot;
  const maxUsers =
    typeof maxUsersRaw === 'number' && Number.isFinite(maxUsersRaw) && maxUsersRaw > 0
      ? Math.trunc(maxUsersRaw)
      : null;

  return (
    <SettingsWorkspace
      initialSection={resolveInitialSettingsSection(params.seccion)}
      tenant={{
        name: context.tenant.name,
        rif: context.tenant.rif,
        defaultIva: Number(context.tenant.default_iva),
        isActive: context.tenant.is_active,
        createdAt: context.tenant.created_at,
        updatedAt: context.tenant.updated_at,
      }}
      subscription={{
        planName: context.subscription?.plan_name_snapshot ?? null,
        maxUsers,
        status: context.subscription?.status ?? null,
        active: context.subscriptionActive,
      }}
      actor={{
        role: context.role,
        fullName: profileRes.data?.full_name ?? null,
        email: profileRes.data?.email ?? user.email ?? '',
      }}
      canEdit={canEdit}
      disabledReason={disabledReason}
      regional={{
        latestUsdRate: usdRate && usdRate.rate_value !== null ? Number(usdRate.rate_value) : null,
        latestUsdRateDate: usdRate?.created_at ?? null,
      }}
      inventory={{
        enabled: inventoryEnabled,
        activeProductsCount: activeProducts.length,
        productsWithAlertCount,
        lowStockProductsCount,
        categoriesCount: typeof categoriesRes.count === 'number' ? categoriesRes.count : 0,
      }}
    />
  );
}
