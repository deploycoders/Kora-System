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

const { NextRequest } = await import('next/server');

const reportBundle = await import('../src/lib/reports/report-bundle.ts');
const excelGen = await import('../src/lib/reports/generate-excel-report.ts');
const pdfGen = await import('../src/lib/reports/generate-pdf-report.ts');
const exportRoute = await import('../src/app/api/reports/export/route.ts');

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_OWNER = { id: '22222222-2222-4222-8222-222222222222', email: 'owner@kora.test' };
const USER_ALMACEN = { id: '33333333-3333-4333-8333-333333333333', email: 'almacen@kora.test' };

const REPORT_UI_FILES = [
  'src/app/(dashboard)/reportes/page.tsx',
  'src/app/(dashboard)/reportes/loading.tsx',
  'src/app/(dashboard)/reportes/error.tsx',
  'src/app/(dashboard)/reportes/_components/ReportsWorkspace.tsx',
  'src/app/(dashboard)/reportes/_components/ReportsCharts.tsx',
  'src/app/(dashboard)/reportes/_components/ExportReportModal.tsx',
];

function createSampleBundle({ empty = false } = {}) {
  const commercial = empty
    ? {
        period: { from: '2026-12-01T04:00:00.000Z', to: '2026-12-04T04:00:00.000Z' },
        summary: {
          total_notes_count: 0,
          completed_count: 0,
          voided_count: 0,
          gross_completed_sales_usd: 0,
          voided_sales_usd: 0,
          refunds_count: 0,
          refunds_usd: 0,
          payments_collected_usd: 0,
          change_delivered_usd: 0,
          cash_net_inflow_usd: 0,
        },
        sales_by_day: [],
        payments_by_method: [],
        top_products: [],
      }
    : {
        period: { from: '2026-12-01T04:00:00.000Z', to: '2026-12-04T04:00:00.000Z' },
        summary: {
          total_notes_count: 5,
          completed_count: 4,
          voided_count: 1,
          gross_completed_sales_usd: 220,
          voided_sales_usd: 20,
          refunds_count: 1,
          refunds_usd: 10,
          payments_collected_usd: 240,
          change_delivered_usd: 5,
          cash_net_inflow_usd: 225,
        },
        sales_by_day: [
          { day: '2026-12-01', completed_count: 2, voided_count: 0, completed_usd: 100, voided_usd: 0 },
          { day: '2026-12-03', completed_count: 2, voided_count: 1, completed_usd: 120, voided_usd: 20 },
        ],
        payments_by_method: [
          {
            method: 'cash_usd',
            currency: 'USD',
            payments_count: 2,
            collected_original: 100,
            collected_usd: 100,
            refunds_count: 0,
            refunded_original: 0,
            refunded_usd: 0,
            net_original: 100,
            net_usd: 100,
          },
          {
            method: 'pago_movil',
            currency: 'BS',
            payments_count: 2,
            collected_original: 5000,
            collected_usd: 100,
            refunds_count: 1,
            refunded_original: 500,
            refunded_usd: 10,
            net_original: 4500,
            net_usd: 90,
          },
          {
            method: 'card',
            currency: 'USD',
            payments_count: 1,
            collected_original: 40,
            collected_usd: 40,
            refunds_count: 0,
            refunded_original: 0,
            refunded_usd: 0,
            net_original: 40,
            net_usd: 40,
          },
        ],
        top_products: [
          {
            product_id: 'p1',
            product_name: 'Café Molido 500g',
            unit: 'paq',
            qty_sold: 10,
            revenue_usd: 150,
            sales_count: 3,
          },
          {
            product_id: 'p2',
            product_name: 'Azúcar 1kg',
            unit: 'kg',
            qty_sold: 14,
            revenue_usd: 70,
            sales_count: 2,
          },
        ],
      };

  const dailySeries = reportBundle.buildContinuousDailySeries(
    '2026-12-01',
    '2026-12-03',
    commercial.sales_by_day
  );
  const totalsByCurrency = reportBundle.aggregatePaymentsByCurrency(commercial.payments_by_method);

  return {
    business: {
      id: TENANT_ID,
      name: 'Comercial Kora C.A.',
      rif: 'J-40123456-7',
      defaultIva: 16,
      logoUrl: null,
    },
    generatedAt: '2026-12-03T20:00:00.000Z',
    filters: {
      preset: 'custom',
      fromDate: '2026-12-01',
      toDate: '2026-12-03',
      fromIso: '2026-12-01T04:00:00.000Z',
      toIso: '2026-12-04T04:00:00.000Z',
      dayCount: 3,
      compare: false,
      prevFromDate: '2026-11-28',
      prevToDate: '2026-11-30',
      currency: 'all',
      method: 'all',
      activeFiltersSummary: 'Período: 2026-12-01 al 2026-12-03',
    },
    capabilities: {
      inventoryEnabled: true,
      cashEnabled: true,
      customersEnabled: true,
    },
    commercial,
    previousCommercial: null,
    averageTicketUsd: empty ? null : 55,
    previousAverageTicketUsd: null,
    comparison: null,
    dailySeries,
    payments: {
      allRows: commercial.payments_by_method,
      filteredRows: commercial.payments_by_method,
      totalsByCurrency,
    },
    products: {
      topSelling: commercial.top_products,
      topMovedInPeriod: empty
        ? []
        : [
            {
              productId: 'p1',
              productName: 'Café Molido 500g',
              sku: 'CAF-500',
              unit: 'paq',
              movementsCount: 4,
              totalIn: 20,
              totalOut: 10,
              netDelta: 10,
            },
          ],
      inventorySnapshot: {
        totalActiveProducts: 12,
        lowStockCount: 2,
        outOfStockCount: 1,
        inventoryCostValueUsd: 540,
      },
    },
    cash: {
      summary: {
        sessionsCount: empty ? 0 : 1,
        openCount: 0,
        closedCount: empty ? 0 : 1,
        closuresCount: empty ? 0 : 1,
        totalExpectedUsd: empty ? 0 : 225,
        totalCountedUsd: empty ? 0 : 225,
        totalDiffUsd: 0,
        closuresWithDiffCount: 0,
      },
      sessions: empty
        ? []
        : [
            {
              id: 'sess-1',
              openedAt: '2026-12-01T12:00:00.000Z',
              closedAt: '2026-12-01T22:00:00.000Z',
              status: 'closed',
              openingCashUsd: 50,
              openingCashBs: 1000,
              openingRateBcvUsd: 50,
              closingRateBcvUsd: 50,
              expectedUsd: 225,
              countedUsd: 225,
              diffUsd: 0,
              notes: 'Cierre cuadrado',
            },
          ],
    },
    customers: {
      summary: {
        totalCustomers: empty ? 0 : 5,
        activeCustomers: empty ? 0 : 5,
        newInPeriodCount: empty ? 0 : 2,
        activeBuyersCount: empty ? 0 : 1,
        totalHistoricalRevenueUsd: empty ? 0 : 220,
      },
      topCustomers: empty
        ? []
        : [
            {
              id: 'c1',
              name: 'María Pérez',
              documentId: 'V-12345678',
              completedPurchases: 4,
              totalSpentUsd: 220,
              averageTicketUsd: 55,
              lastPurchaseAt: '2026-12-03T15:00:00.000Z',
            },
          ],
      registrationsByMonth: empty ? [] : [{ month: '2026-12', label: 'dic 26', count: 2 }],
    },
  };
}

