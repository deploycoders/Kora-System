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
  buildBusinessActorOriginOrFilter,
  classifyAuditEventOrigin,
  isBusinessOriginatedAuditLog,
} = await import('../src/lib/audit/origin-filter.ts');
const { loadBitacoraPageData } = await import(
  '../src/app/(dashboard)/bitacora/_lib/load-bitacora.ts'
);
const auditLogsRoute = await import('../src/app/api/audit-logs/route.ts');
const platformAuditLogsRoute = await import('../src/app/api/platform/audit-logs/route.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const OWNER_A = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@negocioa.test', user_metadata: {} };
const CAJERO_A = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'cajero@negocioa.test', user_metadata: {} };
const PLATFORM_ADMIN = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'admin@kora.platform', user_metadata: {} };
const INVITEE = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', email: 'invitado@negocioa.test', user_metadata: {} };

const MEMBERS_A = [
  {
    membership_id: '10000000-0000-4000-8000-000000000001',
    user_id: OWNER_A.id,
    full_name: 'Manuel Propietario',
    email: OWNER_A.email,
    role: 'owner',
    is_active: true,
    joined_at: '2026-01-01T10:00:00Z',
  },
  {
    membership_id: '10000000-0000-4000-8000-000000000002',
    user_id: CAJERO_A.id,
    full_name: 'María Cajera',
    email: CAJERO_A.email,
    role: 'cajero',
    is_active: false, // incluso miembros inactivos pertenecen al padrón histórico del negocio
    joined_at: '2026-01-02T10:00:00Z',
  },
];

function makeMembership(tenantId, userId, role) {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    tenant_id: tenantId,
    user_id: userId,
    role,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    tenants: {
      id: tenantId,
      name: tenantId === TENANT_A ? 'Negocio A' : 'Negocio B',
      rif: 'J-12345678-9',
      default_iva: 16,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  };
}

function makeSub(tenantId, status = 'active') {
  return {
    id: '88888888-8888-4888-8888-888888888888',
    tenant_id: tenantId,
    status,
    is_current: true,
    expires_at: '2099-01-01T00:00:00Z',
    plan_code_snapshot: 'pro',
    plan_name_snapshot: 'Pro',
    max_users_snapshot: 5,
  };
}

