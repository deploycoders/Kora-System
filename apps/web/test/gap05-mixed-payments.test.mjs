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

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_CAJERO = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'cajero@kora.test', user_metadata: {} };
const PRODUCT_1 = '33333333-3333-4333-8333-333333333331';
const PRODUCT_2 = '33333333-3333-4333-8333-333333333332';
const PRODUCT_INACTIVE = '33333333-3333-4333-8333-333333333333';

function makeMembership(tenantId, userId, role, { tenantActive = true, membershipActive = true } = {}) {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    tenant_id: tenantId,
    user_id: userId,
    role,
    is_active: membershipActive,
    created_at: '2026-01-01T00:00:00Z',
    tenants: {
      id: tenantId,
      name: tenantId === TENANT_A ? 'Tenant A' : 'Tenant B',
      rif: 'J-00000000-1',
      default_iva: 16,
      is_active: tenantActive,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  };
}

function activeSub(tenantId, status = 'active') {
  return {
    id: '88888888-8888-4888-8888-888888888888',
    tenant_id: tenantId,
    status,
    is_current: true,
    expires_at: '2099-01-01T00:00:00Z',
    plan_code_snapshot: 'pro',
    plan_name_snapshot: 'Pro',
    max_users_snapshot: 10,
  };
}

function makeAuthorizedMock({ role = 'cajero', subStatus = 'active', withRate = false } = {}) {
  return createMockSupabase({
    user: USER_CAJERO,
    membershipByTenant: {
      [TENANT_A]: makeMembership(TENANT_A, USER_CAJERO.id, role),
    },
    subscriptionByTenant: {
      [TENANT_A]: activeSub(TENANT_A, subStatus),
    },
    productsByTenant: {
      [TENANT_A]: [
        { id: PRODUCT_1, name: 'Harina', price_usd: 10.0, is_active: true },
        { id: PRODUCT_2, name: 'Aceite', price_usd: 4.0, is_active: true },
        { id: PRODUCT_INACTIVE, name: 'Descontinuado', price_usd: 5.0, is_active: false },
      ],
    },
    tableRows: withRate
      ? {
          v_latest_official_exchange_rates: [
            {
              id: '99999999-9999-4999-8999-999999999991',
              currency_code: 'bcv_usd',
              rate_value: 50,
              effective_date: '2026-12-01',
              revision: 1,
              is_correction: false,
              provider_id: 'bcv_today_v1',
              source_label: 'BCV de prueba',
              captured_at: '2026-12-01T12:00:00Z',
              created_at: '2026-12-01T12:00:00Z',
            },
          ],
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
  });
}

function buildSaleForm({
  items = [{ productId: PRODUCT_1, qty: '2', unitPriceUsd: '' }],
  payments = [],
  ivaRate = '0',
  extra = {},
} = {}) {
  const fd = new FormData();
  if (ivaRate !== undefined) fd.append('iva_rate', String(ivaRate));
  for (const item of items) {
    fd.append('item_product_id', String(item.productId ?? ''));
    fd.append('item_qty', String(item.qty ?? ''));
    fd.append('item_unit_price_usd', String(item.unitPriceUsd ?? ''));
  }
  for (const p of payments) {
    fd.append('payment_method', String(p.method ?? ''));
    fd.append('payment_currency', String(p.currency ?? ''));
    fd.append('payment_amount', String(p.amount ?? ''));
    fd.append('payment_exchange_rate', String(p.rate ?? ''));
    fd.append('payment_reference', String(p.reference ?? ''));
  }
  for (const [k, v] of Object.entries(extra)) {
    fd.append(k, String(v));
  }
  return fd;
}

test('GAP-05 (1): venta pagada con un único método exacto (con IVA)', async () => {
  const mock = makeAuthorizedMock();
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // PRODUCT_1 = $10 * 2 = $20; IVA 16% = $3.20; Total = $23.20
  const res = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '2' }],
      ivaRate: '16',
      payments: [{ method: 'cash_usd', currency: 'USD', amount: '23.20', rate: '1' }],
    })
  );

  assert.deepEqual(res, { success: true });
  assert.equal(mock.rpcCalls.length, 1);
  assert.deepEqual(mock.rpcCalls[0], {
    fn: 'create_delivery_note',
    args: {
      p_tenant_id: TENANT_A,
      p_iva_rate: 16,
      p_items: [{ product_id: PRODUCT_1, qty: 2 }],
      p_payments: [
        { method: 'cash_usd', currency: 'USD', amount_original: 23.2, exchange_rate_used: 1 },
      ],
    },
  });
});