test('REP06-01: resolveReportDateRange, serie continua diaria y comparación de períodos funcionan con precisión', () => {
  const now = new Date('2026-12-03T16:00:00.000Z');

  const sevenDays = reportBundle.resolveReportDateRange({ preset: '7d' }, now);
  assert.equal(sevenDays.ok, true);
  assert.equal(sevenDays.range.dayCount, 7);
  assert.equal(sevenDays.range.toDate, '2026-12-03');
  assert.equal(sevenDays.range.fromDate, '2026-11-27');
  assert.equal(sevenDays.range.prevToDate, '2026-11-26');
  assert.equal(sevenDays.range.prevFromDate, '2026-11-20');

  // Rango invertido rechazado
  const invalid = reportBundle.resolveReportDateRange(
    { preset: 'custom', from: '2026-12-10', to: '2026-12-01' },
    now
  );
  assert.equal(invalid.ok, false);

  // Rango > 366 días rechazado
  const tooLong = reportBundle.resolveReportDateRange(
    { preset: 'custom', from: '2024-01-01', to: '2026-12-01' },
    now
  );
  assert.equal(tooLong.ok, false);

  // Serie continua rellena días sin actividad con 0 sin inventar ventas
  const series = reportBundle.buildContinuousDailySeries('2026-12-01', '2026-12-03', [
    { day: '2026-12-01', completed_count: 2, voided_count: 0, completed_usd: 100, voided_usd: 0 },
  ]);
  assert.equal(series.length, 3);
  assert.equal(series[0].completedUsd, 100);
  assert.equal(series[1].completedUsd, 0);
  assert.equal(series[2].completedUsd, 0);

  // Comparación entre períodos
  const cur = createSampleBundle().commercial;
  const prev = {
    ...cur,
    summary: { ...cur.summary, gross_completed_sales_usd: 110, completed_count: 2, cash_net_inflow_usd: 150 },
  };
  const comp = reportBundle.computePeriodComparison(cur, prev);
  assert.equal(comp?.salesDeltaPct, 100);
  assert.equal(comp?.completedCountDeltaPct, 100);
  assert.equal(comp?.cashNetDeltaPct, 50);
});

