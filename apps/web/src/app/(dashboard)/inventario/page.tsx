import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getInventoryMovements,
  getProductCategories,
  getProducts,
  getProductStockAlerts,
  getSuppliers,
  getTenantMembers,
  type ProductCategoryRow,
  type ProductRow,
  type ProductStockAlertRow,
  type SupplierRow,
} from '@kora/db';
import {
  normalizeInventorySearchQuery,
  parseInventoryStockFilter,
} from '@/lib/inventory/catalog-filters';
import { parseInventoryCategoryFilter } from '@/lib/inventory/category-filter';
import { Card, EmptyState } from '@/components/ui';
import InventoryWorkspace, { type InventoryTab } from './_components/InventoryWorkspace';
import type {
  InventoryMovementWithRelations,
  InventoryStockLevelFilter,
} from './_lib/inventory-helpers';

const WRITE_ROLES = new Set(['owner', 'admin', 'almacen']);

type TenantMemberLike = {
  user_id: string;
  profiles?: { full_name?: string | null; email?: string | null } | null;
};

export default async function InventarioPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; stock?: string; tab?: string }>;
}) {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para gestionar el catálogo, existencias y kardex."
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
  const activeTenantId = context.tenant.id;
  const canWriteInventory =
    context.subscriptionActive && WRITE_ROLES.has(context.role);

  const resolvedSearchParams = await searchParams;
  const initialQuery = normalizeInventorySearchQuery(resolvedSearchParams.q);
  const parsedCategory = parseInventoryCategoryFilter(resolvedSearchParams.category);
  const initialCategory =
    parsedCategory.kind === 'uncategorized'
      ? 'uncategorized'
      : parsedCategory.kind === 'category'
        ? parsedCategory.categoryId
        : 'all';
  const parsedStock = parseInventoryStockFilter(resolvedSearchParams.stock);
  const initialStockLevel: InventoryStockLevelFilter =
    parsedStock === 'low' ? 'low' : parsedStock === 'out' ? 'out' : 'all';
  const rawTab = (resolvedSearchParams.tab ?? '').trim().toLowerCase();
  const initialTab: InventoryTab =
    rawTab === 'alerts' ? 'alerts' : rawTab === 'kardex' ? 'kardex' : 'catalog';

  const [productsRes, categoriesRes, alertsRes, movementsRes, suppliersRes, membersRes] =
    await Promise.all([
      getProducts(supabase, activeTenantId),
      getProductCategories(supabase, activeTenantId),
      getProductStockAlerts(supabase, activeTenantId),
      getInventoryMovements(supabase, activeTenantId, { limit: 150 }),
      canWriteInventory
        ? getSuppliers(supabase, activeTenantId, { active: true })
        : Promise.resolve({ data: [] as SupplierRow[], error: null }),
      getTenantMembers(supabase, activeTenantId),
    ]);

  const products = (productsRes.data ?? []) as ProductRow[];
  const categories = (categoriesRes.data ?? []) as ProductCategoryRow[];
  const alerts = (alertsRes.data ?? []) as ProductStockAlertRow[];
  const movements = (movementsRes.data ?? []) as unknown as InventoryMovementWithRelations[];
  const suppliers = (suppliersRes.data ?? []) as SupplierRow[];

  const actorNames: Record<string, string> = {};
  for (const member of (membersRes.data ?? []) as unknown as TenantMemberLike[]) {
    const label = member.profiles?.full_name?.trim() || member.profiles?.email?.trim();
    if (member.user_id && label) {
      actorNames[member.user_id] = label;
    }
  }
  if (user.id && !actorNames[user.id]) {
    actorNames[user.id] = user.email ?? 'Usuario actual';
  }

  const readOnlyReason = !context.subscriptionActive
    ? 'Tu suscripción no está activa en este momento. Puedes consultar el catálogo y el kardex en modo solo lectura.'
    : !WRITE_ROLES.has(context.role)
      ? 'Tu rol actual tiene acceso de consulta al inventario. La edición de productos y movimientos corresponde a propietario, administrador o almacén.'
      : null;

  return (
    <InventoryWorkspace
      products={products}
      categories={categories}
      alerts={alerts}
      movements={movements}
      suppliers={suppliers}
      actorNames={actorNames}
      canWriteInventory={canWriteInventory}
      readOnlyReason={readOnlyReason}
      initialQuery={initialQuery}
      initialCategory={initialCategory}
      initialStockLevel={initialStockLevel}
      initialTab={initialTab}
    />
  );
}