test('GAP-05 (2): venta pagada con dos métodos mixtos (USD + BS con tasa)', async () => {
  const mock = makeAuthorizedMock({ withRate: true });
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // Total = $10 * 1 + $4 * 2 = $18.00 (IVA 0%)
  // Pago 1: cash_usd $10; Pago 2: pago_movil Bs 400 @ 50 = $8 -> Total $18.00 exacto
  const res = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [
        { productId: PRODUCT_1, qty: '1' },
        { productId: PRODUCT_2, qty: '2' },
      ],
      ivaRate: '0',
      payments: [
        { method: 'cash_usd', currency: 'USD', amount: '10', rate: '1' },
        { method: 'pago_movil', currency: 'BS', amount: '400', rate: '50', reference: 'PM-8841' },
      ],
    })
  );

  assert.deepEqual(res, { success: true });
  assert.equal(mock.rpcCalls.length, 1);
  assert.deepEqual(mock.rpcCalls[0].args.p_payments, [
    { method: 'cash_usd', currency: 'USD', amount_original: 10, exchange_rate_used: 1 },
    {
      method: 'pago_movil',
      currency: 'BS',
      amount_original: 400,
      exchange_rate_used: 50,
      reference_code: 'PM-8841',
    },
  ]);
});

test('GAP-05 (3): venta pagada con tres métodos mixtos (orden preservado para PostgreSQL)', async () => {
  const mock = makeAuthorizedMock({ withRate: true });
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // Total = $10 * 2 = $20.00
  // Pago 1: cash_usd $5; Pago 2: pago_movil Bs 350 @ 50 = $7; Pago 3: usdt $8 -> Total $20.00
  const res = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '2' }],
      ivaRate: '0',
      payments: [
        { method: 'cash_usd', currency: 'USD', amount: '5', rate: '1' },
        { method: 'pago_movil', currency: 'BS', amount: '350', rate: '50', reference: 'PM-123' },
        { method: 'usdt', currency: 'USDT', amount: '8', rate: '1', reference: 'BIN-777' },
      ],
    })
  );

  assert.deepEqual(res, { success: true });
  assert.equal(mock.rpcCalls.length, 1);
  assert.deepEqual(mock.rpcCalls[0].args.p_payments, [
    { method: 'cash_usd', currency: 'USD', amount_original: 5, exchange_rate_used: 1 },
    {
      method: 'pago_movil',
      currency: 'BS',
      amount_original: 350,
      exchange_rate_used: 50,
      reference_code: 'PM-123',
    },
    {
      method: 'usdt',
      currency: 'USDT',
      amount_original: 8,
      exchange_rate_used: 1,
      reference_code: 'BIN-777',
    },
  ]);
});

test('GAP-05 (4): suma inferior al total (pago parcial o vacío) es rechazada sin llamar al RPC', async () => {
  const mock = makeAuthorizedMock({ withRate: true });
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // Total $20.00; pagos suman $15.00
  const partialRes = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '2' }],
      payments: [
        { method: 'cash_usd', currency: 'USD', amount: '10', rate: '1' },
        { method: 'pago_movil', currency: 'BS', amount: '250', rate: '50' },
      ],
    })
  );
  assert.ok(partialRes.error);
  assert.match(partialRes.error, /Pago insuficiente/);
  assert.equal(partialRes.success, undefined);

  // Sin pagos
  const emptyRes = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '2' }],
      payments: [],
    })
  );
  assert.ok(emptyRes.error);
  assert.equal(emptyRes.success, undefined);
  assert.equal(mock.rpcCalls.length, 0);
});