test('REP06-02: aggregatePaymentsByCurrency separa estrictamente USD, BS y USDT y filterPaymentRows filtra sin mezclar monedas', () => {
  const sample = createSampleBundle();
  const byCurrency = reportBundle.aggregatePaymentsByCurrency(sample.commercial.payments_by_method);

  assert.deepEqual(
    byCurrency.map((c) => c.currency),
    ['USD', 'BS']
  );
  // USD: 100 (efectivo) + 40 (tarjeta USD) = 140
  assert.equal(byCurrency[0].netOriginal, 140);
  // BS: 5000 - 500 = 4500 Bs. (nunca mezclado con USD)
  assert.equal(byCurrency[1].netOriginal, 4500);
  assert.equal(byCurrency[1].netUsdEquivalent, 90);

  // Filtro por tarjeta USD
  const cardOnly = reportBundle.filterPaymentRows(
    sample.commercial.payments_by_method,
    'USD',
    'card'
  );
  assert.equal(cardOnly.length, 1);
  assert.equal(cardOnly[0].method, 'card');
  assert.equal(cardOnly[0].net_original, 40);
});

test('REP06-03: generateExcelReportBuffer genera un archivo .xlsx válido, editable, multi-hoja y sin hojas vacías', async () => {
  const bundle = createSampleBundle();
  const buffer = await excelGen.generateExcelReportBuffer(bundle);
  assert.ok(buffer.length > 2000);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const sheetNames = wb.worksheets.map((ws) => ws.name);
  assert.deepEqual(sheetNames, [
    'Resumen general',
    'Ventas diarias',
    'Métodos de pago',
    'Productos',
    'Caja',
    'Clientes',
  ]);

  // Identidad real del negocio en encabezado
  const summarySheet = wb.getWorksheet('Resumen general');
  assert.match(String(summarySheet?.getCell('A1').value ?? ''), /Comercial Kora C\.A\./);
  assert.match(String(summarySheet?.getCell('A1').value ?? ''), /J-40123456-7/);

  // Fórmulas SUM reales en hoja de Ventas diarias
  const salesSheet = wb.getWorksheet('Ventas diarias');
  const totalCell = salesSheet?.getCell('C8').value;
  assert.ok(totalCell && typeof totalCell === 'object' && 'formula' in totalCell);
  assert.match(String(totalCell.formula), /^SUM\(/);

  // Sin hojas vacías cuando el período no tiene actividad
  const emptyBuf = await excelGen.generateExcelReportBuffer(createSampleBundle({ empty: true }));
  const emptyWb = new ExcelJS.Workbook();
  await emptyWb.xlsx.load(emptyBuf);
  assert.deepEqual(
    emptyWb.worksheets.map((ws) => ws.name),
    ['Resumen general']
  );
});

test('REP06-04: generatePdfReportBuffer genera PDF binario válido en vertical, horizontal y en períodos sin datos', () => {
  const bundle = createSampleBundle();

  const portraitPdf = pdfGen.generatePdfReportBuffer(bundle, { orientation: 'portrait' });
  assert.ok(portraitPdf.length > 3000);
  assert.equal(portraitPdf.subarray(0, 5).toString('ascii'), '%PDF-');

  const landscapePdf = pdfGen.generatePdfReportBuffer(bundle, { orientation: 'landscape' });
  assert.ok(landscapePdf.length > 3000);
  assert.equal(landscapePdf.subarray(0, 5).toString('ascii'), '%PDF-');

  const emptyPdf = pdfGen.generatePdfReportBuffer(createSampleBundle({ empty: true }));
  assert.ok(emptyPdf.length > 1000);
  assert.equal(emptyPdf.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('REP06-05: GET /api/reports/export valida auth, rol comercial, formato y genera PDF y XLSX reales', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_ID });

  // 1. Sin sesión -> 401
  testState.supabaseClient = createMockSupabase({ user: null });
  const unauthRes = await exportRoute.GET(
    new NextRequest('http://localhost/api/reports/export?format=pdf')
  );
  assert.equal(unauthRes.status, 401);

  // 2. Rol almacen -> 403
  testState.supabaseClient = createMockSupabase({
    user: USER_ALMACEN,
    membershipByTenant: {
      [TENANT_ID]: {
        role: 'almacen',
        is_active: true,
        tenants: { id: TENANT_ID, name: 'Comercial Kora C.A.', is_active: true, default_iva: 16, rif: 'J-40123456-7' },
      },
    },
    subscriptionByTenant: {
      [TENANT_ID]: {
        status: 'active',
        is_current: true,
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: '2027-01-01T00:00:00Z',
        features_snapshot: { sales: true, inventory: true, cash_register: true, customers: true },
      },
    },
  });
  const forbiddenRes = await exportRoute.GET(
    new NextRequest('http://localhost/api/reports/export?format=pdf')
  );
  assert.equal(forbiddenRes.status, 403);

  // 3. Owner autorizado -> formato inválido 400, PDF 200 y XLSX 200
  const sampleCommercial = createSampleBundle().commercial;
  testState.supabaseClient = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: {
      [TENANT_ID]: {
        role: 'owner',
        is_active: true,
        tenants: { id: TENANT_ID, name: 'Comercial Kora C.A.', is_active: true, default_iva: 16, rif: 'J-40123456-7' },
      },
    },
    subscriptionByTenant: {
      [TENANT_ID]: {
        status: 'active',
        is_current: true,
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: '2027-01-01T00:00:00Z',
        features_snapshot: { sales: true, inventory: false, cash_register: false, customers: false },
      },
    },
    rpcResponses: {
      get_commercial_report: { data: sampleCommercial, error: null },
    },
  });

  const badFmt = await exportRoute.GET(
    new NextRequest('http://localhost/api/reports/export?format=csv')
  );
  assert.equal(badFmt.status, 400);

  const pdfRes = await exportRoute.GET(
    new NextRequest(
      'http://localhost/api/reports/export?format=pdf&preset=custom&from=2026-12-01&to=2026-12-03'
    )
  );
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('Content-Type'), 'application/pdf');
  assert.match(pdfRes.headers.get('Content-Disposition') ?? '', /reporte-kora-comercial-kora-c-a-2026-12-01-a-2026-12-03\.pdf/);
  const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

  const xlsxRes = await exportRoute.GET(
    new NextRequest(
      'http://localhost/api/reports/export?format=xlsx&preset=custom&from=2026-12-01&to=2026-12-03'
    )
  );
  assert.equal(xlsxRes.status, 200);
  assert.equal(
    xlsxRes.headers.get('Content-Type'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  assert.equal(xlsxRes.headers.get('Cache-Control'), 'no-store');
  const xlsxBytes = Buffer.from(await xlsxRes.arrayBuffer());
  assert.ok(xlsxBytes.length > 2000);
});

