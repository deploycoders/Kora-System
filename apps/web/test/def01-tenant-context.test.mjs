import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryCookieStore,
  createMockSupabase,
  installWebTestHooks,
  testState,
} from './_harness.mjs';

installWebTestHooks();

const {
  resolveTenantContext,
  resolveTenantNavigationContext,
  isSubscriptionBlocked,
} = await import('../src/lib/tenant/context.ts');
const {
  parseTenantSelectionError,
  shouldAutoSelectTenant,
  tenantSelectionErrorPath,
} = await import('../src/lib/tenant/selection.ts');
const { requireTenantRole } = await import('../src/lib/permissions/authorize.ts');
const selectTenantRoute = await import('../src/app/api/select-tenant/route.ts');
const tenantContextRoute = await import('../src/app/api/tenant-context/route.ts');

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@kora.test', user_metadata: {} };
const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_TENANT_ID = '33333333-3333-4333-8333-333333333333';

function makeMembership({ tenantActive = true, membershipActive = true, role = 'owner' } = {}) {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    tenant_id: TENANT_ID,
    user_id: USER.id,
    role,
    is_active: membershipActive,
    created_at: '2026-01-01T00:00:00Z',
    tenants: {
      id: TENANT_ID,
      name: 'Bodega QA',
      rif: 'J-12345678-9',
      default_iva: 16,
      is_active: tenantActive,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  };
}

function makeSubscription({ status = 'active', expiresAt = '2099-01-01T00:00:00Z' } = {}) {
  return {
    id: '55555555-5555-4555-8555-555555555555',
    tenant_id: TENANT_ID,
    status,
    is_current: true,
    expires_at: expiresAt,
    plan_code_snapshot: 'pro',
    plan_name_snapshot: 'Plan Pro',
    max_users_snapshot: 5,
  };
}

test('DEF-01: isSubscriptionBlocked identifica estados inactivos y vencimientos por fecha', () => {
  assert.equal(isSubscriptionBlocked(null), false);
  assert.equal(isSubscriptionBlocked(makeSubscription({ status: 'active', expiresAt: '2099-01-01T00:00:00Z' })), false);
  assert.equal(isSubscriptionBlocked(makeSubscription({ status: 'suspended' })), true);
  assert.equal(isSubscriptionBlocked(makeSubscription({ status: 'cancelled' })), true);
  assert.equal(isSubscriptionBlocked(makeSubscription({ status: 'expired' })), true);
  assert.equal(isSubscriptionBlocked(makeSubscription({ status: 'active', expiresAt: '2020-01-01T00:00:00Z' })), true);
});

test('DEF-01: resolveTenantNavigationContext permite resolver tenant activo con suscripción vencida o suspendida', async () => {
  for (const sub of [
    makeSubscription({ status: 'active', expiresAt: '2020-01-01T00:00:00Z' }),
    makeSubscription({ status: 'suspended' }),
  ]) {
    const client = createMockSupabase({
      user: USER,
      membershipByTenant: { [TENANT_ID]: makeMembership({ role: 'cajero' }) },
      subscriptionByTenant: { [TENANT_ID]: sub },
    });

    const navContext = await resolveTenantNavigationContext(client, USER, TENANT_ID);
    assert.equal(navContext.tenant.id, TENANT_ID);
    assert.equal(navContext.role, 'cajero');
    assert.equal(navContext.subscriptionActive, false);

    // El contexto comercial estricto sigue rechazando con SUBSCRIPTION_INACTIVE
    await assert.rejects(
      () => resolveTenantContext(client, USER, TENANT_ID),
      (err) => err.code === 'SUBSCRIPTION_INACTIVE' && err.status === 403
    );
  }
});