test('SEP-01: eventos de platform_admin sobre un negocio quedan excluidos de Bitácora y /api/audit-logs', async () => {
  const roster = new Set([OWNER_A.id, CAJERO_A.id]);

  // Clasificador puro por origen y contexto
  assert.equal(
    classifyAuditEventOrigin(
      {
        actor_id: PLATFORM_ADMIN.id,
        action: 'subscription.replaced',
        entity_type: 'tenant_subscription',
        metadata: { mode: 'immediate', new_plan_code: 'pro' },
      },
      { tenantMemberIds: roster }
    ),
    'platform_admin'
  );

  assert.equal(
    classifyAuditEventOrigin(
      {
        actor_id: OWNER_A.id, // incluso si un usuario dual-hat tiene membresía, metadatos de onboarding global se excluyen
        action: 'tenant.created',
        entity_type: 'tenant',
        metadata: { name: 'Negocio A', created_by_platform_admin: true },
      },
      { tenantMemberIds: roster }
    ),
    'platform_admin'
  );

  assert.equal(
    classifyAuditEventOrigin(
      {
        actor_id: OWNER_A.id,
        action: 'owner.activation_code_issued',
        entity_type: 'tenant_invitation',
        metadata: { email: OWNER_A.email, role: 'owner' },
      },
      { tenantMemberIds: roster }
    ),
    'platform_admin'
  );

  const orFilter = buildBusinessActorOriginOrFilter([OWNER_A.id, CAJERO_A.id]);
  assert.ok(orFilter);
  assert.match(orFilter, new RegExp(OWNER_A.id));
  assert.match(orFilter, /actor_id\.is\.null/);
  assert.match(orFilter, /action\.eq\.member\.invitation_rejected/);

  const logsA = [
    {
      id: 'log-platform-sub',
      tenant_id: TENANT_A,
      actor_id: PLATFORM_ADMIN.id,
      action: 'subscription.replaced',
      entity_type: 'tenant_subscription',
      entity_id: '50000000-0000-4000-8000-000000000001',
      metadata: { mode: 'scheduled', new_plan_code: 'enterprise' },
      created_at: '2026-06-10T16:00:00Z',
    },
    {
      id: 'log-platform-create',
      tenant_id: TENANT_A,
      actor_id: PLATFORM_ADMIN.id,
      action: 'tenant.created',
      entity_type: 'tenant',
      entity_id: TENANT_A,
      metadata: { name: 'Negocio A', created_by_platform_admin: true },
      created_at: '2026-06-10T15:00:00Z',
    },
    {
      id: 'log-biz-product',
      tenant_id: TENANT_A,
      actor_id: OWNER_A.id,
      action: 'product.updated',
      entity_type: 'product',
      entity_id: '60000000-0000-4000-8000-000000000001',
      metadata: {
        before: { name: 'Arroz Mary', price_usd: 2.5 },
        after: { name: 'Arroz Mary', price_usd: 2.8 },
      },
      created_at: '2026-06-10T14:00:00Z',
    },
  ];

  const mock = createMockSupabase({
    user: OWNER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    auditLogsByTenant: { [TENANT_A]: logsA },
    rpcResponses: {
      get_tenant_members: { data: MEMBERS_A, error: null },
    },
  });
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 1) loadBitacoraPageData excluye eventos de platform_admin
  const bitacora = await loadBitacoraPageData(mock, TENANT_A, {});
  assert.deepEqual(
    bitacora.events.map((e) => e.id),
    ['log-biz-product']
  );
  assert.equal(bitacora.metrics.totalMatchingCount, 1);

  // 2) GET /api/audit-logs excluye eventos de platform_admin
  const apiRes = await auditLogsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/audit-logs'),
  });
  assert.equal(apiRes.status, 200);
  const apiBody = await apiRes.json();
  assert.deepEqual(
    apiBody.data.map((r) => r.id),
    ['log-biz-product']
  );

  // 3) Si alguien intenta consultar explícitamente ?actorId=<platform_admin>, devuelve vacío
  const targetedRes = await auditLogsRoute.GET({
    nextUrl: new URL(`http://localhost:3000/api/audit-logs?actorId=${PLATFORM_ADMIN.id}`),
  });
  assert.equal(targetedRes.status, 200);
  const targetedBody = await targetedRes.json();
  assert.equal(targetedBody.data.length, 0);
  assert.equal(targetedBody.pagination.total, 0);
});

test('SEP-02 y SEP-03: modificación de producto de un miembro y acción comercial legítima del propietario se conservan', async () => {
  const logsA = [
    {
      id: 'log-owner-commercial-req',
      tenant_id: TENANT_A,
      actor_id: OWNER_A.id,
      action: 'subscription.upgrade_requested',
      entity_type: 'tenant_subscription',
      entity_id: '50000000-0000-4000-8000-000000000009',
      metadata: { billing_period: 'annual' },
      created_at: '2026-06-10T17:00:00Z',
      profiles: { id: OWNER_A.id, full_name: 'Manuel Propietario', email: OWNER_A.email },
    },
    {
      id: 'log-member-product',
      tenant_id: TENANT_A,
      actor_id: CAJERO_A.id,
      action: 'product.updated',
      entity_type: 'product',
      entity_id: '60000000-0000-4000-8000-000000000002',
      metadata: {
        before: { name: 'Café', price_usd: 4 },
        after: { name: 'Café', price_usd: 4.5 },
      },
      created_at: '2026-06-10T16:30:00Z',
      profiles: { id: CAJERO_A.id, full_name: 'María Cajera', email: CAJERO_A.email },
    },
    {
      id: 'log-invite-rejected',
      tenant_id: TENANT_A,
      actor_id: INVITEE.id,
      action: 'member.invitation_rejected',
      entity_type: 'tenant_invitation',
      entity_id: '70000000-0000-4000-8000-000000000001',
      metadata: { email: INVITEE.email, role: 'cajero' },
      created_at: '2026-06-10T16:00:00Z',
      profiles: { id: INVITEE.id, full_name: 'Invitado', email: INVITEE.email },
    },
  ];

  const mock = createMockSupabase({
    user: OWNER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    auditLogsByTenant: { [TENANT_A]: logsA },
    rpcResponses: {
      get_tenant_members: { data: MEMBERS_A, error: null },
    },
  });

  const bitacora = await loadBitacoraPageData(mock, TENANT_A, {});
  assert.deepEqual(
    bitacora.events.map((e) => e.id),
    ['log-owner-commercial-req', 'log-member-product', 'log-invite-rejected']
  );
  assert.match(bitacora.events[0].headline, /Manuel Propietario solicitó una mejora de plan/);
  assert.match(bitacora.events[1].headline, /María Cajera actualizó el producto Café/);
  assert.equal(
    isBusinessOriginatedAuditLog(logsA[0], { tenantMemberIds: new Set([OWNER_A.id, CAJERO_A.id]) }),
    true
  );
});

