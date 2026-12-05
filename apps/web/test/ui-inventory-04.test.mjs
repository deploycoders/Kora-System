import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { installWebTestHooks } from './_harness.mjs';

installWebTestHooks();

const inv = await import('../src/app/(dashboard)/inventario/_lib/inventory-helpers.ts');

const INVENTORY_FILES = [
  'src/app/(dashboard)/inventario/page.tsx',
  'src/app/(dashboard)/inventario/loading.tsx',
  'src/app/(dashboard)/inventario/[id]/page.tsx',
  'src/app/(dashboard)/inventario/[id]/loading.tsx',
  'src/app/(dashboard)/inventario/_components/InventoryWorkspace.tsx',
  'src/app/(dashboard)/inventario/_components/ProductFormModal.tsx',
  'src/app/(dashboard)/inventario/_components/MovementFormModal.tsx',
  'src/app/(dashboard)/inventario/_components/CategoryManagerModal.tsx',
  'src/app/(dashboard)/inventario/_components/StockAlertsPanel.tsx',
  'src/app/(dashboard)/inventario/_components/KardexPanel.tsx',
  'src/app/(dashboard)/inventario/_components/ProductDetailView.tsx',
];

const CAT_BEBIDAS = '11111111-1111-4111-8111-111111111111';
const CAT_GRANOS = '22222222-2222-4222-8222-222222222222';

const SAMPLE_PRODUCTS = [
  {
    id: 'p1',
    tenant_id: 't1',
    name: 'Café Molido 500g',
    sku: 'CAF-500',
    unit: 'paq',
    cost_usd: 4.5,
    price_usd: 7.5,
    stock_qty: 10,
    min_stock_alert: 5,
    quantity_decimals: 0,
    category_id: CAT_BEBIDAS,
    is_active: true,
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-05T10:00:00Z',
  },
  {
    id: 'p2',
    tenant_id: 't1',
    name: 'Azúcar Refinada',
    sku: 'AZU-1KG',
    unit: 'kg',
    cost_usd: 1.2,
    price_usd: 2.0,
    stock_qty: 3,
    min_stock_alert: 5,
    quantity_decimals: 2,
    category_id: CAT_GRANOS,
    is_active: true,
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-06T10:00:00Z',
  },
  {
    id: 'p3',
    tenant_id: 't1',
    name: 'Agua Mineral 1.5L',
    sku: 'AGU-15',
    unit: 'und',
    cost_usd: 0.6,
    price_usd: 1.25,
    stock_qty: 0,
    min_stock_alert: 12,
    quantity_decimals: 0,
    category_id: CAT_BEBIDAS,
    is_active: true,
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-07T10:00:00Z',
  },
  {
    id: 'p4',
    tenant_id: 't1',
    name: 'Producto Descontinuado',
    sku: null,
    unit: 'und',
    cost_usd: 10,
    price_usd: 15,
    stock_qty: 4,
    min_stock_alert: 2,
    quantity_decimals: 0,
    category_id: null,
    is_active: false,
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-02T10:00:00Z',
  },
];

test('INV04-01: computeInventoryMetrics calcula KPIs reales y excluye inactivos del valor de inventario', () => {
  const metrics = inv.computeInventoryMetrics(SAMPLE_PRODUCTS);
  assert.equal(metrics.totalProducts, 4);
  assert.equal(metrics.activeProducts, 3);
  assert.equal(metrics.inactiveProducts, 1);
  assert.equal(metrics.lowStockCount, 1);
  assert.equal(metrics.outOfStockCount, 1);
  assert.equal(metrics.alertsTotalCount, 2);
  // (10 * 4.5) + (3 * 1.2) = 48.6
  assert.equal(metrics.inventoryCostValueUsd, 48.6);
  // (10 * 7.5) + (3 * 2.0) = 81.0
  assert.equal(metrics.inventoryRetailValueUsd, 81);
});