test('DEF-01: resolveTenantNavigationContext nunca debilita validación de tenant inactivo, membresía inactiva o no-miembro', async () => {
  const inactiveTenantClient = createMockSupabase({
    user: USER,
    membershipByTenant: { [TENANT_ID]: makeMembership({ tenantActive: false }) },
    subscriptionByTenant: { [TENANT_ID]: makeSubscription({ status: 'active' }) },
  });
  await assert.rejects(
    () => resolveTenantNavigationContext(inactiveTenantClient, USER, TENANT_ID),
    (err) => err.code === 'TENANT_INACTIVE' && err.status === 403
  );

  const inactiveMembershipClient = createMockSupabase({
    user: USER,
    membershipByTenant: { [TENANT_ID]: makeMembership({ membershipActive: false }) },
    subscriptionByTenant: { [TENANT_ID]: makeSubscription({ status: 'active' }) },
  });
  await assert.rejects(
    () => resolveTenantNavigationContext(inactiveMembershipClient, USER, TENANT_ID),
    (err) => err.code === 'MEMBERSHIP_INACTIVE' && err.status === 403
  );

  const nonMemberClient = createMockSupabase({
    user: USER,
    membershipByTenant: {},
  });
  await assert.rejects(
    () => resolveTenantNavigationContext(nonMemberClient, USER, OTHER_TENANT_ID),
    (err) => err.code === 'FORBIDDEN' && err.status === 403
  );
});

test('DEF-01: requireTenantRole bloquea operaciones comerciales con suscripción vencida y preserva cierre de caja y roles', async () => {
  const expiredSub = makeSubscription({ status: 'expired' });
  const cajeroClient = createMockSupabase({
    user: USER,
    membershipByTenant: { [TENANT_ID]: makeMembership({ role: 'cajero' }) },
    subscriptionByTenant: { [TENANT_ID]: expiredSub },
  });

  // Operación comercial normal (p. ej. crear venta / abrir caja) -> bloqueada
  await assert.rejects(
    () => requireTenantRole(cajeroClient, ['owner', 'admin', 'cajero'], TENANT_ID),
    (err) => err.code === 'SUBSCRIPTION_INACTIVE' && err.status === 403
  );

  // Operación correctiva permitida (p. ej. close_cash_register) -> permitida si rol y tenant activo coinciden
  const cashCloseCtx = await requireTenantRole(cajeroClient, ['owner', 'admin', 'cajero'], TENANT_ID, {
    allowInactiveSubscription: true,
  });
  assert.equal(cashCloseCtx.tenant.id, TENANT_ID);
  assert.equal(cashCloseCtx.subscriptionActive, false);

  // Rol no autorizado en operación correctiva (cajero intentando anular nota) -> FORBIDDEN
  await assert.rejects(
    () =>
      requireTenantRole(cajeroClient, ['owner', 'admin'], TENANT_ID, {
        allowInactiveSubscription: true,
      }),
    (err) => err.code === 'FORBIDDEN' && err.status === 403
  );

  // Tenant inactivo -> bloqueado incluso con allowInactiveSubscription: true
  const inactiveTenantClient = createMockSupabase({
    user: USER,
    membershipByTenant: { [TENANT_ID]: makeMembership({ role: 'owner', tenantActive: false }) },
    subscriptionByTenant: { [TENANT_ID]: expiredSub },
  });
  await assert.rejects(
    () =>
      requireTenantRole(inactiveTenantClient, ['owner', 'admin', 'cajero'], TENANT_ID, {
        allowInactiveSubscription: true,
      }),
    (err) => err.code === 'TENANT_INACTIVE' && err.status === 403
  );
});