test('REP06-06: módulo Reportes cumple Design System Kora (sin alert/confirm, Tailwind v4 canónico, modal de exportación y estados completos)', () => {
  for (const relPath of REPORT_UI_FILES) {
    const abs = resolve(process.cwd(), relPath);
    const source = readFileSync(abs, 'utf8');

    assert.equal(
      /window\.(confirm|alert|prompt)\s*\(|Swal\./i.test(source),
      false,
      `${relPath} no debe usar alert, confirm ni SweetAlert2`
    );
    assert.equal(
      /\[var\(--/.test(source),
      false,
      `${relPath} debe usar sintaxis canónica Tailwind v4`
    );
    assert.equal(
      /\b(?:bg|text|border)-(?:slate|emerald|amber|red|rose|zinc|gray)-\d{2,3}\b/.test(source),
      false,
      `${relPath} no debe usar colores hardcoded legacy`
    );
    assert.equal(/text-\[10px\]/.test(source), false, `${relPath} no debe usar tipografía menor a 11px`);
  }

  const exportModalSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/reportes/_components/ExportReportModal.tsx'),
    'utf8'
  );
  assert.match(exportModalSrc, /downloadingRef/);
  assert.match(exportModalSrc, /<Dialog/);
  assert.match(exportModalSrc, /notify\.(success|error)/);
  assert.match(exportModalSrc, /\/api\/reports\/export/);
});