test('SEP-04: eventos de otros tenants nunca aparecen en la Bitácora ni en /api/audit-logs', async () => {
  const logsA = [
    {
      id: 'log-tenant-a',
      tenant_id: TENANT_A,
      actor_id: OWNER_A.id,
      action: 'sale.created',
      entity_type: 'delivery_note',
      entity_id: '80000000-0000-4000-8000-000000000001',
      metadata: { correlative_number: 10, total_usd: 15 },
      created_at: '2026-06-10T16:00:00Z',
    },
  ];
  const logsB = [
    {
      id: 'log-tenant-b',
      tenant_id: TENANT_B,
      actor_id: OWNER_A.id,
      action: 'sale.created',
      entity_type: 'delivery_note',
      entity_id: '80000000-0000-4000-8000-000000000002',
      metadata: { correlative_number: 99, total_usd: 500 },
      created_at: '2026-06-10T17:00:00Z',
    },
  ];

  const mock = createMockSupabase({
    user: OWNER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    auditLogsByTenant: { [TENANT_A]: logsA, [TENANT_B]: logsB },
    rpcResponses: {
      get_tenant_members: { data: MEMBERS_A, error: null },
    },
  });
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  const bitacora = await loadBitacoraPageData(mock, TENANT_A, {});
  assert.deepEqual(
    bitacora.events.map((e) => e.id),
    ['log-tenant-a']
  );

  const apiRes = await auditLogsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/audit-logs'),
  });
  const apiBody = await apiRes.json();
  assert.deepEqual(
    apiBody.data.map((r) => r.id),
    ['log-tenant-a']
  );
});

test('SEP-05 y SEP-06: usuarios del negocio no acceden a auditoría global y /platform conserva sus eventos administrativos', async () => {
  const platformEvents = [
    {
      id: 'plat-1',
      admin_user_id: PLATFORM_ADMIN.id,
      tenant_id: TENANT_A,
      action: 'subscription.replaced',
      entity_type: 'tenant_subscription',
      entity_id: '50000000-0000-4000-8000-000000000001',
      metadata: { mode: 'immediate', new_plan_code: 'pro' },
      created_at: '2026-06-10T16:00:00Z',
    },
    {
      id: 'plat-2',
      admin_user_id: PLATFORM_ADMIN.id,
      tenant_id: null,
      action: 'tenant.deactivated',
      entity_type: 'tenant',
      entity_id: TENANT_A,
      metadata: { previous_status: true, new_status: false },
      created_at: '2026-06-10T15:00:00Z',
    },
    {
      id: 'plat-3',
      admin_user_id: PLATFORM_ADMIN.id,
      tenant_id: null,
      action: 'plan.updated',
      entity_type: 'plan',
      entity_id: '90000000-0000-4000-8000-000000000001',
      metadata: { max_users: 10 },
      created_at: '2026-06-10T14:00:00Z',
    },
  ];

  // SEP-05: owner y admin del negocio reciben 403 en /api/platform/audit-logs
  for (const role of ['owner', 'admin', 'cajero', 'almacen']) {
    testState.supabaseClient = createMockSupabase({
      user: OWNER_A,
      isPlatformAdmin: false,
      membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER_A.id, role) },
      platformAuditLogs: platformEvents,
    });
    const denied = await platformAuditLogsRoute.GET(
      new Request('http://localhost:3000/api/platform/audit-logs')
    );
    assert.equal(denied.status, 403);
  }

  // SEP-06: platform_admin conserva íntegros los eventos administrativos globales en /api/platform/audit-logs
  testState.supabaseClient = createMockSupabase({
    user: PLATFORM_ADMIN,
    isPlatformAdmin: true,
    platformAuditLogs: platformEvents,
  });
  const okRes = await platformAuditLogsRoute.GET(
    new Request('http://localhost:3000/api/platform/audit-logs')
  );
  assert.equal(okRes.status, 200);
  const body = await okRes.json();
  assert.deepEqual(
    body.data.map((row) => row.action),
    ['subscription.replaced', 'tenant.deactivated', 'plan.updated']
  );
});