test('DEF-01: shouldAutoSelectTenant rompe cualquier ciclo de redirección tras error de selección o contexto', () => {
  assert.equal(
    shouldAutoSelectTenant({
      isGlobalAdmin: false,
      membershipError: false,
      membershipCount: 1,
      selectionError: null,
    }),
    true
  );

  assert.equal(
    shouldAutoSelectTenant({
      isGlobalAdmin: false,
      membershipError: false,
      membershipCount: 1,
      selectionError: parseTenantSelectionError('selection'),
    }),
    false
  );

  assert.equal(
    shouldAutoSelectTenant({
      isGlobalAdmin: false,
      membershipError: false,
      membershipCount: 1,
      selectionError: parseTenantSelectionError('context'),
    }),
    false
  );

  assert.equal(tenantSelectionErrorPath('selection'), '/select-tenant?error=selection');
  assert.equal(tenantSelectionErrorPath('context'), '/select-tenant?error=context');
});

test('DEF-01: POST /api/select-tenant selecciona tenant con suscripción vencida sin loop y rechaza no-miembros con ?error=selection', async () => {
  // 1) Único tenant con suscripción vencida -> redirige a / y fija cookie
  testState.supabaseClient = createMockSupabase({
    user: USER,
    membershipByTenant: { [TENANT_ID]: makeMembership({ role: 'owner' }) },
    subscriptionByTenant: { [TENANT_ID]: makeSubscription({ status: 'expired' }) },
  });
  const okForm = new FormData();
  okForm.set('tenantId', TENANT_ID);
  const okRes = await selectTenantRoute.POST(
    new Request('http://localhost:3000/api/select-tenant', { method: 'POST', body: okForm })
  );
  assert.equal(okRes.status, 307);
  assert.equal(okRes.headers.get('Location'), 'http://localhost:3000/');
  assert.equal(okRes._cookieOps.length, 1);
  assert.equal(okRes._cookieOps[0].name, 'kora_tenant_id');
  assert.equal(okRes._cookieOps[0].value, TENANT_ID);

  // 2) Tenant ajeno -> redirige a /select-tenant?error=selection (rompe auto-select) y NO fija cookie
  const badForm = new FormData();
  badForm.set('tenantId', OTHER_TENANT_ID);
  const badRes = await selectTenantRoute.POST(
    new Request('http://localhost:3000/api/select-tenant', { method: 'POST', body: badForm })
  );
  assert.equal(badRes.status, 307);
  assert.equal(badRes.headers.get('Location'), 'http://localhost:3000/select-tenant?error=selection');
  assert.equal(badRes._cookieOps.length, 0);

  // 3) Sin sesión -> redirige a /login SIN leer formData
  testState.supabaseClient = createMockSupabase({ user: null });
  let formDataCalled = false;
  const anonReq = {
    url: 'http://localhost:3000/api/select-tenant',
    async formData() {
      formDataCalled = true;
      return new FormData();
    },
  };
  const anonRes = await selectTenantRoute.POST(anonReq);
  assert.equal(anonRes.status, 307);
  assert.equal(anonRes.headers.get('Location'), 'http://localhost:3000/login');
  assert.equal(formDataCalled, false);
});

test('DEF-01: GET y PUT /api/tenant-context resuelven tenant con suscripción vencida reportando subscriptionActive: false', async () => {
  const cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_ID });
  testState.cookieStore = cookieStore;
  testState.supabaseClient = createMockSupabase({
    user: USER,
    membershipByTenant: { [TENANT_ID]: makeMembership({ role: 'owner' }) },
    subscriptionByTenant: { [TENANT_ID]: makeSubscription({ status: 'suspended' }) },
  });

  const getRes = await tenantContextRoute.GET();
  assert.equal(getRes.status, 200);
  const getJson = await getRes.json();
  assert.equal(getJson.data.id, TENANT_ID);
  assert.equal(getJson.data.subscriptionActive, false);
  assert.equal(getJson.data.subscription.status, 'suspended');

  const putRes = await tenantContextRoute.PUT(
    new Request('http://localhost:3000/api/tenant-context', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: TENANT_ID }),
    })
  );
  assert.equal(putRes.status, 200);
  const putJson = await putRes.json();
  assert.equal(putJson.data.id, TENANT_ID);
  assert.equal(putJson.data.subscriptionActive, false);
});
