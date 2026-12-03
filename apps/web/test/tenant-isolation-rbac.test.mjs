import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createMemoryCookieStore,
  createMockSupabase,
  installWebTestHooks,
  testState,
} from './_harness.mjs';

installWebTestHooks();

const inventoryActions = await import('../src/app/actions/inventory.ts');
const customerActions = await import('../src/app/actions/customers.ts');
const supplierActions = await import('../src/app/actions/suppliers.ts');
const rateActions = await import('../src/app/actions/rates.ts');
const salesActions = await import('../src/app/actions/sales.ts');
const cashActions = await import('../src/app/actions/cash-register.ts');
const memberActions = await import('../src/app/actions/members.ts');

const authMeRoute = await import('../src/app/api/auth/me/route.ts');
const tenantsRoute = await import('../src/app/api/tenants/route.ts');
const platformPlansRoute = await import('../src/app/api/platform/plans/route.ts');
const platformBillingRoute = await import('../src/app/api/platform/billing-options/route.ts');
const platformTenantsRoute = await import('../src/app/api/platform/tenants/route.ts');
const platformSubscriptionsRoute = await import('../src/app/api/platform/subscriptions/route.ts');
const platformAuditRoute = await import('../src/app/api/platform/audit-logs/route.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_A = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'user-a@kora.test', user_metadata: {} };
const USER_OTHER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PLATFORM_ADMIN = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'platform@kora.test', user_metadata: {} };
const NOTE_ID = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';
const MEMBERSHIP_ADMIN_ID = '55555555-5555-4555-8555-555555555555';
const MEMBERSHIP_OWNER_ID = '66666666-6666-4666-8666-666666666666';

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

function activeSub(tenantId) {
  return {
    id: '88888888-8888-4888-8888-888888888888',
    tenant_id: tenantId,
    status: 'active',
    is_current: true,
    expires_at: '2099-01-01T00:00:00Z',
    plan_code_snapshot: 'pro',
    plan_name_snapshot: 'Pro',
    max_users_snapshot: 10,
  };
}

function form(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, String(v));
  return fd;
}

test('Fase C (unit): Server Actions ignoran tenant_id manipulado en FormData y usan solo el contexto validado de cookie', async () => {
  const mock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
  });
  testState.supabaseClient = mock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // Intentar inyectar tenant_id = TENANT_B en FormData en acciones operativas
  const res = await inventoryActions.createProductAction(
    null,
    form({
      tenant_id: TENANT_B,
      name: 'Harina QA',
      unit: 'kg',
      cost_usd: '1.00',
      price_usd: '1.50',
      min_stock_alert: '5',
      quantity_decimals: '2',
    })
  );

  assert.equal(res.success, true);
  assert.equal(mock.rpcCalls.length, 1);
  assert.equal(mock.rpcCalls[0].fn, 'create_product');
  assert.equal(mock.rpcCalls[0].args.p_tenant_id, TENANT_A);
});

test('Fase C (unit): cookie kora_tenant_id manipulada hacia Tenant B bloquea todas las Server Actions operativas sin invocar RPC', async () => {
  const mock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
  });
  testState.supabaseClient = mock;
  // Cookie manipulada apuntando a TENANT_B (donde USER_A no es miembro)
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_B });

  const checks = [
    () =>
      inventoryActions.createProductAction(
        null,
        form({ name: 'X', unit: 'und', cost_usd: '1', price_usd: '2', min_stock_alert: '0', quantity_decimals: '0' })
      ),
    () => customerActions.createCustomerAction(null, form({ name: 'Cliente B' })),
    () => supplierActions.createSupplierAction(null, form({ name: 'Proveedor B' })),
    () => rateActions.createExchangeRateAction(null, form({ currency_code: 'bcv_usd', rate_value: '50' })),
    () =>
      salesActions.createDeliveryNoteAction(
        null,
        form({
          item_product_id: NOTE_ID,
          item_qty: '1',
          payment_method: 'cash_usd',
          payment_currency: 'USD',
          payment_amount: '10',
        })
      ),
    () =>
      salesActions.voidDeliveryNoteAction(
        null,
        form({ delivery_note_id: NOTE_ID, void_reason: 'Motivo de prueba' })
      ),
    () =>
      cashActions.openCashRegisterAction(
        null,
        form({ opening_cash_bs: '0', opening_cash_usd: '0', opening_rate_bcv_usd: '50' })
      ),
    () =>
      cashActions.closeCashRegisterAction(
        null,
        form({
          session_id: SESSION_ID,
          cash_usd: '0',
          cash_bs: '0',
          pago_movil_bs: '0',
          transfer_bs: '0',
          usdt: '0',
          closing_rate_bcv_usd: '50',
        })
      ),
    () => memberActions.addTenantMemberAction(null, form({ user_id: USER_OTHER_ID, role: 'cajero' })),
  ];

  for (const run of checks) {
    const result = await run();
    assert.ok(result.error, 'Debe devolver error de autorización');
    assert.equal(result.success, undefined);
  }
  assert.equal(mock.rpcCalls.length, 0, 'Ningún RPC debe ejecutarse si la cookie apunta a un tenant ajeno');
});

