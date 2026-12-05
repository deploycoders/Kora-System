import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryCookieStore,
  createMockSupabase,
  installWebTestHooks,
  testState,
} from './_harness.mjs';

installWebTestHooks();

const salesActions = await import('../src/app/actions/sales.ts');
const cashHelpers = await import('../src/app/(dashboard)/caja/_lib/cash-helpers.ts');
const salesHelpers = await import('../src/app/(dashboard)/ventas/_lib/sales-helpers.ts');
const dashboardHelpers = await import('../src/app/(dashboard)/_lib/dashboard-helpers.ts');
const { buildCommercialReportFromRows } = await import('@kora/db');
const {
  isAllowedCanonicalPaymentCurrency,
  isCashPaymentMethod,
  reconcileCanonicalPayments,
} = await import('@kora/domain');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const USER_OWNER = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'owner@kora.test',
  user_metadata: {},
};
const PRODUCT_1 = '33333333-3333-4333-8333-333333333331';
const NOTE_ID = '55555555-5555-4555-8555-555555555551';

function makeMembership(tenantId, userId, role) {
  return {
    id: `mem-${tenantId}-${userId}`,
    tenant_id: tenantId,
    user_id: userId,
    role,
    is_active: true,
    created_at: '2026-12-01T00:00:00Z',
    tenants: {
      id: tenantId,
      name: 'Negocio Card',
      rif: 'J-12345678',
      default_iva: 0,
      is_active: true,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  };
}

function makeSub(tenantId) {
  return {
    id: `sub-${tenantId}`,
    tenant_id: tenantId,
    status: 'active',
    is_current: true,
    expires_at: '2099-01-01T00:00:00Z',
    features_snapshot: { sales: true, cash_register: true },
  };
}

function makeMock(rpcResponses = {}, { withRate = false } = {}) {
  return createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    productsByTenant: {
      [TENANT_A]: [{ id: PRODUCT_1, name: 'Café Molido', price_usd: 10, is_active: true }],
    },
    tableRows: withRate
      ? {
          v_latest_official_exchange_rates: [],
          v_latest_exchange_rates: [],
          exchange_rates: [
            {
              id: '99999999-9999-4999-8999-999999999992',
              tenant_id: TENANT_A,
              currency_code: 'bcv_usd',
              rate_value: 50,
              source_note: 'Tasa de prueba',
              created_at: '2026-12-02T12:00:00Z',
            },
          ],
          v_official_rate_sync_status: [],
        }
      : {},
    rpcResponses,
  });
}

function saleForm({ qty = '2', payments = [] }) {
  const fd = new FormData();
  fd.append('iva_rate', '0');
  fd.append('item_product_id', PRODUCT_1);
  fd.append('item_qty', qty);
  fd.append('item_unit_price_usd', '');
  for (const p of payments) {
    fd.append('payment_method', p.method);
    fd.append('payment_currency', p.currency);
    fd.append('payment_amount', String(p.amount));
    fd.append('payment_exchange_rate', String(p.rate ?? ''));
    fd.append('payment_reference', String(p.reference ?? ''));
  }
  return fd;
}

function refundForm(entries) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    fd.append(key, String(value));
  }
  return fd;
}

test('CARD-01: pago completo con tarjeta USD y pago completo con tarjeta BS (con conversión)', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 1a. Tarjeta USD ($20 exactos)
  const mockUsd = makeMock();
  testState.supabaseClient = mockUsd;
  const resUsd = await salesActions.createDeliveryNoteAction(
    null,
    saleForm({
      qty: '2',
      payments: [{ method: 'card', currency: 'USD', amount: '20', rate: '1', reference: 'AP-001' }],
    })
  );
  assert.deepEqual(resUsd, { success: true });
  assert.deepEqual(mockUsd.rpcCalls[0].args.p_payments, [
    {
      method: 'card',
      currency: 'USD',
      amount_original: 20,
      exchange_rate_used: 1,
      reference_code: 'AP-001',
    },
  ]);

  // 1b. Tarjeta BS (1000 Bs @ 50 Bs./USD = $20 exactos)
  const mockBs = makeMock({}, { withRate: true });
  testState.supabaseClient = mockBs;
  const resBs = await salesActions.createDeliveryNoteAction(
    null,
    saleForm({
      qty: '2',
      payments: [{ method: 'card', currency: 'BS', amount: '1000', rate: '50', reference: 'LOTE-09' }],
    })
  );
  assert.deepEqual(resBs, { success: true });
  assert.deepEqual(mockBs.rpcCalls[0].args.p_payments, [
    {
      method: 'card',
      currency: 'BS',
      amount_original: 1000,
      exchange_rate_used: 50,
      reference_code: 'LOTE-09',
    },
  ]);
});

