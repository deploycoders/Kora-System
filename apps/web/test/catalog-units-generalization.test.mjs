import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ExcelJS from 'exceljs';
import {
  createMemoryCookieStore,
  createMockSupabase,
  installWebTestHooks,
  testState,
} from './_harness.mjs';

installWebTestHooks();

const inventoryActions = await import('../src/app/actions/inventory.ts');
const salesActions = await import('../src/app/actions/sales.ts');
const salesHelpers = await import('../src/app/(dashboard)/ventas/_lib/sales-helpers.ts');
const { generateExcelReportBuffer } = await import('../src/lib/reports/generate-excel-report.ts');
const { generatePdfReportBuffer } = await import('../src/lib/reports/generate-pdf-report.ts');
const { translateAuditEvent } = await import('../src/app/(dashboard)/bitacora/_lib/audit-translator.ts');

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_OWNER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@kora.test', user_metadata: {} };
const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';

function form(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    fd.append(k, String(v));
  }
  return fd;
}

function makeOwnerContext(rpcResponses = {}, products = []) {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_ID });
  testState.supabaseClient = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: {
      [TENANT_ID]: {
        id: 'mem-owner',
        tenant_id: TENANT_ID,
        user_id: USER_OWNER.id,
        role: 'owner',
        is_active: true,
        created_at: '2026-12-01T00:00:00Z',
        tenants: {
          id: TENANT_ID,
          name: 'Comercial Kora',
          rif: 'J-12345678-9',
          default_iva: 0,
          is_active: true,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      },
    },
    subscriptionByTenant: {
      [TENANT_ID]: {
        id: 'sub-1',
        tenant_id: TENANT_ID,
        status: 'active',
        is_current: true,
        expires_at: '2099-01-01T00:00:00Z',
        features_snapshot: { sales: true, inventory: true, cash_register: true },
      },
    },
    productsByTenant: {
      [TENANT_ID]: products,
    },
    rpcResponses: {
      tenant_has_feature: () => ({ data: true, error: null }),
      ...rpcResponses,
    },
  });
}

test('CAT01: createProductAction usa UND por defecto, acepta unidades personalizadas y valida longitud y precisión de min_stock_alert', async () => {
  const rpcCalls = [];
  makeOwnerContext({
    create_product: (args) => {
      rpcCalls.push(args);
      return { data: PRODUCT_ID, error: null };
    },
  });

  // 1. Unidad vacía -> fallback a UND y 0 decimales
  const defaultRes = await inventoryActions.createProductAction(
    null,
    form({
      name: 'Audífonos Inalámbricos',
      sku: 'AUD-01',
      unit: '',
      cost_usd: '12',
      price_usd: '25',
      min_stock_alert: '5',
      quantity_decimals: '0',
    })
  );
  assert.equal(defaultRes.success, true);
  assert.equal(rpcCalls[0].p_unit, 'UND');
  assert.equal(rpcCalls[0].p_quantity_decimals, 0);

  // 2. Unidad personalizada normalizada ('  rollo  ' -> 'rollo') con 2 decimales
  const customRes = await inventoryActions.createProductAction(
    null,
    form({
      name: 'Cable UTP Cat6',
      sku: 'CAB-6',
      unit: '  rollo  ',
      cost_usd: '40',
      price_usd: '65',
      min_stock_alert: '1.5',
      quantity_decimals: '2',
    })
  );
  assert.equal(customRes.success, true);
  assert.equal(rpcCalls[1].p_unit, 'rollo');
  assert.equal(rpcCalls[1].p_quantity_decimals, 2);
  assert.equal(rpcCalls[1].p_min_stock_alert, 1.5);

  // 3. Rechaza unidad > 24 caracteres
  const tooLong = await inventoryActions.createProductAction(
    null,
    form({
      name: 'Artículo inválido',
      unit: 'u'.repeat(25),
      cost_usd: '1',
      price_usd: '2',
      min_stock_alert: '0',
      quantity_decimals: '0',
    })
  );
  assert.match(tooLong.error ?? '', /24 caracteres/i);

  // 4. Rechaza quantity_decimals fuera de 0..4
  const badDecimals = await inventoryActions.createProductAction(
    null,
    form({
      name: 'Artículo 5 decimales',
      unit: 'KG',
      cost_usd: '1',
      price_usd: '2',
      min_stock_alert: '0',
      quantity_decimals: '5',
    })
  );
  assert.match(badDecimals.error ?? '', /entre 0 y 4/i);

  // 5. Rechaza min_stock_alert con más decimales que quantity_decimals
  const badMinPrecision = await inventoryActions.createProductAction(
    null,
    form({
      name: 'Teclado Mecánico',
      unit: 'UND',
      cost_usd: '20',
      price_usd: '40',
      min_stock_alert: '2.5',
      quantity_decimals: '0',
    })
  );
  assert.match(badMinPrecision.error ?? '', /cantidades enteras/i);
  assert.equal(rpcCalls.length, 2);
});