test('INV04-02: classifyProductStock distingue disponible, stock bajo, sin existencias e inactivo', () => {
  assert.equal(inv.classifyProductStock(SAMPLE_PRODUCTS[0]), 'ok');
  assert.equal(inv.classifyProductStock(SAMPLE_PRODUCTS[1]), 'low_stock');
  assert.equal(inv.classifyProductStock(SAMPLE_PRODUCTS[2]), 'out_of_stock');
  assert.equal(inv.classifyProductStock(SAMPLE_PRODUCTS[3]), 'inactive');
});

test('INV04-03: filterAndSortInventoryCatalog soporta búsqueda sin acentos, SKU, categoría, estado y ordenamiento', () => {
  const categoryNameById = new Map([
    [CAT_BEBIDAS, 'Bebidas'],
    [CAT_GRANOS, 'Granos y Básicos'],
  ]);

  // Búsqueda sin acentos
  const cafeSearch = inv.filterAndSortInventoryCatalog(SAMPLE_PRODUCTS, {
    query: 'cafe',
    categoryNameById,
  });
  assert.deepEqual(
    cafeSearch.map((p) => p.id),
    ['p1']
  );

  // Búsqueda por SKU
  const skuSearch = inv.filterAndSortInventoryCatalog(SAMPLE_PRODUCTS, {
    query: 'azu-1kg',
    categoryNameById,
  });
  assert.deepEqual(
    skuSearch.map((p) => p.id),
    ['p2']
  );

  // Filtro sin categoría
  const uncategorized = inv.filterAndSortInventoryCatalog(SAMPLE_PRODUCTS, {
    category: 'uncategorized',
  });
  assert.deepEqual(
    uncategorized.map((p) => p.id),
    ['p4']
  );

  // Filtro stock bajo
  const lowOnly = inv.filterAndSortInventoryCatalog(SAMPLE_PRODUCTS, {
    stockLevel: 'low',
  });
  assert.deepEqual(
    lowOnly.map((p) => p.id),
    ['p2']
  );

  // Orden por stock ascendente solo activos
  const sortedByStock = inv.filterAndSortInventoryCatalog(SAMPLE_PRODUCTS, {
    status: 'active',
    sort: 'stock_asc',
  });
  assert.deepEqual(
    sortedByStock.map((p) => p.id),
    ['p3', 'p2', 'p1']
  );
});

test('INV04-04: computeMovementStockPreview valida entradas, salidas, ajustes negativos, decimales y stock negativo', () => {
  // Entrada normal
  const purchase = inv.computeMovementStockPreview(10, 'purchase_in', '5', 0);
  assert.equal(purchase.valid, true);
  assert.equal(purchase.delta, 5);
  assert.equal(purchase.resultingStock, 15);
  assert.equal(purchase.insufficientStock, false);

  // Merma válida
  const wasteOk = inv.computeMovementStockPreview(10, 'waste', '2.5', 2);
  assert.equal(wasteOk.valid, true);
  assert.equal(wasteOk.delta, -2.5);
  assert.equal(wasteOk.resultingStock, 7.5);

  // Salida que dejaría stock negativo -> bloqueada
  const wasteTooMuch = inv.computeMovementStockPreview(3, 'internal_use', '5', 0);
  assert.equal(wasteTooMuch.valid, false);
  assert.equal(wasteTooMuch.insufficientStock, true);
  assert.equal(wasteTooMuch.resultingStock, -2);

  // Ajuste negativo válido
  const adjNeg = inv.computeMovementStockPreview(8, 'adjustment', '-3', 0);
  assert.equal(adjNeg.valid, true);
  assert.equal(adjNeg.delta, -3);
  assert.equal(adjNeg.resultingStock, 5);

  // Ajuste en cero -> rechazado
  const adjZero = inv.computeMovementStockPreview(8, 'adjustment', '0', 0);
  assert.equal(adjZero.valid, false);
  assert.ok(adjZero.error);

  // Validación de decimales
  const badDec = inv.computeMovementStockPreview(10, 'purchase_in', '1.5', 0);
  assert.equal(badDec.valid, false);
  assert.match(badDec.error ?? '', /enteras/i);

  const tooManyDec = inv.computeMovementStockPreview(10, 'purchase_in', '1.234', 2);
  assert.equal(tooManyDec.valid, false);
  assert.match(tooManyDec.error ?? '', /máximo 2 decimales/i);
});