test('CARD-02: pago mixto efectivo + tarjeta, rechazo de tarjeta USDT y bloqueo de vuelto en tarjeta', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 2a. Pago mixto: tarjeta BS (500 Bs @ 50 = $10) + efectivo USD ($15) sobre $20 -> válido, vuelto solo desde efectivo
  const mockMixed = makeMock({}, { withRate: true });
  testState.supabaseClient = mockMixed;
  const mixedRes = await salesActions.createDeliveryNoteAction(
    null,
    saleForm({
      qty: '2',
      payments: [
        { method: 'card', currency: 'BS', amount: '500', rate: '50', reference: 'VOUCHER-7' },
        { method: 'cash_usd', currency: 'USD', amount: '15', rate: '1' },
      ],
    })
  );
  assert.deepEqual(mixedRes, { success: true });
  assert.equal(mockMixed.rpcCalls.length, 1);

  // 2b. Tarjeta en moneda USDT -> rechazada sin invocar RPC
  const mockUsdt = makeMock();
  testState.supabaseClient = mockUsdt;
  const usdtRes = await salesActions.createDeliveryNoteAction(
    null,
    saleForm({
      qty: '2',
      payments: [{ method: 'card', currency: 'USDT', amount: '20', rate: '1' }],
    })
  );
  assert.match(usdtRes.error ?? '', /moneda no corresponde/i);
  assert.equal(mockUsdt.rpcCalls.length, 0);

  // 2c. Tarjeta excediendo el total -> rechazada (nunca genera vuelto)
  const mockExcess = makeMock();
  testState.supabaseClient = mockExcess;
  const excessRes = await salesActions.createDeliveryNoteAction(
    null,
    saleForm({
      qty: '2',
      payments: [{ method: 'card', currency: 'USD', amount: '25', rate: '1' }],
    })
  );
  assert.match(excessRes.error ?? '', /pagos electrónicos.*superan el total/i);
  assert.equal(mockExcess.rpcCalls.length, 0);

  // 2d. Tarjeta BS sin tasa -> rechazada
  const mockNoRate = makeMock();
  testState.supabaseClient = mockNoRate;
  const noRateRes = await salesActions.createDeliveryNoteAction(
    null,
    saleForm({
      qty: '2',
      payments: [{ method: 'card', currency: 'BS', amount: '1000', rate: '' }],
    })
  );
  assert.match(noRateRes.error ?? '', /no hay una tasa operativa válida/i);
  assert.equal(mockNoRate.rpcCalls.length, 0);
});

