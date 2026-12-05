import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getInventoryMovements,
  getProductById,
  getProductCategories,
  getSuppliers,
  getTenantMembers,
  type ProductCategoryRow,
  type ProductRow,
  type SupplierRow,
} from '@kora/db';
import { Card, EmptyState } from '@/components/ui';
import ProductDetailView from '../_components/ProductDetailView';
import type { InventoryMovementWithRelations } from '../_lib/inventory-helpers';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WRITE_ROLES = new Set(['owner', 'admin', 'almacen']);

type TenantMemberLike = {
  user_id: string;
  profiles?: { full_name?: string | null; email?: string | null } | null;
};

export default async function ProductDetailPage({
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
          description="Selecciona una empresa activa para consultar el detalle de este producto."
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

  const [productRes, categoriesRes, movementsRes, suppliersRes, membersRes] =
    await Promise.all([
      getProductById(supabase, activeTenantId, id),
      getProductCategories(supabase, activeTenantId),
      getInventoryMovements(supabase, activeTenantId, { productId: id, limit: 100 }),
      canWriteInventory
        ? getSuppliers(supabase, activeTenantId, { active: true })
        : Promise.resolve({ data: [] as SupplierRow[], error: null }),
      getTenantMembers(supabase, activeTenantId),
    ]);

  const product = (productRes.data ?? null) as ProductRow | null;
  if (!product) {
    notFound();
  }

  const categories = (categoriesRes.data ?? []) as ProductCategoryRow[];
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

  return (
    <ProductDetailView
      product={product}
      categories={categories}
      movements={movements}
      suppliers={suppliers}
      actorNames={actorNames}
      canWriteInventory={canWriteInventory}
    />
  );
}
