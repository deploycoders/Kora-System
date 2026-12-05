import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryCookieStore,
  createMockSupabase,
  installWebTestHooks,
  testState,
} from './_harness.mjs';

installWebTestHooks();

const cashActions = await import('../src/app/actions/cash-register.ts');
const cashHelpers = await import('../src/app/(dashboard)/caja/_lib/cash-helpers.ts');
const { mapSupabaseError } = await import('../src/lib/errors/backend-error.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_OWNER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@kora.test', user_metadata: {} };
const USER_CAJERO_1 = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'cajero1@kora.test', user_metadata: {} };
const USER_CAJERO_2 = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'cajero2@kora.test', user_metadata: {} };
const USER_ALMACEN = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', email: 'almacen@kora.test', user_metadata: {} };
const SESSION_OPEN_ID = '33333333-3333-4333-8333-333333333331';
const SESSION_CLOSED_ID = '33333333-3333-4333-8333-333333333332';
const CLOSURE_ID = '44444444-4444-4444-8444-444444444441';

function form(entries) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    fd.append(key, value);
  }
  return fd;
}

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
      name: tenantId === TENANT_A ? 'Negocio A' : 'Negocio B',
      rif: 'J-12345678',
      default_iva: 0,
      is_active: true,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  };
}

function activeSub(tenantId) {
  return {
    id: `sub-${tenantId}`,
    tenant_id: tenantId,
    status: 'active',
    is_current: true,
    expires_at: '2099-01-01T00:00:00Z',
    features_snapshot: { cash_register: true, sales: true },
  };
}

function expiredSub(tenantId) {
  return {
    id: `sub-exp-${tenantId}`,
    tenant_id: tenantId,
    status: 'expired',
    is_current: true,
    expires_at: '2020-01-01T00:00:00Z',
    features_snapshot: { cash_register: true, sales: true },
  };
}

test('1) Apertura válida de caja: invoca open_cash_register con parámetros exactos y retorna sessionId', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    cashSessions: [],
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      open_cash_register: { data: SESSION_OPEN_ID, error: null },
    },
  });
  testState.supabaseClient = mock;

  const res = await cashActions.openCashRegisterAction(
    null,
    form({
      opening_cash_usd: '100',
      opening_cash_bs: '2500',
      opening_rate_bcv_usd: '50',
    })
  );

  assert.equal(res.success, true);
  assert.equal(res.sessionId, SESSION_OPEN_ID);
  assert.equal(res.error, undefined);

  const openCall = mock.rpcCalls.find((c) => c.fn === 'open_cash_register');
  assert.ok(openCall);
  assert.deepEqual(openCall.args, {
    p_tenant_id: TENANT_A,
    p_opening_cash_usd: 100,
    p_opening_cash_bs: 2500,
    p_opening_rate_bcv_usd: 50,
  });
});

test('2) Cantidades inválidas en apertura y cierre: rechaza campos vacíos, negativos, tasa cero y sessionId inválido sin invocar RPC', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
  });
  testState.supabaseClient = mock;

  const invalidOpenCases = [
    { opening_cash_usd: '', opening_cash_bs: '0', opening_rate_bcv_usd: '50' },
    { opening_cash_usd: '-10', opening_cash_bs: '0', opening_rate_bcv_usd: '50' },
    { opening_cash_usd: '0', opening_cash_bs: '-1', opening_rate_bcv_usd: '50' },
    { opening_cash_usd: '0', opening_cash_bs: '0', opening_rate_bcv_usd: '0' },
    { opening_cash_usd: '0', opening_cash_bs: '0', opening_rate_bcv_usd: '-50' },
    { opening_cash_usd: 'abc', opening_cash_bs: '0', opening_rate_bcv_usd: '50' },
  ];

  for (const payload of invalidOpenCases) {
    const res = await cashActions.openCashRegisterAction(null, form(payload));
    assert.ok(res.error, `Debe rechazar payload inválido: ${JSON.stringify(payload)}`);
    assert.equal(res.success, undefined);
  }

  const invalidCloseCases = [
    {
      session_id: 'not-a-uuid',
      cash_usd: '0',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '50',
    },
    {
      session_id: SESSION_OPEN_ID,
      cash_usd: '',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '50',
    },
    {
      session_id: SESSION_OPEN_ID,
      cash_usd: '-5',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '50',
    },
    {
      session_id: SESSION_OPEN_ID,
      cash_usd: '0',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '0',
    },
  ];

  for (const payload of invalidCloseCases) {
    const res = await cashActions.closeCashRegisterAction(null, form(payload));
    assert.ok(res.error, `Debe rechazar cierre inválido: ${JSON.stringify(payload)}`);
    assert.equal(res.success, undefined);
  }

  assert.equal(mock.rpcCalls.length, 0, 'Ningún RPC debe ejecutarse ante entradas inválidas');
});