test('CARD-03: devoluciones con tarjeta USD y BS, rechazo USDT y límite de devolución desde backend', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 3a. Devolución tarjeta USD
  const mockRefundUsd = makeMock({
    register_delivery_note_refund: { data: 'ref-usd-1', error: null },
  });
  testState.supabaseClient = mockRefundUsd;
  const resUsd = await salesActions.registerDeliveryNoteRefundAction(
    null,
    refundForm({
      delivery_note_id: NOTE_ID,
      method: 'card',
      currency: 'USD',
      amount_original: '10',
      exchange_rate_used: '1',
      reason: 'Reverso POS en dólares',
    })
  );
  assert.deepEqual(resUsd, { success: true });
  assert.deepEqual(mockRefundUsd.rpcCalls[0].args, {
    p_tenant_id: TENANT_A,
    p_delivery_note_id: NOTE_ID,
    p_amount_original: 10,
    p_currency: 'USD',
    p_method: 'card',
    p_exchange_rate_used: 1,
    p_reason: 'Reverso POS en dólares',
  });

  // 3b. Devolución tarjeta BS
  const mockRefundBs = makeMock({
    register_delivery_note_refund: { data: 'ref-bs-1', error: null },
  });
  testState.supabaseClient = mockRefundBs;
  const resBs = await salesActions.registerDeliveryNoteRefundAction(
    null,
    refundForm({
      delivery_note_id: NOTE_ID,
      method: 'card',
      currency: 'BS',
      amount_original: '500',
      exchange_rate_used: '50',
      reason: 'Reverso POS en bolívares',
    })
  );
  assert.deepEqual(resBs, { success: true });
  assert.equal(mockRefundBs.rpcCalls[0].args.p_currency, 'BS');
  assert.equal(mockRefundBs.rpcCalls[0].args.p_exchange_rate_used, 50);

  // 3c. Rechazo devolución tarjeta USDT
  const mockRefundUsdt = makeMock();
  testState.supabaseClient = mockRefundUsdt;
  const resUsdt = await salesActions.registerDeliveryNoteRefundAction(
    null,
    refundForm({
      delivery_note_id: NOTE_ID,
      method: 'card',
      currency: 'USDT',
      amount_original: '10',
      exchange_rate_used: '1',
      reason: 'Moneda inválida',
    })
  );
  assert.match(resUsdt.error ?? '', /moneda no corresponde/i);
  assert.equal(mockRefundUsdt.rpcCalls.length, 0);

  // 3d. Límite de devolución excedido devuelto por PostgreSQL (P0001)
  const mockLimit = makeMock({
    register_delivery_note_refund: {
      data: null,
      error: {
        code: 'P0001',
        message: 'La devolución supera el importe pendiente de devolver. Máximo disponible: 5.00 USD',
      },
    },
  });
  testState.supabaseClient = mockLimit;
  const resLimit = await salesActions.registerDeliveryNoteRefundAction(
    null,
    refundForm({
      delivery_note_id: NOTE_ID,
      method: 'card',
      currency: 'USD',
      amount_original: '15',
      exchange_rate_used: '1',
      reason: 'Supera el saldo pendiente',
    })
  );
  assert.equal(resLimit.success, undefined);
  assert.match(resLimit.error ?? '', /devolución supera el importe pendiente/i);
});