test('Fase C (unit): matriz RBAC bloquea operaciones fuera del rol (cajero, almacen, admin, platform_admin sin membresía)', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 1) cajero NO puede crear productos, proveedores, anular ventas ni gestionar equipo
  const cajeroMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'cajero') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
  });
  testState.supabaseClient = cajeroMock;

  assert.ok(
    (
      await inventoryActions.createProductAction(
        null,
        form({ name: 'X', unit: 'und', cost_usd: '1', price_usd: '2', min_stock_alert: '0', quantity_decimals: '0' })
      )
    ).error
  );
  assert.ok((await supplierActions.createSupplierAction(null, form({ name: 'Prov' }))).error);
  assert.ok(
    (await salesActions.voidDeliveryNoteAction(null, form({ delivery_note_id: NOTE_ID, void_reason: 'Error' }))).error
  );
  assert.ok((await memberActions.addTenantMemberAction(null, form({ user_id: USER_OTHER_ID, role: 'cajero' }))).error);
  assert.equal(cajeroMock.rpcCalls.length, 0);

  // 2) almacen NO puede crear clientes, registrar tasas, vender ni abrir/cerrar caja
  const almacenMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'almacen') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
  });
  testState.supabaseClient = almacenMock;

  assert.ok((await customerActions.createCustomerAction(null, form({ name: 'Cli' }))).error);
  assert.ok((await rateActions.createExchangeRateAction(null, form({ currency_code: 'bcv_usd', rate_value: '50' }))).error);
  assert.ok(
    (
      await salesActions.createDeliveryNoteAction(
        null,
        form({ item_product_id: NOTE_ID, item_qty: '1', payment_method: 'cash_usd', payment_currency: 'USD', payment_amount: '5' })
      )
    ).error
  );
  assert.ok(
    (await cashActions.openCashRegisterAction(null, form({ opening_cash_bs: '0', opening_cash_usd: '0', opening_rate_bcv_usd: '50' }))).error
  );
  assert.equal(almacenMock.rpcCalls.length, 0);

  // 3) admin NO puede asignar rol admin/owner, modificar a owner/otro admin, ni transferir propiedad
  const adminMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'admin') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    rpcResponses: {
      get_tenant_members: {
        data: [
          { membership_id: MEMBERSHIP_OWNER_ID, user_id: USER_OTHER_ID, role: 'owner', is_active: true },
          { membership_id: MEMBERSHIP_ADMIN_ID, user_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', role: 'admin', is_active: true },
        ],
        error: null,
      },
    },
  });
  testState.supabaseClient = adminMock;

  assert.ok((await memberActions.addTenantMemberAction(null, form({ user_id: USER_OTHER_ID, role: 'admin' }))).error);
  assert.ok((await memberActions.addTenantMemberAction(null, form({ user_id: USER_OTHER_ID, role: 'owner' }))).error);
  assert.ok((await memberActions.updateTenantMemberRoleAction(null, form({ membership_id: MEMBERSHIP_OWNER_ID, role: 'cajero' }))).error);
  assert.ok((await memberActions.updateTenantMemberRoleAction(null, form({ membership_id: MEMBERSHIP_ADMIN_ID, role: 'cajero' }))).error);
  assert.ok((await memberActions.setTenantMemberActiveAction(null, form({ membership_id: MEMBERSHIP_OWNER_ID, is_active: 'false' }))).error);
  assert.ok((await memberActions.setTenantMemberActiveAction(null, form({ membership_id: MEMBERSHIP_ADMIN_ID, is_active: 'false' }))).error);
  assert.ok((await memberActions.transferTenantOwnershipAction(null, form({ user_id: USER_OTHER_ID }))).error);
  assert.ok(
    adminMock.rpcCalls.every((c) => c.fn === 'get_tenant_members'),
    'admin no debe invocar RPC de escritura sobre owner u otros admins'
  );

  // 4) platform_admin sin membresía en TENANT_A NO obtiene acceso operativo POS sobre TENANT_A
  const platformOnlyMock = createMockSupabase({
    user: PLATFORM_ADMIN,
    isPlatformAdmin: true,
    membershipByTenant: {},
  });
  testState.supabaseClient = platformOnlyMock;

  assert.ok(
    (
      await inventoryActions.createProductAction(
        null,
        form({ name: 'X', unit: 'und', cost_usd: '1', price_usd: '2', min_stock_alert: '0', quantity_decimals: '0' })
      )
    ).error
  );
  assert.ok((await customerActions.createCustomerAction(null, form({ name: 'Cli' }))).error);
  assert.equal(platformOnlyMock.rpcCalls.length, 0);
});