test('CAT02: updateProductAction preserva unidad histórica "und" y valida precisión de min_stock_alert', async () => {
  const rpcCalls = [];
  makeOwnerContext({
    update_product: (args) => {
      rpcCalls.push(args);
      return { data: null, error: null };
    },
  });

  // Conserva 'und' histórico sin forzar cambio
  const legacyRes = await inventoryActions.updateProductAction(
    null,
    form({
      product_id: PRODUCT_ID,
      name: 'Producto Histórico',
      sku: 'HIS-01',
      unit: 'und',
      cost_usd: '3',
      price_usd: '5',
      min_stock_alert: '4',
      quantity_decimals: '0',
    })
  );
  assert.equal(legacyRes.success, true);
  assert.equal(rpcCalls[0].p_unit, 'und');

  // Rechaza min_stock_alert con 3 decimales cuando quantity_decimals = 2
  const badMin = await inventoryActions.updateProductAction(
    null,
    form({
      product_id: PRODUCT_ID,
      name: 'Producto Peso',
      sku: 'PES-01',
      unit: 'KG',
      cost_usd: '3',
      price_usd: '5',
      min_stock_alert: '1.125',
      quantity_decimals: '2',
    })
  );
  assert.match(badMin.error ?? '', /máximo 2 decimales/i);
  assert.equal(rpcCalls.length, 1);
});

test('CAT03: POS steppers respetan precisión 0..4 y createDeliveryNoteAction rechaza cantidades con exceso de decimales', async () => {
  // Steppers por precisión
  assert.equal(salesHelpers.stepProductQuantityByPrecision('1', 1, 0), '2');
  assert.equal(salesHelpers.stepProductQuantityByPrecision('1', 1, 1), '1.1');
  assert.equal(salesHelpers.stepProductQuantityByPrecision('1', 1, 2), '1.01');
  assert.equal(salesHelpers.stepProductQuantityByPrecision('1', 1, 3), '1.001');
  assert.equal(salesHelpers.stepProductQuantityByPrecision('1', 1, 4), '1.0001');
  assert.equal(salesHelpers.stepProductQuantityByPrecision('0.2', -1, 1), '0.1');
  assert.equal(salesHelpers.getProductQuantityInputStep(0), '1');
  assert.equal(salesHelpers.getProductQuantityInputStep(3), '0.001');

  // Validación cliente de precisión manual
  assert.equal(salesHelpers.validatePosItemQuantity('2', 0, 'Mouse'), null);
  assert.match(salesHelpers.validatePosItemQuantity('1.5', 0, 'Mouse') ?? '', /cantidades enteras/i);
  assert.equal(salesHelpers.validatePosItemQuantity('0.375', 3, 'Queso'), null);
  assert.match(salesHelpers.validatePosItemQuantity('0.3755', 3, 'Queso') ?? '', /máximo 3 decimales/i);

  // Validación servidor en createDeliveryNoteAction
  let createSaleRpcCalled = false;
  makeOwnerContext(
    {
      create_delivery_note: () => {
        createSaleRpcCalled = true;
        return { data: 'note-1', error: null };
      },
    },
    [
      {
        id: PRODUCT_ID,
        tenant_id: TENANT_ID,
        name: 'Mouse Inalámbrico',
        price_usd: 15,
        is_active: true,
        quantity_decimals: 0,
      },
    ]
  );

  const rejectedSale = await salesActions.createDeliveryNoteAction(
    null,
    form({
      item_product_id: PRODUCT_ID,
      item_qty: '1.5',
      payment_method: 'cash_usd',
      payment_currency: 'USD',
      payment_amount: '22.50',
    })
  );
  assert.match(rejectedSale.error ?? '', /cantidades enteras/i);
  assert.equal(createSaleRpcCalled, false);
});

