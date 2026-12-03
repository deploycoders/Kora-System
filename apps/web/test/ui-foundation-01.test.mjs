import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { installWebTestHooks } from './_harness.mjs';

installWebTestHooks();

const searchMod = await import('../src/lib/search/normalize-search.ts');
const navMod = await import('../src/app/(dashboard)/_lib/navigation.ts');
const dashMod = await import('../src/app/(dashboard)/_lib/dashboard-helpers.ts');

test('UI-01: normalización Unicode elimina acentos, diacríticos y mayúsculas', () => {
  assert.equal(searchMod.normalizeSearchText('  Café Molido — Azúcar  '), 'cafe molido — azucar');
  assert.equal(searchMod.matchesNormalizedQuery('Café Molido Premium', 'cafe premium'), true);
  assert.equal(searchMod.matchesNormalizedQuery('Harina P.A.N. Maíz', 'maiz pan'), true);
  assert.equal(searchMod.matchesNormalizedQuery('Jabón Líquido', 'jabon polvo'), false);

  const items = [
    { id: 1, name: 'Café Molido' },
    { id: 2, name: 'Azúcar Refinada' },
    { id: 3, name: 'Aceite Vegetal' },
  ];
  const matches = searchMod.filterItemsByNormalizedQuery(items, 'azucar', (i) => i.name);
  assert.deepEqual(matches.map((m) => m.id), [2]);
});

test('UI-02: navegación autorizada respeta estrictamente roles (owner/admin vs cajero vs almacen) y plan', () => {
  const ownerGroups = navMod.getAuthorizedNavigationGroups('owner', {
    features_snapshot: { customers: false, sales: true },
  });
  const ownerHrefs = ownerGroups.flatMap((g) => g.items.map((i) => i.href));
  assert.ok(ownerHrefs.includes('/equipo'));
  assert.ok(ownerHrefs.includes('/bitacora'));
  assert.ok(ownerHrefs.includes('/configuracion'));
  const clientesItem = ownerGroups.flatMap((g) => g.items).find((i) => i.href === '/clientes');
  assert.equal(clientesItem?.lockedByPlan, true);

  const cajeroGroups = navMod.getAuthorizedNavigationGroups('cajero', null);
  const cajeroHrefs = cajeroGroups.flatMap((g) => g.items.map((i) => i.href));
  assert.ok(cajeroHrefs.includes('/ventas'));
  assert.ok(cajeroHrefs.includes('/caja'));
  assert.equal(cajeroHrefs.includes('/equipo'), false);
  assert.equal(cajeroHrefs.includes('/bitacora'), false);
  assert.equal(cajeroHrefs.includes('/configuracion'), false);

  const almacenGroups = navMod.getAuthorizedNavigationGroups('almacen', null);
  const almacenHrefs = almacenGroups.flatMap((g) => g.items.map((i) => i.href));
  assert.deepEqual(almacenHrefs, ['/', '/tasas', '/inventario']);
});

test('UI-03: globals.css define tokens semánticos light/dark grafito neutral y respeta prefers-reduced-motion', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
  assert.match(css, /:root\s*\{/);
  assert.match(css, /\.dark\s*\{/);
  assert.match(css, /--bg-canvas:\s*#111113/);
  assert.match(css, /--bg-surface:\s*#19191d/);
  assert.match(css, /--bg-sidebar:\s*#151518/);
  assert.match(css, /--ease-drawer:/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test('UI-04: serie de 7 días, ticket promedio y formateo de métodos de pago operan solo sobre datos reales', () => {
  const bounds = dashMod.resolveDashboardPeriodBounds(7, new Date('2026-12-02T16:00:00Z'));
  assert.equal(bounds.orderedDates.length, 7);
  assert.equal(bounds.toDateStr, '2026-12-02');
  assert.equal(bounds.fromDateStr, '2026-11-26');

  const series = dashMod.buildDashboardDailySeries(
    bounds.orderedDates,
    [
      { day: '2026-12-01', completed_count: 2, voided_count: 0, completed_usd: 22, voided_usd: 0 },
      { day: '2026-12-02', completed_count: 1, voided_count: 0, completed_usd: 11, voided_usd: 0 },
    ],
    '2026-12-02'
  );
  assert.equal(series.totalUsd, 33);
  assert.equal(series.totalCount, 3);
  assert.equal(series.maxUsd, 22);
  assert.equal(series.bars[6].isToday, true);
  assert.equal(series.bars[6].shortLabel, 'Hoy');
  assert.equal(series.bars[5].heightPct, 100);
  assert.equal(series.bars[6].heightPct, 50);
  assert.equal(series.bars[0].heightPct, 0);

  const metric = dashMod.resolveDashboardTodaySalesMetric({
    summary: {
      total_notes_count: 2,
      completed_count: 2,
      voided_count: 0,
      gross_completed_sales_usd: 25,
      voided_sales_usd: 0,
      refunds_count: 0,
      refunds_usd: 0,
      payments_collected_usd: 25,
      change_delivered_usd: 0,
      cash_net_inflow_usd: 25,
    },
    hasError: false,
  });
  assert.equal(metric.avgTicketUsd, 12.5);
  assert.equal(dashMod.formatDashboardPaymentMethod('pago_movil', 'BS'), 'Pago móvil');
  assert.equal(dashMod.formatDashboardPaymentMethod('cash_usd', 'USD'), 'Efectivo USD');
});

test('UI-05: App Shell usa anchura fluida sin max-w-7xl global y Calculadora usa Bottom Sheet en móvil', () => {
  const shell = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/_components/DashboardShell.tsx'),
    'utf8'
  );
  assert.doesNotMatch(shell, /max-w-7xl/);
  assert.match(shell, /min-h-dvh/);

  const calc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/_components/QuickRateCalculator.tsx'),
    'utf8'
  );
  assert.match(calc, /data-presentation="bottom-sheet"/);
  assert.match(calc, /max-h-\[85dvh\]/);
  assert.match(calc, /env\(safe-area-inset-bottom\)/);
});
