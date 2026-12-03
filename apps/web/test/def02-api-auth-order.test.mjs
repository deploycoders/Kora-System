import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryCookieStore,
  createMockSupabase,
  installWebTestHooks,
  testState,
} from './_harness.mjs';

installWebTestHooks();

const plansRoute = await import('../src/app/api/platform/plans/route.ts');
const tenantsRoute = await import('../src/app/api/platform/tenants/route.ts');
const billingOptionsRoute = await import('../src/app/api/platform/billing-options/route.ts');
const subscriptionsRoute = await import('../src/app/api/platform/subscriptions/route.ts');
const tenantContextRoute = await import('../src/app/api/tenant-context/route.ts');

const ADMIN_USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'admin@kora.test', user_metadata: {} };
const REGULAR_USER = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'user@kora.test', user_metadata: {} };
const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';
const FOREIGN_UUID = '99999999-9999-4999-8999-999999999999';

function spyRequest(method, url, rawBody) {
  let jsonCalled = false;
  return {
    get jsonCalled() {
      return jsonCalled;
    },
    request: {
      method,
      url,
      async json() {
        jsonCalled = true;
        return JSON.parse(rawBody);
      },
    },
  };
}

const PLATFORM_MUTATING_ENDPOINTS = [
  {
    name: 'POST /api/platform/plans',
    handler: plansRoute.POST,
    method: 'POST',
    url: 'http://localhost:3000/api/platform/plans',
    validPayload: {
      code: 'pro_qa',
      name: 'Plan Pro QA',
      description: 'Plan de prueba',
      maxUsers: 10,
      features: { sales: true },
    },
    expectedStatus: 201,
    expectedRpc: 'platform_create_plan',
  },
  {
    name: 'POST /api/platform/tenants',
    handler: tenantsRoute.POST,
    method: 'POST',
    url: 'http://localhost:3000/api/platform/tenants',
    validPayload: {
      name: 'Comercio QA',
      ownerEmail: 'owner@kora.test',
      billingOptionId: VALID_UUID_1,
      rif: 'J-12345678-0',
      defaultIva: 16,
    },
    expectedStatus: 201,
    expectedRpc: 'platform_create_tenant',
  },
  {
    name: 'POST /api/platform/billing-options',
    handler: billingOptionsRoute.POST,
    method: 'POST',
    url: 'http://localhost:3000/api/platform/billing-options',
    validPayload: {
      planId: VALID_UUID_1,
      billingPeriod: 'monthly',
      currencyCode: 'USD',
      priceAmount: 29.99,
    },
    expectedStatus: 201,
    expectedRpc: 'platform_create_billing_option',
  },
  {
    name: 'POST /api/platform/subscriptions',
    handler: subscriptionsRoute.POST,
    method: 'POST',
    url: 'http://localhost:3000/api/platform/subscriptions',
    validPayload: {
      mode: 'assign',
      tenantId: VALID_UUID_1,
      billingOptionId: VALID_UUID_2,
    },
    expectedStatus: 201,
    expectedRpc: 'platform_assign_subscription',
  },
  {
    name: 'PATCH /api/platform/subscriptions',
    handler: subscriptionsRoute.PATCH,
    method: 'PATCH',
    url: 'http://localhost:3000/api/platform/subscriptions',
    validPayload: {
      tenantId: VALID_UUID_1,
      newStatus: 'suspended',
      reason: 'Falta de pago QA',
    },
    expectedStatus: 200,
    expectedRpc: 'platform_set_subscription_status',
  },
];