test('GAP-05 (5): suma superior al total rechaza excedentes electrónicos y vuelto inválido; preserva vuelto válido en efectivo', async () => {
  const mock = makeAuthorizedMock({ withRate: true });
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 5a) Electrónicos exceden el total ($20): pago_movil $12 + usdt $10 = $22 > $20 -> RECHAZADO
  const electronicOverRes = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '2' }],
      payments: [
        { method: 'pago_movil', currency: 'BS', amount: '600', rate: '50' },
        { method: 'usdt', currency: 'USDT', amount: '10', rate: '1' },
      ],
    })
  );
  assert.ok(electronicOverRes.error);
  assert.match(electronicOverRes.error, /electrónicos/i);
  assert.equal(mock.rpcCalls.length, 0);

  // 5b) Efectivo excede el total pero el último pago en efectivo no cubre el vuelto ($24 + $1 = $25 -> vuelto $5 > $1) -> RECHAZADO
  const invalidCashChangeRes = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '2' }],
      payments: [
        { method: 'cash_usd', currency: 'USD', amount: '24', rate: '1' },
        { method: 'cash_usd', currency: 'USD', amount: '1', rate: '1' },
      ],
    })
  );
  assert.ok(invalidCashChangeRes.error);
  assert.match(invalidCashChangeRes.error, /último pago en efectivo/i);
  assert.equal(mock.rpcCalls.length, 0);

  // 5c) Efectivo con vuelto válido cubierto por el último pago en efectivo ($10 pago móvil + $15 efectivo sobre venta $20 -> vuelto $5 <= $15) -> ACEPTADO (contrato PostgreSQL + @kora/domain)
  const validCashChangeRes = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '2' }],
      payments: [
        { method: 'pago_movil', currency: 'BS', amount: '500', rate: '50' },
        { method: 'cash_usd', currency: 'USD', amount: '15', rate: '1' },
      ],
    })
  );
  assert.deepEqual(validCashChangeRes, { success: true });
  assert.equal(mock.rpcCalls.length, 1);
});

test('GAP-05 (6): importe cero, negativo, NaN, Infinity o equivalente USD = 0 rechazados sin llamar al RPC', async () => {
  const mock = makeAuthorizedMock();
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  for (const badAmount of ['0', '-10', 'NaN', 'Infinity', '-Infinity']) {
    const res = await salesActions.createDeliveryNoteAction(
      null,
      buildSaleForm({
        items: [{ productId: PRODUCT_1, qty: '1' }],
        payments: [{ method: 'cash_usd', currency: 'USD', amount: badAmount, rate: '1' }],
      })
    );
    assert.ok(res.error, `Debe rechazar importe "${badAmount}"`);
  }

  // Equivalente USD que redondea a 0.00 (Bs 0.01 @ 50 = 0.0002 -> 0.00)
  const tinyBsRes = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '1' }],
      payments: [
        { method: 'cash_usd', currency: 'USD', amount: '10', rate: '1' },
        { method: 'pago_movil', currency: 'BS', amount: '0.01', rate: '50' },
      ],
    })
  );
  assert.ok(tinyBsRes.error);
  assert.equal(mock.rpcCalls.length, 0);
});

test('GAP-05 (7): método de pago inválido (incluyendo enums legacy) rechazado sin llamar al RPC', async () => {
  const mock = makeAuthorizedMock();
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  for (const badMethod of ['CASH_USD', 'USDT_BINANCE', 'zelle', 'customer_credit', '']) {
    const res = await salesActions.createDeliveryNoteAction(
      null,
      buildSaleForm({
        items: [{ productId: PRODUCT_1, qty: '1' }],
        payments: [{ method: badMethod, currency: 'USD', amount: '10', rate: '1' }],
      })
    );
    assert.ok(res.error, `Debe rechazar método "${badMethod}"`);
  }
  assert.equal(mock.rpcCalls.length, 0);
});

test('GAP-05 (8): moneda no admitida o inconsistente con el método rechazada sin llamar al RPC', async () => {
  const mock = makeAuthorizedMock();
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  const cases = [
    { method: 'cash_usd', currency: 'EUR', amount: '10', rate: '1' },
    { method: 'cash_bs', currency: 'VES', amount: '500', rate: '50' },
    { method: 'cash_usd', currency: 'BS', amount: '500', rate: '50' },
    { method: 'pago_movil', currency: 'USD', amount: '10', rate: '1' },
    { method: 'usdt', currency: 'USD', amount: '10', rate: '1' },
  ];

  for (const payment of cases) {
    const res = await salesActions.createDeliveryNoteAction(
      null,
      buildSaleForm({
        items: [{ productId: PRODUCT_1, qty: '1' }],
        payments: [payment],
      })
    );
    assert.ok(res.error, `Debe rechazar combinación ${payment.method}/${payment.currency}`);
  }
  assert.equal(mock.rpcCalls.length, 0);
});

