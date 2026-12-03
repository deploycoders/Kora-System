import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import {
  getInventoryMovements,
  getProductCategories,
  getProductStockAlerts,
  getProducts,
  type InventoryMovementRow,
  type ProductCategoryRow,
  type ProductRow,
  type ProductStockAlertRow,
} from '@kora/db';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { parseInventoryCategoryFilter } from '@/lib/inventory/category-filter';
import ProductForm from './_components/ProductForm';
import MovementForm from './_components/MovementForm';
import ProductStatusButton from './_components/ProductStatusButton';
import CategoryManager from './_components/CategoryManager';

type MovementWithRelations = InventoryMovementRow & {
  products: Pick<ProductRow, 'id' | 'name' | 'sku' | 'unit' | 'stock_qty'> | null;
  suppliers: { id: string; name: string } | null;
};

function formatMoney(value: number) {
  return Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default async function InventarioPage({
  searchParams,
}: {
  searchParams?: Promise<{ category?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const selectedCategoryParam = (params.category ?? '').trim();

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  const supabase = await createClient();

  let activeTenantId: string | undefined;
  if (tenantId) {
    try {
      const user = await requireAuthenticatedUser(supabase);
      const context = await resolveTenantNavigationContext(supabase, user, tenantId);
      activeTenantId = context.tenant.id;
    } catch {
      activeTenantId = undefined;
    }
  }

  const parsedCategory = parseInventoryCategoryFilter(selectedCategoryParam);
  const categoryFilter = parsedCategory.categoryId;

  const [{ data: products }, { data: allProducts }, { data: categoriesData }, { data: alerts }, { data: movements }] =
    await Promise.all([
      activeTenantId && parsedCategory.isValid
        ? getProducts(supabase, activeTenantId, { categoryId: categoryFilter })
        : Promise.resolve({ data: [] as ProductRow[] }),
      activeTenantId
        ? getProducts(supabase, activeTenantId)
        : Promise.resolve({ data: [] as ProductRow[] }),
      activeTenantId
        ? getProductCategories(supabase, activeTenantId)
        : Promise.resolve({ data: [] as ProductCategoryRow[] }),
      activeTenantId
        ? getProductStockAlerts(supabase, activeTenantId)
        : Promise.resolve({ data: [] as ProductStockAlertRow[] }),
      activeTenantId
        ? getInventoryMovements(supabase, activeTenantId, { limit: 30 })
        : Promise.resolve({ data: [] as MovementWithRelations[] }),
    ]);

  const catalog = products ?? [];
  const movementCatalog = allProducts ?? [];
  const categories = (categoriesData ?? []) as ProductCategoryRow[];
  const categoryNameById = new Map(categories.map((cat) => [cat.id, cat.name]));
  const stockAlerts = alerts ?? [];
  const kardex = (movements ?? []) as MovementWithRelations[];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Inventario</h2>
        <p className="mt-1 text-sm text-slate-500">
          Categorías, catálogo de productos, existencias actuales en stock y kardex de movimientos.
        </p>
      </div>

      {stockAlerts.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-800">
            Alertas de stock mínimo
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-amber-900">
            {stockAlerts.map((alert) => (
              <li key={alert.product_id}>
                {alert.name}: {alert.stock_qty} {alert.unit} (faltan {alert.missing_quantity})
              </li>
            ))}
          </ul>
        </section>
      )}

      <CategoryManager categories={categories} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <ProductForm categories={categories} />
        <MovementForm products={movementCatalog} />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Catálogo</h3>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Link
              href="/inventario"
              className={`rounded border px-2.5 py-1 ${
                parsedCategory.kind === 'all'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Todas
            </Link>
            <Link
              href="/inventario?category=uncategorized"
              className={`rounded border px-2.5 py-1 ${
                parsedCategory.kind === 'uncategorized'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Sin categoría
            </Link>
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/inventario?category=${encodeURIComponent(cat.id)}`}
                className={`rounded border px-2.5 py-1 ${
                  parsedCategory.kind === 'category' && parsedCategory.categoryId === cat.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat.name}
              </Link>
            ))}
          </div>
        </div>
        {!parsedCategory.isValid && (
          <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            El identificador de categoría indicado no es un UUID válido.{' '}
            <Link href="/inventario" className="font-semibold underline">
              Ver todas las categorías
            </Link>
            .
          </p>
        )}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {catalog.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Producto</th>
                    <th className="px-4 py-3">Categoría</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Costo</th>
                    <th className="px-4 py-3 text-right">Precio</th>
                    <th className="px-4 py-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {catalog.map((product) => (
                    <tr key={product.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {product.name}
                        <div className="text-[11px] font-normal text-slate-500">{product.unit}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {product.category_id
                          ? categoryNameById.get(product.category_id) ?? 'Sin categoría'
                          : 'Sin categoría'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{product.sku || '-'}</td>
                      <td className="px-4 py-3 text-right font-mono">{product.stock_qty}</td>
                      <td className="px-4 py-3 text-right font-mono">${formatMoney(product.cost_usd)}</td>
                      <td className="px-4 py-3 text-right font-mono">${formatMoney(product.price_usd)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className={product.is_active ? 'text-emerald-700' : 'text-slate-400'}>
                            {product.is_active ? 'Activo' : 'Inactivo'}
                          </span>
                          <ProductStatusButton productId={product.id} isActive={product.is_active} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              No hay productos para el filtro seleccionado.
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Kardex reciente</h3>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {kardex.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Producto</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3 text-right">Delta</th>
                    <th className="px-4 py-3 text-right">Antes</th>
                    <th className="px-4 py-3 text-right">Después</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kardex.map((movement) => (
                    <tr key={movement.id}>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        {new Date(movement.created_at).toLocaleString('es-VE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="px-4 py-3">{movement.products?.name ?? movement.product_id}</td>
                      <td className="px-4 py-3 font-mono">{movement.movement_type}</td>
                      <td className="px-4 py-3 text-right font-mono">{movement.qty_delta}</td>
                      <td className="px-4 py-3 text-right font-mono">{movement.stock_before}</td>
                      <td className="px-4 py-3 text-right font-mono">{movement.stock_after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">No hay movimientos registrados.</div>
          )}
        </div>
      </section>
    </div>
  );
}