test('Fase C (unit): GET /api/platform/* rechazan con 401 a anónimos y con 403 a usuarios autenticados no platform_admin', async () => {
  const routes = [
    ['GET /api/platform/plans', () => platformPlansRoute.GET(new Request('http://localhost:3000/api/platform/plans'))],
    ['GET /api/platform/billing-options', () => platformBillingRoute.GET(new Request('http://localhost:3000/api/platform/billing-options'))],
    ['GET /api/platform/tenants', () => platformTenantsRoute.GET(new Request('http://localhost:3000/api/platform/tenants'))],
    ['GET /api/platform/subscriptions', () => platformSubscriptionsRoute.GET(new Request(`http://localhost:3000/api/platform/subscriptions?tenantId=${TENANT_A}`))],
    ['GET /api/platform/audit-logs', () => platformAuditRoute.GET(new Request('http://localhost:3000/api/platform/audit-logs'))],
  ];

  for (const [name, invoke] of routes) {
    testState.supabaseClient = createMockSupabase({ user: null });
    const anonRes = await invoke();
    assert.equal(anonRes.status, 401, `${name} debe devolver 401 sin sesión`);

    testState.supabaseClient = createMockSupabase({ user: USER_A, isPlatformAdmin: false });
    const nonAdminRes = await invoke();
    assert.equal(nonAdminRes.status, 403, `${name} debe devolver 403 para usuario no platform_admin`);
  }
});

test('Fase C (unit): separación de identidad en GET /api/auth/me y GET /api/tenants para platform_admin sin membresías', async () => {
  testState.supabaseClient = createMockSupabase({
    user: PLATFORM_ADMIN,
    isPlatformAdmin: true,
    memberships: [],
  });

  const meRes = await authMeRoute.GET();
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.data.isPlatformAdmin, true);

  const tenantsRes = await tenantsRoute.GET();
  assert.equal(tenantsRes.status, 200);
  const tenantsJson = await tenantsRes.json();
  assert.deepEqual(tenantsJson.data, []);
});