test('3) Apertura duplicada: bloqueada si ya existe una sesión abierta y mapeada correctamente ante carrera en BD', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mockWithOpen = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    cashSessions: [
      {
        id: SESSION_OPEN_ID,
        tenant_id: TENANT_A,
        opened_by: USER_OWNER.id,
        status: 'open',
        closed_at: null,
        opening_cash_usd: 50,
        opening_cash_bs: 0,
        opening_rate_bcv_usd: 50,
      },
    ],
    rpcResponses: { tenant_has_feature: { data: true, error: null } },
  });
  testState.supabaseClient = mockWithOpen;

  const res = await cashActions.openCashRegisterAction(
    null,
    form({ opening_cash_usd: '20', opening_cash_bs: '0', opening_rate_bcv_usd: '50' })
  );
  assert.equal(res.success, undefined);
  assert.match(res.error ?? '', /ya existe una sesión de caja abierta/i);
  assert.equal(
    mockWithOpen.rpcCalls.some((c) => c.fn === 'open_cash_register'),
    false
  );

  // También si ocurre condición de carrera simultánea en PostgreSQL (P0001 / 23505)
  const mappedP0001 = mapSupabaseError({
    code: 'P0001',
    message: 'Ya existe una caja abierta para este negocio',
  });
  assert.equal(mappedP0001.code, 'CONFLICT');
  assert.match(mappedP0001.message, /sesión de caja abierta/i);

  const mapped23505 = mapSupabaseError({
    code: '23505',
    message: 'duplicate key value violates unique constraint "idx_cash_register_sessions_one_open_per_tenant"',
  });
  assert.equal(mapped23505.code, 'CONFLICT');
});

test('4) Estados de caja y parseo de arqueo persistido: distingue sin caja, caja abierta y caja cerrada', () => {
  assert.equal(
    cashHelpers.resolveCashViewState({ hasOpenSession: false, hasClosedHistory: false }),
    'no_session'
  );
  assert.equal(
    cashHelpers.resolveCashViewState({ hasOpenSession: true, hasClosedHistory: false }),
    'open'
  );
  assert.equal(
    cashHelpers.resolveCashViewState({ hasOpenSession: true, hasClosedHistory: true }),
    'open'
  );
  assert.equal(
    cashHelpers.resolveCashViewState({ hasOpenSession: false, hasClosedHistory: true }),
    'closed'
  );

  const parsed = cashHelpers.parseCashSummaryJson({
    cash_usd: 105.5,
    cash_bs: '2500.00',
    pago_movil_bs: 300,
    transfer_bs: 0,
    usdt: 10,
  });
  assert.deepEqual(parsed, {
    cash_usd: 105.5,
    cash_bs: 2500,
    pago_movil_bs: 300,
    transfer_bs: 0,
    card_usd: 0,
    card_bs: 0,
    usdt: 10,
  });
});