test('INV04-05: splitStockAlerts, computeMarginPct y countProductsByCategory funcionan con datos reales', () => {
  const split = inv.splitStockAlerts([
    { product_id: 'p3', stock_qty: 0, min_stock_alert: 12, missing_quantity: 12 },
    { product_id: 'p2', stock_qty: 3, min_stock_alert: 5, missing_quantity: 2 },
  ]);
  assert.equal(split.outOfStock.length, 1);
  assert.equal(split.lowStock.length, 1);
  assert.equal(split.outOfStock[0].product_id, 'p3');
  assert.equal(split.lowStock[0].product_id, 'p2');

  assert.equal(inv.computeMarginPct(4.5, 7.5), 40);
  assert.equal(inv.computeMarginPct(0, 7.5), null);
  assert.equal(inv.computeMarginPct(4.5, 0), null);

  const counts = inv.countProductsByCategory(SAMPLE_PRODUCTS, [
    { id: CAT_BEBIDAS },
    { id: CAT_GRANOS },
  ]);
  assert.equal(counts[CAT_BEBIDAS], 2);
  assert.equal(counts[CAT_GRANOS], 1);
});

test('INV04-06: módulo Inventario cumple Design System Kora (sin legacy colors, sin window.confirm, con Tailwind v4 canónico)', () => {
  for (const relPath of INVENTORY_FILES) {
    const abs = resolve(process.cwd(), relPath);
    const source = readFileSync(abs, 'utf8');

    assert.equal(
      /window\.(confirm|alert|prompt)\s*\(/.test(source),
      false,
      `${relPath} no debe usar diálogos nativos del navegador`
    );
    assert.equal(
      /\[var\(--/.test(source),
      false,
      `${relPath} debe usar sintaxis canónica Tailwind v4 (bg-(--var), no bg-[var(--var)])`
    );
    assert.equal(
      /\b(?:bg|text|border)-(?:slate|emerald|amber|red|rose|zinc|gray)-\d{2,3}\b/.test(source),
      false,
      `${relPath} no debe usar colores hardcoded legacy (usar tokens semánticos)`
    );
    assert.equal(
      /text-\[10px\]/.test(source),
      false,
      `${relPath} no debe usar tipografía menor a 11px`
    );
  }

  // Verificar protección contra doble envío y Sonner notify en formularios críticos
  const productModal = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/inventario/_components/ProductFormModal.tsx'),
    'utf8'
  );
  assert.match(productModal, /submittingRef/);
  assert.match(productModal, /notify\.(success|error)/);

  const movementModal = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/inventario/_components/MovementFormModal.tsx'),
    'utf8'
  );
  assert.match(movementModal, /submittingRef/);
  assert.match(movementModal, /notify\.(success|error)/);
  assert.match(movementModal, /computeMovementStockPreview/);
});

test('INV04-07: Dialog compartido no roba el foco al botón cerrar en cada re-render al escribir en inputs', () => {
  const dialogSource = readFileSync(
    resolve(process.cwd(), 'src/components/ui/dialog.tsx'),
    'utf8'
  );
  // El efecto de gestión de foco y scroll-lock nunca debe depender de onOpenChange ni closeOnEscape
  assert.match(dialogSource, /onOpenChangeRef/);
  assert.match(dialogSource, /closeOnEscapeRef/);
  assert.match(dialogSource, /\}, \[open, panelRef, preferCancelButton\]\);/);
  assert.equal(/\}, \[open,\s*closeOnEscape,\s*onOpenChange\]\);/.test(dialogSource), false);
  // ConfirmDialog usa alertdialog sin párrafo genérico duplicado
  assert.match(dialogSource, /role="alertdialog"/);
  assert.equal(/Esta acción es explícita/.test(dialogSource), false);
});