for (const endpoint of PLATFORM_MUTATING_ENDPOINTS) {
  test(`DEF-02 [${endpoint.name}]: anónimo recibe 401 UNAUTHENTICATED sin leer JSON (vacío, inválido y malformado)`, async () => {
    for (const rawBody of ['{}', '{bad-json', JSON.stringify(endpoint.validPayload)]) {
      const mock = createMockSupabase({ user: null });
      testState.supabaseClient = mock;
      const spy = spyRequest(endpoint.method, endpoint.url, rawBody);

      const res = await endpoint.handler(spy.request);
      const body = await res.json();

      assert.equal(res.status, 401);
      assert.deepEqual(body, {
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Debes iniciar sesión para continuar.',
        },
      });
      assert.equal(spy.jsonCalled, false, 'No debe leer request.json() sin sesión');
      assert.equal(mock.rpcCalls.length, 0, 'No debe invocar ningún RPC sin sesión');
    }
  });

  test(`DEF-02 [${endpoint.name}]: autenticado sin rol platform_admin recibe 403 FORBIDDEN sin leer JSON`, async () => {
    for (const rawBody of ['{}', '{bad-json', JSON.stringify(endpoint.validPayload)]) {
      const mock = createMockSupabase({ user: REGULAR_USER, isPlatformAdmin: false });
      testState.supabaseClient = mock;
      const spy = spyRequest(endpoint.method, endpoint.url, rawBody);

      const res = await endpoint.handler(spy.request);
      const body = await res.json();

      assert.equal(res.status, 403);
      assert.deepEqual(body, {
        error: {
          code: 'FORBIDDEN',
          message: 'No tienes permisos para realizar esta operación.',
        },
      });
      assert.equal(spy.jsonCalled, false, 'No debe leer request.json() sin permisos');
      assert.deepEqual(
        mock.rpcCalls.map((c) => c.fn),
        ['is_platform_admin']
      );
    }
  });

  test(`DEF-02 [${endpoint.name}]: platform_admin autorizado recibe 400 VALIDATION_ERROR con JSON malformado o inválido y éxito con payload válido`, async () => {
    // 1) JSON malformado -> 400 VALIDATION_ERROR (nunca 500 ni leak de parser)
    const malformedMock = createMockSupabase({ user: ADMIN_USER, isPlatformAdmin: true });
    testState.supabaseClient = malformedMock;
    const malformedSpy = spyRequest(endpoint.method, endpoint.url, '{bad-json');
    const malformedRes = await endpoint.handler(malformedSpy.request);
    const malformedBody = await malformedRes.json();

    assert.equal(malformedRes.status, 400);
    assert.deepEqual(malformedBody, {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Los datos enviados no son válidos.',
      },
    });
    assert.equal(malformedSpy.jsonCalled, true);

    // 2) Esquema Zod inválido -> 400 VALIDATION_ERROR
    const invalidMock = createMockSupabase({ user: ADMIN_USER, isPlatformAdmin: true });
    testState.supabaseClient = invalidMock;
    const invalidSpy = spyRequest(endpoint.method, endpoint.url, '{}');
    const invalidRes = await endpoint.handler(invalidSpy.request);
    const invalidBody = await invalidRes.json();

    assert.equal(invalidRes.status, 400);
    assert.equal(invalidBody.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(
      invalidMock.rpcCalls.map((c) => c.fn),
      ['is_platform_admin']
    );

    // 3) Payload válido -> 201 / 200 y ejecución del RPC correspondiente
    const okMock = createMockSupabase({
      user: ADMIN_USER,
      isPlatformAdmin: true,
      plansById: {
        [VALID_UUID_2]: {
          id: VALID_UUID_2,
          code: 'pro_qa',
          name: 'Plan Pro QA',
          is_active: true,
          max_users: 10,
        },
      },
      billingOptions: [
        {
          id: VALID_UUID_1,
          plan_id: VALID_UUID_2,
          billing_period: 'monthly',
          duration_months: 1,
          currency_code: 'USD',
          price_amount: 29.99,
          is_active: true,
        },
      ],
    });
    testState.supabaseClient = okMock;
    testState.authAdminGateway = {
      async findAuthUsersByEmail(email) {
        return {
          ok: true,
          users: [
            {
              id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
              email,
              emailConfirmed: true,
              pendingOwnerActivation: false,
            },
          ],
        };
      },
    };
    const okSpy = spyRequest(endpoint.method, endpoint.url, JSON.stringify(endpoint.validPayload));
    const okRes = await endpoint.handler(okSpy.request);
    const okBody = await okRes.json();

    assert.equal(okRes.status, endpoint.expectedStatus);
    assert.ok(okBody.data.id);
    assert.deepEqual(
      okMock.rpcCalls.map((c) => c.fn),
      ['is_platform_admin', endpoint.expectedRpc]
    );
  });
}