test('5) Cierre correcto (incluso con suscripción vencida): invoca close_cash_register con los 7 canales exactos y notas', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: expiredSub(TENANT_A) },
    cashSessions: [
      {
        id: SESSION_OPEN_ID,
        tenant_id: TENANT_A,
        opened_by: USER_CAJERO_1.id,
        status: 'open',
        closed_at: null,
        opening_cash_usd: 50,
        opening_cash_bs: 500,
        opening_rate_bcv_usd: 50,
      },
    ],
    rpcResponses: {
      close_cash_register: { data: CLOSURE_ID, error: null },
    },
  });
  testState.supabaseClient = mock;

  const res = await cashActions.closeCashRegisterAction(
    null,
    form({
      session_id: SESSION_OPEN_ID,
      cash_usd: '55',
      cash_bs: '500',
      pago_movil_bs: '300',
      transfer_bs: '0',
      card_usd: '25',
      card_bs: '1000',
      usdt: '0',
      closing_rate_bcv_usd: '50',
      notes: 'QA cierre de turno',
    })
  );

  assert.equal(res.success, true);
  assert.equal(res.sessionId, SESSION_OPEN_ID);
  assert.equal(res.closureId, CLOSURE_ID);

  const closeCall = mock.rpcCalls.find((c) => c.fn === 'close_cash_register');
  assert.ok(closeCall);
  assert.deepEqual(closeCall.args, {
    p_tenant_id: TENANT_A,
    p_session_id: SESSION_OPEN_ID,
    p_counted_summary: {
      cash_usd: 55,
      cash_bs: 500,
      pago_movil_bs: 300,
      transfer_bs: 0,
      card_usd: 25,
      card_bs: 1000,
      usdt: 0,
    },
    p_closing_rate_bcv_usd: 50,
    p_notes: 'QA cierre de turno',
  });
});

test('6) Diferencias entre efectivo esperado y contado: calcula exacto, sobrante (+) y faltante (-) coherente con SQL (incluye tarjeta USD/BS)', () => {
  const expected = {
    cash_usd: 55,
    cash_bs: 500,
    pago_movil_bs: 300,
    transfer_bs: 0,
    card_usd: 20,
    card_bs: 500, // = $10 @ 50
    usdt: 0,
  };
  // Total esperado USD = 55 + 20 + (500 + 300 + 500) / 50 = 101.00
  const countedWithDiff = {
    cash_usd: 53, // -2.00 faltante USD
    cash_bs: 600, // +100.00 Bs sobrante (= +2.00 USD @ 50)
    pago_movil_bs: 250, // -50.00 Bs faltante (= -1.00 USD @ 50)
    transfer_bs: 0,
    card_usd: 20, // 0
    card_bs: 550, // +50.00 Bs sobrante (= +1.00 USD @ 50)
    usdt: 0,
  };

  const preview = cashHelpers.computeClosingPreview(expected, countedWithDiff, 50, 101);
  assert.deepEqual(preview.diff, {
    cash_usd: -2,
    cash_bs: 100,
    pago_movil_bs: -50,
    transfer_bs: 0,
    card_usd: 0,
    card_bs: 50,
    usdt: 0,
  });
  assert.equal(preview.totalCountedUsd, 101);
  assert.equal(preview.totalDiffUsd, 0);

  const exactPreview = cashHelpers.computeClosingPreview(expected, expected, 50, 101);
  assert.equal(exactPreview.totalCountedUsd, 101);
  assert.equal(exactPreview.totalDiffUsd, 0);
});

test('7) Cierre duplicado: rechaza cerrar una sesión ya cerrada sin volver a invocar close_cash_register', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    cashSessions: [
      {
        id: SESSION_CLOSED_ID,
        tenant_id: TENANT_A,
        opened_by: USER_OWNER.id,
        status: 'closed',
        closed_at: '2026-12-01T18:00:00Z',
        opening_cash_usd: 50,
        opening_cash_bs: 0,
        opening_rate_bcv_usd: 50,
      },
    ],
  });
  testState.supabaseClient = mock;

  const res = await cashActions.closeCashRegisterAction(
    null,
    form({
      session_id: SESSION_CLOSED_ID,
      cash_usd: '50',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      card_usd: '0',
      card_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '50',
    })
  );

  assert.equal(res.success, undefined);
  assert.match(res.error ?? '', /ya está cerrada/i);
  assert.equal(
    mock.rpcCalls.some((c) => c.fn === 'close_cash_register'),
    false
  );
});