test('CARD-04: visualización en POS, reportes, dashboard, movimientos y cierres históricos sin claves de tarjeta', () => {
  // Etiquetas diferenciando moneda
  assert.equal(salesHelpers.formatPaymentMethodLabel('card', 'USD'), 'Tarjeta USD');
  assert.equal(salesHelpers.formatPaymentMethodLabel('card', 'BS'), 'Tarjeta Bs.');
  assert.equal(dashboardHelpers.formatDashboardPaymentMethod('card', 'USD'), 'Tarjeta USD');
  assert.equal(dashboardHelpers.formatDashboardPaymentMethod('card', 'BS'), 'Tarjeta Bs.');
  assert.equal(cashHelpers.formatCashPaymentMethodLabel('card', 'USD'), 'Tarjeta USD');
  assert.equal(cashHelpers.formatCashPaymentMethodLabel('card', 'BS'), 'Tarjeta Bs.');

  // Cálculo de saldo pendiente en ambas monedas de tarjeta
  assert.equal(salesHelpers.computeRemainingForPaymentMethod(12.5, 'card', '1', 'USD'), '12.50');
  assert.equal(salesHelpers.computeRemainingForPaymentMethod(12.5, 'card', '50', 'BS'), '625.00');

  // Compatibilidad con cierre histórico de 5 claves (sin card_usd ni card_bs)
  const legacyClosure = cashHelpers.parseCashSummaryJson({
    cash_usd: 100,
    cash_bs: 2000,
    pago_movil_bs: 500,
    transfer_bs: 0,
    usdt: 10,
  });
  assert.equal(legacyClosure.card_usd, 0);
  assert.equal(legacyClosure.card_bs, 0);

  // Reporte comercial agrupa tarjeta USD y tarjeta BS por separado sin mezclarlas con efectivo
  const report = buildCommercialReportFromRows({
    from: '2026-12-01T00:00:00Z',
    to: '2026-12-05T00:00:00Z',
    notes: [
      { id: 'n1', status: 'completed', total_usd: 50, change_usd: 0, created_at: '2026-12-03T10:00:00Z' },
    ],
    items: [],
    payments: [
      { payment_kind: 'sale_payment', method: 'card', currency: 'USD', amount_original: 20, amount_usd_equivalent: 20, created_at: '2026-12-03T10:00:00Z' },
      { payment_kind: 'sale_payment', method: 'card', currency: 'BS', amount_original: 1000, amount_usd_equivalent: 20, created_at: '2026-12-03T10:00:00Z' },
      { payment_kind: 'sale_payment', method: 'cash_usd', currency: 'USD', amount_original: 10, amount_usd_equivalent: 10, created_at: '2026-12-03T10:00:00Z' },
    ],
    refunds: [
      { method: 'card', currency: 'BS', amount_original: 250, amount_usd_equivalent: 5, created_at: '2026-12-03T11:00:00Z' },
    ],
  });

  const cardBsRow = report.payments_by_method.find((r) => r.method === 'card' && r.currency === 'BS');
  const cardUsdRow = report.payments_by_method.find((r) => r.method === 'card' && r.currency === 'USD');
  const cashUsdRow = report.payments_by_method.find((r) => r.method === 'cash_usd' && r.currency === 'USD');

  assert.ok(cardBsRow);
  assert.equal(cardBsRow.collected_original, 1000);
  assert.equal(cardBsRow.refunded_original, 250);
  assert.equal(cardBsRow.net_original, 750);
  assert.equal(cardBsRow.net_usd, 15);

  assert.ok(cardUsdRow);
  assert.equal(cardUsdRow.collected_original, 20);
  assert.equal(cardUsdRow.net_usd, 20);

  assert.ok(cashUsdRow);
  assert.equal(cashUsdRow.net_usd, 10);

  // Movimientos de caja muestran Tarjeta USD y Tarjeta Bs. con filtro sin acentos
  const movements = cashHelpers.buildSessionMovements({
    payments: [
      {
        id: 'p-card-usd',
        tenant_id: TENANT_A,
        session_id: 's1',
        delivery_note_id: NOTE_ID,
        customer_id: null,
        payment_kind: 'sale_payment',
        method: 'card',
        currency: 'USD',
        amount_original: 20,
        exchange_rate_used: 1,
        amount_usd_equivalent: 20,
        reference_code: 'POS-USD-1',
        is_voided: false,
        created_by: USER_OWNER.id,
        created_at: '2026-12-03T12:00:00Z',
      },
      {
        id: 'p-card-bs',
        tenant_id: TENANT_A,
        session_id: 's1',
        delivery_note_id: NOTE_ID,
        customer_id: null,
        payment_kind: 'sale_payment',
        method: 'card',
        currency: 'BS',
        amount_original: 1000,
        exchange_rate_used: 50,
        amount_usd_equivalent: 20,
        reference_code: 'POS-BS-2',
        is_voided: false,
        created_by: USER_OWNER.id,
        created_at: '2026-12-03T12:05:00Z',
      },
    ],
    refunds: [],
    sales: [{ id: NOTE_ID, correlative_number: 42, created_by: USER_OWNER.id }],
    actorNames: { [USER_OWNER.id]: 'Propietario' },
  });

  assert.equal(movements[0].methodLabel, 'Tarjeta Bs.');
  assert.equal(movements[1].methodLabel, 'Tarjeta USD');

  const onlyCardUsd = cashHelpers.filterSessionMovements(movements, {
    query: 'tarjeta',
    kind: 'inflow',
    currency: 'USD',
    method: 'card',
  });
  assert.deepEqual(onlyCardUsd.map((m) => m.id), ['pay-p-card-usd']);
});

test('CARD-05: @kora/domain reconcileCanonicalPayments real soporta card USD/BS, rechaza USDT y nunca genera vuelto desde tarjeta', () => {
  assert.equal(isCashPaymentMethod('CARD'), false);
  assert.equal(isAllowedCanonicalPaymentCurrency('card', 'USD'), true);
  assert.equal(isAllowedCanonicalPaymentCurrency('card', 'BS'), true);
  assert.equal(isAllowedCanonicalPaymentCurrency('card', 'USDT'), false);

  const mixed = reconcileCanonicalPayments(25, [
    { method: 'card', currency: 'BS', amountOriginal: 500, exchangeRateUsed: 50 },
    { method: 'cash_usd', currency: 'USD', amountOriginal: 20 },
  ]);
  assert.equal(mixed.isValidCombination, true);
  assert.equal(mixed.totalElectronicUsd, 10);
  assert.equal(mixed.totalCashUsd, 20);
  assert.equal(mixed.changeUsd, 5);
  assert.equal(mixed.changeCurrency, 'USD');

  const overCard = reconcileCanonicalPayments(25, [
    { method: 'card', currency: 'USD', amountOriginal: 30 },
  ]);
  assert.equal(overCard.isValidCombination, false);
  assert.equal(overCard.changeUsd, 0);

  assert.throws(
    () => reconcileCanonicalPayments(10, [{ method: 'card', currency: 'USDT', amountOriginal: 10 }]),
    /moneda no corresponde/i
  );
});
