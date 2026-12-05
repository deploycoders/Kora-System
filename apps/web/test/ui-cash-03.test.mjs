import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { installWebTestHooks } from './_harness.mjs';

installWebTestHooks();

const cashHelpers = await import('../src/app/(dashboard)/caja/_lib/cash-helpers.ts');

const CAJA_FILES = [
  'src/app/(dashboard)/caja/page.tsx',
  'src/app/(dashboard)/caja/loading.tsx',
  'src/app/(dashboard)/caja/_components/CashWorkspace.tsx',
  'src/app/(dashboard)/caja/_components/CashMovementsPanel.tsx',
  'src/app/(dashboard)/caja/_components/CashElapsedBadge.tsx',
  'src/app/(dashboard)/caja/_components/OpenCashRegisterForm.tsx',
  'src/app/(dashboard)/caja/_components/CloseCashRegisterForm.tsx',
  'src/app/(dashboard)/caja/_components/ClosureDetailCard.tsx',
  'src/app/(dashboard)/caja/_components/SessionHistorySection.tsx',
];

test('UI03-01: computeSessionFinancialOverview separa USD, Bs. y USDT sin alterar los cálculos del backend', () => {
  const overview = cashHelpers.computeSessionFinancialOverview({
    session: {
      opening_cash_usd: 50,
      opening_cash_bs: 500,
      opening_rate_bcv_usd: 50,
    },
    payments: [
      { currency: 'USD', amount_original: 25, amount_usd_equivalent: 25 },
      { currency: 'BS', amount_original: 1000, amount_usd_equivalent: 20 },
      { currency: 'USDT', amount_original: 10, amount_usd_equivalent: 10 },
    ],
    refunds: [
      { currency: 'USD', amount_original: 5, amount_usd_equivalent: 5 },
      { currency: 'BS', amount_original: 250, amount_usd_equivalent: 5 },
    ],
    salesCount: 3,
    changeDelivered: { usd: 2, bs: 50, totalUsdEquivalent: 3 },
    expectedSummary: {
      cash_usd: 68,
      cash_bs: 200,
      pago_movil_bs: 1000,
      transfer_bs: 0,
      card_usd: 15,
      card_bs: 500,
      usdt: 10,
    },
    totalExpectedUsd: 127,
  });

  assert.deepEqual(overview.opening, { usd: 50, bs: 500, rateBcvUsd: 50 });
  assert.deepEqual(overview.inflows, {
    usd: 25,
    bs: 1000,
    usdt: 10,
    totalUsdEquivalent: 55,
    paymentCount: 3,
    salesCount: 3,
  });
  assert.deepEqual(overview.outflows, {
    usd: 7,
    bs: 300,
    usdt: 0,
    changeUsd: 2,
    changeBs: 50,
    refundUsd: 5,
    refundBs: 250,
    refundUsdt: 0,
    totalUsdEquivalent: 13,
    refundCount: 2,
  });
  assert.deepEqual(overview.expected, {
    cashUsd: 68,
    cardUsd: 15,
    cashBs: 200,
    digitalBs: 1500,
    totalBs: 1700,
    usdt: 10,
    totalExpectedUsd: 127,
  });
});