test('CAT04: Reportes Excel y PDF no mezclan cantidades de unidades heterogéneas y conservan totales monetarios', async () => {
  const baseBundle = {
    business: {
      id: TENANT_ID,
      name: 'Comercial Kora',
      rif: 'J-12345678-9',
      defaultIva: 0,
      logoUrl: null,
    },
    generatedAt: '2026-12-04T14:00:00Z',
    filters: {
      preset: '30d',
      fromDate: '2026-11-05',
      toDate: '2026-12-04',
      fromIso: '2026-11-05T04:00:00Z',
      toIso: '2026-12-05T04:00:00Z',
      dayCount: 30,
      compare: false,
      prevFromDate: '2026-10-06',
      prevToDate: '2026-11-04',
      currency: 'all',
      method: 'all',
      activeFiltersSummary: 'Período: 2026-11-05 al 2026-12-04',
    },
    capabilities: { inventoryEnabled: true, cashEnabled: false, customersEnabled: false },
    commercial: {
      summary: {
        completed_count: 5,
        voided_count: 0,
        gross_completed_sales_usd: 185,
        voided_sales_usd: 0,
        payments_inflow_usd: 185,
        refunds_usd: 0,
        cash_net_inflow_usd: 185,
        net_sales_usd: 185,
      },
      sales_by_day: [],
      payments_by_method: [],
      top_products: [
        { product_id: 'p1', product_name: 'Audífonos', unit: 'UND', qty_sold: 4, sales_count: 3, revenue_usd: 100 },
        { product_id: 'p2', product_name: 'Café Molido', unit: 'KG', qty_sold: 2.5, sales_count: 2, revenue_usd: 85 },
      ],
    },
    previousCommercial: null,
    averageTicketUsd: 37,
    previousAverageTicketUsd: null,
    comparison: null,
    dailySeries: [],
    payments: {
      allRows: [],
      filteredRows: [],
      totalsByCurrency: [],
    },
    products: {
      topSelling: [
        { product_id: 'p1', product_name: 'Audífonos', unit: 'UND', qty_sold: 4, sales_count: 3, revenue_usd: 100 },
        { product_id: 'p2', product_name: 'Café Molido', unit: 'KG', qty_sold: 2.5, sales_count: 2, revenue_usd: 85 },
      ],
      inventorySnapshot: { totalActiveProducts: 2, lowStockCount: 0, outOfStockCount: 0, inventoryCostValueUsd: 90 },
      topMovedInPeriod: [],
    },
    cash: {
      summary: {
        sessionsCount: 0,
        openCount: 0,
        closedCount: 0,
        closuresCount: 0,
        totalExpectedUsd: 0,
        totalCountedUsd: 0,
        totalDiffUsd: 0,
        closuresWithDiffCount: 0,
      },
      sessions: [],
    },
    customers: {
      summary: { totalCustomers: 0, activeCustomers: 0, newInPeriodCount: 0, activeBuyersCount: 0, totalHistoricalRevenueUsd: 0 },
      topCustomers: [],
      registrationsByMonth: [],
    },
  };

  // Excel con unidades heterogéneas -> columna D total debe ser '—', columna F conserva SUM(...)
  const mixedXlsxBuf = await generateExcelReportBuffer(baseBundle, ['products']);
  const mixedWb = new ExcelJS.Workbook();
  await mixedWb.xlsx.load(mixedXlsxBuf);
  const mixedSheet = mixedWb.getWorksheet('Productos');
  assert.ok(mixedSheet);
  let totalRow = null;
  mixedSheet.eachRow((row) => {
    if (row.getCell(2).value === 'TOTAL PRODUCTOS LISTADOS') {
      totalRow = row;
    }
  });
  assert.ok(totalRow);
  assert.equal(totalRow.getCell(3).value, '—');
  assert.equal(totalRow.getCell(4).value, '—');
  assert.ok(typeof totalRow.getCell(6).value === 'object' && 'formula' in totalRow.getCell(6).value);
  assert.match(totalRow.getCell(6).value.formula, /^SUM\(F/);

  // Excel con unidades homogéneas ('UND' y 'und') -> suma normalmente con fórmula SUM(D...)
  const sameUnitBundle = {
    ...baseBundle,
    products: {
      ...baseBundle.products,
      topSelling: [
        { product_id: 'p1', product_name: 'Audífonos', unit: 'UND', qty_sold: 4, sales_count: 3, revenue_usd: 100 },
        { product_id: 'p2', product_name: 'Teclado', unit: 'und', qty_sold: 3, sales_count: 2, revenue_usd: 85 },
      ],
    },
  };
  const sameXlsxBuf = await generateExcelReportBuffer(sameUnitBundle, ['products']);
  const sameWb = new ExcelJS.Workbook();
  await sameWb.xlsx.load(sameXlsxBuf);
  const sameSheet = sameWb.getWorksheet('Productos');
  let sameTotalRow = null;
  sameSheet.eachRow((row) => {
    if (row.getCell(2).value === 'TOTAL PRODUCTOS LISTADOS') {
      sameTotalRow = row;
    }
  });
  assert.ok(sameTotalRow);
  assert.equal(sameTotalRow.getCell(3).value, 'UND');
  assert.ok(typeof sameTotalRow.getCell(4).value === 'object' && 'formula' in sameTotalRow.getCell(4).value);
  assert.match(sameTotalRow.getCell(4).value.formula, /^SUM\(D/);

  // PDF se genera sin errores con unidades heterogéneas y homogéneas
  const pdfMixed = generatePdfReportBuffer(baseBundle, { sections: ['products'] });
  const pdfSame = generatePdfReportBuffer(sameUnitBundle, { sections: ['products'] });
  assert.ok(pdfMixed.length > 500);
  assert.ok(pdfSame.length > 500);
});

test('CAT05: Bitácora muestra la unidad real del producto y KardexPanel elimina sufijo hardcoded "/u"', () => {
  const translated = translateAuditEvent(
    {
      id: 'log-1',
      tenant_id: TENANT_ID,
      actor_id: USER_OWNER.id,
      action: 'inventory.purchase_in',
      entity_type: 'product',
      entity_id: PRODUCT_ID,
      metadata: {
        qty_delta: 3.5,
        stock_before: 1.5,
        stock_after: 5,
      },
      created_at: '2026-12-04T15:00:00Z',
      profiles: { id: USER_OWNER.id, full_name: 'Manuel', email: 'owner@kora.test' },
    },
    {
      productsById: new Map([[PRODUCT_ID, 'Cable UTP']]),
      productUnitsById: new Map([[PRODUCT_ID, 'rollo']]),
    },
    Date.parse('2026-12-04T16:00:00Z')
  );

  assert.ok(translated.changes.some((c) => c.label === 'Existencia' && c.after.endsWith(' rollo')));
  assert.ok(translated.facts.some((f) => f.label === 'Variación de cantidad' && f.value.endsWith(' rollo')));

  const kardexSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/inventario/_components/KardexPanel.tsx'),
    'utf8'
  );
  assert.equal(/\/u\b/.test(kardexSrc), false, 'KardexPanel no debe hardcodear "/u"');
  assert.match(kardexSrc, /mov\.products\?\.quantity_decimals/);

  const productModalSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/inventario/_components/ProductFormModal.tsx'),
    'utf8'
  );
  assert.match(productModalSrc, /SUGGESTED_PRODUCT_UNITS/);
  assert.match(productModalSrc, /CUSTOM_PRODUCT_UNIT_OPTION/);
  assert.match(productModalSrc, /getProductUnitSelectorValue\(unit\)/);
  assert.match(productModalSrc, /aria-label="Unidad personalizada"/);
  assert.match(productModalSrc, /canStockFitDecimals/);
  assert.match(productModalSrc, /DEFAULT_PRODUCT_UNIT/);
});