test('DEF-02 [PUT /api/tenant-context]: anónimo recibe 401 sin leer JSON; sin membresía recibe 403; autorizado valida 400/200', async () => {
  const url = 'http://localhost:3000/api/tenant-context';

  // 1) Anónimo con {} o JSON malformado -> 401 sin llamar request.json()
  for (const rawBody of ['{}', '{bad-json', JSON.stringify({ tenantId: VALID_UUID_1 })]) {
    testState.supabaseClient = createMockSupabase({ user: null });
    testState.cookieStore = createMemoryCookieStore();
    const spy = spyRequest('PUT', url, rawBody);

    const res = await tenantContextRoute.PUT(spy.request);
    const body = await res.json();

    assert.equal(res.status, 401);
    assert.equal(body.error.code, 'UNAUTHENTICATED');
    assert.equal(spy.jsonCalled, false);
    assert.equal(testState.cookieStore.setCalls.length, 0);
  }

  // 2) Autenticado con JSON malformado o esquema inválido -> 400 VALIDATION_ERROR
  for (const rawBody of ['{bad-json', '{}', JSON.stringify({ tenantId: 'no-es-uuid' })]) {
    testState.supabaseClient = createMockSupabase({ user: REGULAR_USER });
    testState.cookieStore = createMemoryCookieStore();
    const spy = spyRequest('PUT', url, rawBody);

    const res = await tenantContextRoute.PUT(spy.request);
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(testState.cookieStore.setCalls.length, 0);
  }

  // 3) Autenticado sin membresía en el tenant solicitado -> 403 FORBIDDEN y no modifica cookie
  testState.supabaseClient = createMockSupabase({ user: REGULAR_USER, membershipByTenant: {} });
  testState.cookieStore = createMemoryCookieStore();
  const forbiddenRes = await tenantContextRoute.PUT(
    new Request(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: FOREIGN_UUID }),
    })
  );
  const forbiddenBody = await forbiddenRes.json();
  assert.equal(forbiddenRes.status, 403);
  assert.equal(forbiddenBody.error.code, 'FORBIDDEN');
  assert.equal(testState.cookieStore.setCalls.length, 0);

  // 4) Autenticado con membresía activa -> 200 OK y actualiza cookie kora_tenant_id
  testState.supabaseClient = createMockSupabase({
    user: REGULAR_USER,
    membershipByTenant: {
      [VALID_UUID_1]: {
        id: '66666666-6666-4666-8666-666666666666',
        tenant_id: VALID_UUID_1,
        user_id: REGULAR_USER.id,
        role: 'cajero',
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
        tenants: {
          id: VALID_UUID_1,
          name: 'Tienda Autorizada',
          rif: 'J-99999999-9',
          default_iva: 16,
          is_active: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      },
    },
    subscriptionByTenant: {
      [VALID_UUID_1]: {
        id: '77777777-7777-4777-8777-777777777777',
        tenant_id: VALID_UUID_1,
        status: 'active',
        is_current: true,
        expires_at: '2099-01-01T00:00:00Z',
        plan_code_snapshot: 'basic',
        plan_name_snapshot: 'Básico',
        max_users_snapshot: 3,
      },
    },
  });
  testState.cookieStore = createMemoryCookieStore();
  const okRes = await tenantContextRoute.PUT(
    new Request(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: VALID_UUID_1 }),
    })
  );
  const okBody = await okRes.json();
  assert.equal(okRes.status, 200);
  assert.equal(okBody.data.id, VALID_UUID_1);
  assert.equal(okBody.data.subscriptionActive, true);
  assert.equal(testState.cookieStore.setCalls.length, 1);
  assert.equal(testState.cookieStore.setCalls[0].value, VALID_UUID_1);
});