test('UI03-02: buildSessionMovements y filterSessionMovements ordenan, enlazan notas y filtran sin acentos', () => {
  const rows = cashHelpers.buildSessionMovements({
    payments: [
      {
        id: 'p1',
        tenant_id: 't1',
        session_id: 's1',
        delivery_note_id: 'n1',
        customer_id: null,
        payment_kind: 'sale_payment',
        method: 'pago_movil',
        currency: 'BS',
        amount_original: 300,
        exchange_rate_used: 50,
        amount_usd_equivalent: 6,
        reference_code: 'PM-001',
        is_voided: false,
        created_by: 'u1',
        created_at: '2026-12-03T14:00:00Z',
      },
      {
        id: 'p2',
        tenant_id: 't1',
        session_id: 's1',
        delivery_note_id: 'n2',
        customer_id: null,
        payment_kind: 'sale_payment',
        method: 'cash_usd',
        currency: 'USD',
        amount_original: 10,
        exchange_rate_used: 1,
        amount_usd_equivalent: 10,
        reference_code: null,
        is_voided: true,
        created_by: null,
        created_at: '2026-12-03T15:00:00Z',
      },
    ],
    refunds: [
      {
        id: 'r1',
        tenant_id: 't1',
        session_id: 's1',
        delivery_note_id: 'n2',
        method: 'cash_usd',
        currency: 'USD',
        amount_original: 10,
        exchange_rate_used: 1,
        amount_usd_equivalent: 10,
        reason: 'Devolución por error de cobro',
        created_by: 'u2',
        created_at: '2026-12-03T15:30:00Z',
      },
    ],
    sales: [
      { id: 'n1', correlative_number: 101, created_by: 'u1' },
      { id: 'n2', correlative_number: 102, created_by: 'u1' },
    ],
    actorNames: {
      u1: 'María Gómez',
      u2: 'Carlos Pérez',
    },
  });

  // Orden cronológico descendente (más reciente primero)
  assert.deepEqual(rows.map((r) => r.id), ['ref-r1', 'pay-p2', 'pay-p1']);
  assert.equal(rows[0].kind, 'outflow');
  assert.equal(rows[0].actorName, 'Carlos Pérez');
  assert.match(rows[0].description, /Nota #102/);
  assert.equal(rows[1].actorName, 'María Gómez'); // fallback a created_by de la venta
  assert.equal(rows[1].isVoided, true);

  // Filtro sin acentos ("devolucion" -> "Devolución", "movil" -> "Pago móvil")
  const byReason = cashHelpers.filterSessionMovements(rows, {
    query: 'devolucion',
    kind: 'all',
    currency: 'all',
    method: 'all',
  });
  assert.deepEqual(byReason.map((r) => r.id), ['ref-r1']);

  const byMethodNoAccent = cashHelpers.filterSessionMovements(rows, {
    query: 'pago movil',
    kind: 'inflow',
    currency: 'BS',
    method: 'all',
  });
  assert.deepEqual(byMethodNoAccent.map((r) => r.id), ['pay-p1']);

  const byActorNoAccent = cashHelpers.filterSessionMovements(rows, {
    query: 'maria gomez',
    kind: 'all',
    currency: 'all',
    method: 'all',
  });
  assert.deepEqual(byActorNoAccent.map((r) => r.id), ['pay-p2', 'pay-p1']);
});

test('UI03-03: classifyDiffState y formatElapsedDuration diferencian estados sin depender solo del color', () => {
  const balanced = cashHelpers.classifyDiffState(0);
  assert.equal(balanced.kind, 'balanced');
  assert.equal(balanced.label, 'Sin diferencia');
  assert.equal(balanced.badgeVariant, 'success');

  const surplus = cashHelpers.classifyDiffState(2.5);
  assert.equal(surplus.kind, 'surplus');
  assert.equal(surplus.label, 'Sobrante');
  assert.equal(surplus.badgeVariant, 'info');

  const shortage = cashHelpers.classifyDiffState(-1.25);
  assert.equal(shortage.kind, 'shortage');
  assert.equal(shortage.label, 'Faltante');
  assert.equal(shortage.badgeVariant, 'danger');

  const start = Date.parse('2026-12-03T10:00:00Z');
  assert.equal(
    cashHelpers.formatElapsedDuration('2026-12-03T10:00:00Z', start + 20_000),
    'Menos de 1 min'
  );
  assert.equal(
    cashHelpers.formatElapsedDuration('2026-12-03T10:00:00Z', start + 42 * 60_000),
    '42 min'
  );
  assert.equal(
    cashHelpers.formatElapsedDuration('2026-12-03T10:00:00Z', start + (3 * 60 + 15) * 60_000),
    '3 h 15 min'
  );
  assert.equal(
    cashHelpers.formatElapsedDuration('2026-12-03T10:00:00Z', start + 26 * 3600_000),
    '1 d 2 h'
  );
  assert.equal(
    cashHelpers.formatElapsedDuration('2026-12-03T10:00:00Z', start - 5000),
    null
  );
});

test('UI03-04: módulo Caja usa Dialog personalizado, anti-doble envío, Sonner y tokens Tailwind v4 sin clases legacy', () => {
  for (const relPath of CAJA_FILES) {
    const src = readFileSync(resolve(process.cwd(), relPath), 'utf8');
    assert.doesNotMatch(src, /window\.confirm|window\.alert|Swal\./, `${relPath} no debe usar diálogos nativos ni SweetAlert2`);
    assert.doesNotMatch(src, /\[var\(--/, `${relPath} debe usar sintaxis canónica Tailwind v4 (-(--var))`);
    assert.doesNotMatch(
      src,
      /\b(bg|border|text)-(slate|emerald|amber|red|blue)-[0-9]{2,3}\b/,
      `${relPath} debe usar tokens semánticos de Kora para paridad Light/Dark`
    );
  }

  const openSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/caja/_components/OpenCashRegisterForm.tsx'),
    'utf8'
  );
  assert.match(openSrc, /Dialog/);
  assert.match(openSrc, /submittingRef\.current/);
  assert.match(openSrc, /notify\.success/);
  assert.match(openSrc, /notify\.error/);
  assert.match(openSrc, /openCashRegisterAction/);

  const closeSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/caja/_components/CloseCashRegisterForm.tsx'),
    'utf8'
  );
  assert.match(closeSrc, /Dialog/);
  assert.match(closeSrc, /submittingRef\.current/);
  assert.match(closeSrc, /notify\.success/);
  assert.match(closeSrc, /notify\.error/);
  assert.match(closeSrc, /closeCashRegisterAction/);
});