test('8) Restricciones de rol, propiedad de caja, entitlement y aislamiento multi-tenant', async () => {
  // 8a. Cajero NO puede cerrar una caja abierta por otro usuario
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mockOtherCajero = createMockSupabase({
    user: USER_CAJERO_2,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_CAJERO_2.id, 'cajero') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    cashSessions: [
      {
        id: SESSION_OPEN_ID,
        tenant_id: TENANT_A,
        opened_by: USER_CAJERO_1.id,
        status: 'open',
        closed_at: null,
        opening_cash_usd: 10,
        opening_cash_bs: 0,
        opening_rate_bcv_usd: 50,
      },
    ],
  });
  testState.supabaseClient = mockOtherCajero;

  assert.equal(
    cashHelpers.canUserCloseCashSession(
      { opened_by: USER_CAJERO_1.id, status: 'open', closed_at: null },
      USER_CAJERO_2.id,
      'cajero'
    ),
    false
  );
  assert.equal(
    cashHelpers.canUserCloseCashSession(
      { opened_by: USER_CAJERO_1.id, status: 'open', closed_at: null },
      USER_CAJERO_1.id,
      'cajero'
    ),
    true
  );
  assert.equal(
    cashHelpers.canUserCloseCashSession(
      { opened_by: USER_CAJERO_1.id, status: 'open', closed_at: null },
      USER_OWNER.id,
      'owner'
    ),
    true
  );

  const foreignCloseRes = await cashActions.closeCashRegisterAction(
    null,
    form({
      session_id: SESSION_OPEN_ID,
      cash_usd: '10',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      card_usd: '0',
      card_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '50',
    })
  );
  assert.equal(foreignCloseRes.success, undefined);
  assert.match(foreignCloseRes.error ?? '', /solo quien abrió la sesión/i);
  assert.equal(mockOtherCajero.rpcCalls.length, 0);

  // 8b. Rol almacen NO puede abrir ni cerrar caja
  const mockAlmacen = createMockSupabase({
    user: USER_ALMACEN,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_ALMACEN.id, 'almacen') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
  });
  testState.supabaseClient = mockAlmacen;

  const almacenOpen = await cashActions.openCashRegisterAction(
    null,
    form({ opening_cash_usd: '10', opening_cash_bs: '0', opening_rate_bcv_usd: '50' })
  );
  const almacenClose = await cashActions.closeCashRegisterAction(
    null,
    form({
      session_id: SESSION_OPEN_ID,
      cash_usd: '10',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      card_usd: '0',
      card_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '50',
    })
  );
  assert.ok(almacenOpen.error);
  assert.ok(almacenClose.error);
  assert.equal(mockAlmacen.rpcCalls.length, 0);

  // 8c. Aislamiento entre tenants: sesión de Tenant B NO puede cerrarse desde Tenant A
  const mockTenantIsolation = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    cashSessions: [
      {
        id: SESSION_OPEN_ID,
        tenant_id: TENANT_B,
        opened_by: USER_OWNER.id,
        status: 'open',
        closed_at: null,
        opening_cash_usd: 10,
        opening_cash_bs: 0,
        opening_rate_bcv_usd: 50,
      },
    ],
  });
  testState.supabaseClient = mockTenantIsolation;

  const crossTenantClose = await cashActions.closeCashRegisterAction(
    null,
    form({
      session_id: SESSION_OPEN_ID,
      cash_usd: '10',
      cash_bs: '0',
      pago_movil_bs: '0',
      transfer_bs: '0',
      card_usd: '0',
      card_bs: '0',
      usdt: '0',
      closing_rate_bcv_usd: '50',
    })
  );
  assert.equal(crossTenantClose.success, undefined);
  assert.match(crossTenantClose.error ?? '', /no existe para este negocio/i);
  assert.equal(mockTenantIsolation.rpcCalls.length, 0);

  // 8d. Entitlement cash_register deshabilitado bloquea apertura
  const mockFeatureDisabled = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    rpcResponses: { tenant_has_feature: { data: false, error: null } },
  });
  testState.supabaseClient = mockFeatureDisabled;

  const featureBlocked = await cashActions.openCashRegisterAction(
    null,
    form({ opening_cash_usd: '10', opening_cash_bs: '0', opening_rate_bcv_usd: '50' })
  );
  assert.equal(featureBlocked.success, undefined);
  assert.match(featureBlocked.error ?? '', /no está habilitada/i);
  assert.equal(
    mockFeatureDisabled.rpcCalls.some((c) => c.fn === 'open_cash_register'),
    false
  );
});
