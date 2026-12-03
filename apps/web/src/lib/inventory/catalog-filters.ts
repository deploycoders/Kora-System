import type { ProductRow } from '@kora/db';

export type InventoryStockFilter = 'all' | 'low' | 'out';

export function parseInventoryStockFilter(raw: string | undefined): InventoryStockFilter {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized === 'low') return 'low';
  if (normalized === 'out') return 'out';
  return 'all';
}

export function normalizeInventorySearchQuery(raw: string | undefined): string {
  return (raw ?? '').trim().slice(0, 80);
}

export function buildInventoryQueryHref(params: {
  q?: string;
  category?: string;
  stock?: InventoryStockFilter;
}): string {
  const qs = new URLSearchParams();
  const q = normalizeInventorySearchQuery(params.q);
  const category = (params.category ?? '').trim();
  const stock = params.stock ?? 'all';

  if (q) qs.set('q', q);
  if (category) qs.set('category', category);
  if (stock !== 'all') qs.set('stock', stock);

  const queryString = qs.toString();
  return queryString ? `/inventario?${queryString}` : '/inventario';
}

export function filterProductsByStockStatus(
  products: readonly ProductRow[],
  stockFilter: InventoryStockFilter
): ProductRow[] {
  if (stockFilter === 'all') {
    return [...products];
  }
  if (stockFilter === 'out') {
    return products.filter((product) => Number(product.stock_qty) <= 0);
  }
  // 'low': productos activos con stock <= min_stock_alert (coherente con product_stock_alerts)
  return products.filter(
    (product) =>
      product.is_active &&
      Number(product.min_stock_alert) > 0 &&
      Number(product.stock_qty) <= Number(product.min_stock_alert)
  );
}