test('ISO-01 (unit): voidDeliveryNoteAction pasa p_tenant_id del contexto seleccionado (ignorando FormData) y rechaza notas de otro tenant', async () => {
  // Usuario es owner tanto en TENANT_A como en TENANT_B, pero opera con cookie en TENANT_A
  const multiTenantNotes = new Map([
    [NOTE_ID, TENANT_B], // nota pertenece a TENANT_B
    ['99999999-9999-4999-8999-999999999999', TENANT_A], // nota pertenece a TENANT_A
  ]);

  const makeMultiTenantMock = ({ subStatus = 'active', tenantAActive = true } = {}) => {
    const base = createMockSupabase({
      user: USER_A,
      membershipByTenant: {
        [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner', { tenantActive: tenantAActive }),
        [TENANT_B]: makeMembership(TENANT_B, USER_A.id, 'owner', { tenantActive: true }),
      },
      subscriptionByTenant: {
        [TENANT_A]: { ...activeSub(TENANT_A), status: subStatus },
        [TENANT_B]: activeSub(TENANT_B),
      },
    });
    const origRpc = base.rpc.bind(base);
    base.rpc = async (fn, args) => {
      if (fn === 'void_delivery_note') {
        base.rpcCalls.push({ fn, args });
        const ownerTenant = multiTenantNotes.get(args.p_delivery_note_id);
        if (!args.p_tenant_id || ownerTenant !== args.p_tenant_id) {
          return { data: null, error: { code: 'P0001', message: 'Nota de entrega no encontrada en este negocio' } };
        }
        return { data: null, error: null };
      }
      return origRpc(fn, args);
    };
    return base;
  };

  // 1) Intento de anular nota de TENANT_B mientras el contexto activo es TENANT_A (incluso inyectando tenant_id = TENANT_B en FormData)
  const crossMock = makeMultiTenantMock();
  testState.supabaseClient = crossMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  const crossRes = await salesActions.voidDeliveryNoteAction(
    null,
    form({
      tenant_id: TENANT_B,
      delivery_note_id: NOTE_ID,
      void_reason: 'Intento cruzado ISO-01',
    })
  );
  assert.ok(crossRes.error, 'Debe fallar al intentar anular una nota perteneciente a otro tenant');
  assert.equal(crossRes.success, undefined);
  assert.equal(crossMock.rpcCalls.length, 1);
  assert.deepEqual(crossMock.rpcCalls[0], {
    fn: 'void_delivery_note',
    args: {
      p_tenant_id: TENANT_A,
      p_delivery_note_id: NOTE_ID,
      p_void_reason: 'Intento cruzado ISO-01',
    },
  });

  // 2) Anulación legítima en TENANT_A con suscripción vencida (correctiva permitida mientras tenant esté activo)
  const validNoteA = '99999999-9999-4999-8999-999999999999';
  const expiredSubMock = makeMultiTenantMock({ subStatus: 'expired', tenantAActive: true });
  testState.supabaseClient = expiredSubMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  const okRes = await salesActions.voidDeliveryNoteAction(
    null,
    form({ delivery_note_id: validNoteA, void_reason: 'Error de digitación' })
  );
  assert.deepEqual(okRes, { success: true });
  assert.deepEqual(expiredSubMock.rpcCalls[0], {
    fn: 'void_delivery_note',
    args: {
      p_tenant_id: TENANT_A,
      p_delivery_note_id: validNoteA,
      p_void_reason: 'Error de digitación',
    },
  });

  // 3) Tenant inactivo sigue bloqueado antes de invocar el RPC
  const inactiveMock = makeMultiTenantMock({ subStatus: 'expired', tenantAActive: false });
  testState.supabaseClient = inactiveMock;
  const inactiveRes = await salesActions.voidDeliveryNoteAction(
    null,
    form({ delivery_note_id: validNoteA, void_reason: 'Intento en inactivo' })
  );
  assert.ok(inactiveRes.error);
  assert.equal(inactiveMock.rpcCalls.length, 0);
});

test('ISO-01 (estática): migración 00010 elimina sobrecarga 2-args, exige p_tenant_id y preserva bloqueos y privilegios', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const sqlPath = path.join(repoRoot, 'supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.match(sql, /DROP FUNCTION IF EXISTS public\.void_delivery_note\(uuid,\s*text\);/);
  assert.match(
    sql,
    /CREATE OR REPLACE FUNCTION public\.void_delivery_note\(\s*p_tenant_id uuid,\s*p_delivery_note_id uuid,\s*p_void_reason text\s*\)/
  );
  assert.match(sql, /SET search_path TO 'pg_catalog', 'public'/);
  assert.match(sql, /WHERE id = p_delivery_note_id\s+AND tenant_id = p_tenant_id\s+FOR UPDATE;/);
  assert.match(sql, /ORDER BY product_id/);
  assert.match(sql, /FOR SHARE;/);
  const fnBodyStart = sql.indexOf('AS $function$');
  assert.ok(fnBodyStart > 0, 'Debe existir el cuerpo de la función $function$');
  const fnBody = sql.slice(fnBodyStart);
  assert.doesNotMatch(fnBody, /assert_tenant_feature_access/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.void_delivery_note\(uuid,\s*uuid,\s*text\)\s+FROM PUBLIC,\s*anon,\s*authenticated,\s*service_role;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.void_delivery_note\(uuid,\s*uuid,\s*text\)\s+TO authenticated;/
  );

  // Confirmar orden de validación: has_tenant_role(p_tenant_id) ocurre ANTES de SELECT ... FROM public.delivery_notes ... FOR UPDATE
  const roleCheckIdx = fnBody.indexOf('public.has_tenant_role(');
  const lockNoteIdx = fnBody.indexOf('FROM public.delivery_notes');
  assert.ok(roleCheckIdx > 0 && lockNoteIdx > roleCheckIdx, 'has_tenant_role debe ejecutarse antes de bloquear delivery_notes');

  // Confirmar que ningún archivo TypeScript en apps/ o packages/ invoca voidDeliveryNote con la firma antigua de 3 args (client, noteId, reason)
  const webSales = fs.readFileSync(path.join(repoRoot, 'apps/web/src/app/actions/sales.ts'), 'utf8');
  assert.match(webSales, /voidDeliveryNote\(\s*resolved\.supabase,\s*resolved\.tenantId,\s*deliveryNoteId,\s*voidReason\s*\)/);
});