test('GAP-05 (9): datos malformados y total manipulado desde cliente rechazados sin llamar al RPC', async () => {
  const mock = makeAuthorizedMock();
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 9a) Importe alfanumérico / coma decimal
  for (const malformedAmount of ['10abc', '10,50', '1e3']) {
    const res = await salesActions.createDeliveryNoteAction(
      null,
      buildSaleForm({
        items: [{ productId: PRODUCT_1, qty: '1' }],
        payments: [{ method: 'cash_usd', currency: 'USD', amount: malformedAmount, rate: '1' }],
      })
    );
    assert.ok(res.error, `Debe rechazar monto malformado "${malformedAmount}"`);
  }

  // 9b) Pago en BS sin tasa o con tasa <= 0
  const missingBsRate = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '1' }],
      payments: [{ method: 'pago_movil', currency: 'BS', amount: '500', rate: '' }],
    })
  );
  assert.ok(missingBsRate.error);

  const zeroBsRate = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '1' }],
      payments: [{ method: 'pago_movil', currency: 'BS', amount: '500', rate: '0' }],
    })
  );
  assert.ok(zeroBsRate.error);

  // 9c) payments_json malformado
  const badJson = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '1' }],
      extra: { payments_json: '{bad-json' },
    })
  );
  assert.ok(badJson.error);

  // 9d) Producto duplicado
  const dupProduct = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [
        { productId: PRODUCT_1, qty: '1' },
        { productId: PRODUCT_1, qty: '1' },
      ],
      payments: [{ method: 'cash_usd', currency: 'USD', amount: '20', rate: '1' }],
    })
  );
  assert.ok(dupProduct.error);

  // 9e) Producto inactivo
  const inactiveProduct = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_INACTIVE, qty: '1' }],
      payments: [{ method: 'cash_usd', currency: 'USD', amount: '5', rate: '1' }],
    })
  );
  assert.ok(inactiveProduct.error);

  // 9f) Cliente manipula total_usd=1 en FormData intentando pagar $1 por un producto de $10 -> servidor ignora total_usd y rechaza
  const tamperedTotal = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '1' }],
      payments: [{ method: 'cash_usd', currency: 'USD', amount: '1', rate: '1' }],
      extra: { total_usd: '1', total: '1' },
    })
  );
  assert.ok(tamperedTotal.error);
  assert.match(tamperedTotal.error, /Pago insuficiente/);

  assert.equal(mock.rpcCalls.length, 0);
});

test('GAP-05 (10): usuario no autenticado, rol sin permisos, tenant ajeno o suscripción vencida bloqueados antes de consultar productos o RPC', async () => {
  const validForm = () =>
    buildSaleForm({
      items: [{ productId: PRODUCT_1, qty: '1' }],
      payments: [{ method: 'cash_usd', currency: 'USD', amount: '10', rate: '1' }],
    });

  // 10a) No autenticado
  const anonMock = createMockSupabase({ user: null });
  testState.supabaseClient = anonMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const anonRes = await salesActions.createDeliveryNoteAction(null, validForm());
  assert.ok(anonRes.error);
  assert.equal(anonMock.rpcCalls.length, 0);
  assert.equal(anonMock.fromCalls.includes('products'), false);

  // 10b) Rol sin permisos (almacen)
  const almacenMock = makeAuthorizedMock({ role: 'almacen' });
  testState.supabaseClient = almacenMock;
  const almacenRes = await salesActions.createDeliveryNoteAction(null, validForm());
  assert.ok(almacenRes.error);
  assert.equal(almacenMock.rpcCalls.length, 0);
  assert.equal(almacenMock.fromCalls.includes('products'), false);

  // 10c) Cookie manipulada hacia tenant ajeno (TENANT_B)
  const crossTenantMock = makeAuthorizedMock({ role: 'owner' });
  testState.supabaseClient = crossTenantMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_B });
  const crossRes = await salesActions.createDeliveryNoteAction(null, validForm());
  assert.ok(crossRes.error);
  assert.equal(crossTenantMock.rpcCalls.length, 0);
  assert.equal(crossTenantMock.fromCalls.includes('products'), false);

  // 10d) Suscripción vencida (emisión de ventas bloqueada)
  const expiredSubMock = makeAuthorizedMock({ role: 'owner', subStatus: 'expired' });
  testState.supabaseClient = expiredSubMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const expiredRes = await salesActions.createDeliveryNoteAction(null, validForm());
  assert.ok(expiredRes.error);
  assert.equal(expiredSubMock.rpcCalls.length, 0);
  assert.equal(expiredSubMock.fromCalls.includes('products'), false);
});
