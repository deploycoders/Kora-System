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

const tenantSettingsActions = await import('../src/app/actions/tenant-settings.ts');
const inventoryActions = await import('../src/app/actions/inventory.ts');
const memberActions = await import('../src/app/actions/members.ts');
const platformActions = await import('../src/app/actions/platform.ts');
const salesActions = await import('../src/app/actions/sales.ts');
const cashActions = await import('../src/app/actions/cash-register.ts');
const platformTenantsRoute = await import('../src/app/api/platform/tenants/route.ts');
const reportsRoute = await import('../src/app/api/reports/commercial/route.ts');
const auditLogsRoute = await import('../src/app/api/audit-logs/route.ts');
const { mapSupabaseError, toBackendError, BackendError } = await import(
  '../src/lib/errors/backend-error.ts'
);
const { requireTenantFeature } = await import('../src/lib/permissions/authorize.ts');
const { parseInventoryCategoryFilter } = await import('../src/lib/inventory/category-filter.ts');
const { buildCommercialReportFromRows, getCashRegisterSessionSummary } = await import('@kora/db');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_A = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@kora.test', user_metadata: {} };
const CAT_ID = '33333333-3333-4333-8333-333333333310';
const PROD_ID = '33333333-3333-4333-8333-333333333311';
const INV_ID = '33333333-3333-4333-8333-333333333312';
const NOTE_ID = '33333333-3333-4333-8333-333333333313';
const SESSION_ID = '33333333-3333-4333-8333-333333333314';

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

function makeSub(tenantId, status = 'active') {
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

function form(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, String(v));
  return fd;
}

/* ========================================================================== */
/* BLOQUE 2 — GAP-03: Configuración del negocio                               */
/* ========================================================================== */
test('GAP-03: updateTenantSettingsAction restringe a owner/admin, ignora tenant_id manipulado y valida datos', async () => {
  // 1) owner actualiza configuración usando tenant de cookie (ignora tenant_id en FormData)
  const ownerMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
  });
  testState.supabaseClient = ownerMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  const ok = await tenantSettingsActions.updateTenantSettingsAction(
    null,
    form({ tenant_id: TENANT_B, name: 'Bodega Central', rif: 'J-12345678-9', default_iva: '16' })
  );
  assert.deepEqual(ok, { success: true });
  assert.deepEqual(ownerMock.rpcCalls[0], {
    fn: 'update_tenant_settings',
    args: {
      p_tenant_id: TENANT_A,
      p_name: 'Bodega Central',
      p_rif: 'J-12345678-9',
      p_default_iva: 16,
    },
  });

  // 2) Validación de IVA inválido / nombre vacío
  const badIva = await tenantSettingsActions.updateTenantSettingsAction(
    null,
    form({ name: 'Bodega', rif: '', default_iva: '120' })
  );
  assert.ok(badIva.error);
  const emptyName = await tenantSettingsActions.updateTenantSettingsAction(
    null,
    form({ name: '   ', rif: '', default_iva: '16' })
  );
  assert.ok(emptyName.error);
  assert.equal(ownerMock.rpcCalls.length, 1);

  // 3) cajero y almacen bloqueados
  for (const forbiddenRole of ['cajero', 'almacen']) {
    const roleMock = createMockSupabase({
      user: USER_A,
      membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, forbiddenRole) },
      subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    });
    testState.supabaseClient = roleMock;
    const res = await tenantSettingsActions.updateTenantSettingsAction(
      null,
      form({ name: 'Bodega', rif: '', default_iva: '16' })
    );
    assert.ok(res.error);
    assert.equal(roleMock.rpcCalls.length, 0);
  }
});

/* ========================================================================== */
/* BLOQUE 3 — GAP-01: Categorías de productos                                 */
/* ========================================================================== */
test('GAP-01: categorías CRUD y asignación en productos respetan roles, tenant y bloqueo al eliminar categoría con productos', async () => {
  const almacenMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'almacen') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      delete_product_category: {
        data: null,
        error: {
          code: 'P0001',
          message: 'No se puede eliminar la categoría porque tiene productos asociados',
        },
      },
    },
  });
  testState.supabaseClient = almacenMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // Crear categoría
  const created = await inventoryActions.createProductCategoryAction(
    null,
    form({ tenant_id: TENANT_B, name: 'Bebidas', description: 'Refrescos y jugos' })
  );
  assert.deepEqual(created, { success: true });
  assert.deepEqual(almacenMock.rpcCalls[0], {
    fn: 'create_product_category',
    args: { p_tenant_id: TENANT_A, p_name: 'Bebidas', p_description: 'Refrescos y jugos' },
  });

  // Crear producto con category_id
  const prodRes = await inventoryActions.createProductAction(
    null,
    form({
      name: 'Refresco 2L',
      unit: 'und',
      cost_usd: '1.2',
      price_usd: '2.0',
      min_stock_alert: '5',
      quantity_decimals: '0',
      category_id: CAT_ID,
    })
  );
  assert.deepEqual(prodRes, { success: true });
  assert.equal(almacenMock.rpcCalls[1].fn, 'create_product');
  assert.equal(almacenMock.rpcCalls[1].args.p_category_id, CAT_ID);

  // Eliminar categoría con productos asociados devuelve error controlado
  const delRes = await inventoryActions.deleteProductCategoryAction(
    null,
    form({ category_id: CAT_ID })
  );
  assert.ok(delRes.error);
  assert.match(delRes.error, /productos asociados/i);

  // cajero no puede gestionar categorías
  const cajeroMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'cajero') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
  });
  testState.supabaseClient = cajeroMock;
  const blocked = await inventoryActions.createProductCategoryAction(null, form({ name: 'Lácteos' }));
  assert.ok(blocked.error);
  assert.equal(cajeroMock.rpcCalls.length, 0);

  // POST-03: validación UUID del filtro ?category= en /inventario
  assert.deepEqual(parseInventoryCategoryFilter(undefined), { kind: 'all', categoryId: undefined, isValid: true });
  assert.deepEqual(parseInventoryCategoryFilter(''), { kind: 'all', categoryId: undefined, isValid: true });
  assert.deepEqual(parseInventoryCategoryFilter('uncategorized'), { kind: 'uncategorized', categoryId: null, isValid: true });
  assert.deepEqual(parseInventoryCategoryFilter(CAT_ID), { kind: 'category', categoryId: CAT_ID, isValid: true });
  assert.deepEqual(parseInventoryCategoryFilter('not-a-uuid'), { kind: 'invalid', categoryId: undefined, isValid: false });
  assert.deepEqual(parseInventoryCategoryFilter("'; DROP TABLE products;"), { kind: 'invalid', categoryId: undefined, isValid: false });
});

/* ========================================================================== */
/* BLOQUE 4 — GAP-02: Reportes comerciales básicos y coherencia con caja      */
/* ========================================================================== */
test('GAP-02: GET /api/reports/commercial valida auth/rol/fechas y buildCommercialReportFromRows coincide con caja y ventas', async () => {
  // 1a) POST-02: Anónimo SIN cookie de tenant -> 401 UNAUTHENTICATED (auth antes que contexto de tenant)
  testState.supabaseClient = createMockSupabase({ user: null });
  testState.cookieStore = createMemoryCookieStore({});
  const anonNoCookieRes = await reportsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/reports/commercial?from=2026-12-01&to=2026-12-01'),
  });
  assert.equal(anonNoCookieRes.status, 401);

  // 1b) Anónimo CON cookie de tenant -> 401 UNAUTHENTICATED
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const anonRes = await reportsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/reports/commercial?from=2026-12-01&to=2026-12-01'),
  });
  assert.equal(anonRes.status, 401);

  // 1c) POST-02: Usuario autenticado SIN cookie de tenant -> 400 TENANT_REQUIRED
  testState.supabaseClient = createMockSupabase({ user: USER_A });
  testState.cookieStore = createMemoryCookieStore({});
  const authNoTenantRes = await reportsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/reports/commercial?from=2026-12-01&to=2026-12-01'),
  });
  assert.equal(authNoTenantRes.status, 400);
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 2) almacen -> 403
  testState.supabaseClient = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'almacen') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
  });
  const almacenRes = await reportsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/reports/commercial?from=2026-12-01&to=2026-12-01'),
  });
  assert.equal(almacenRes.status, 403);

  // 3) owner con rango inválido -> 400
  const ownerMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      get_commercial_report: {
        data: {
          period: { from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' },
          summary: {
            total_notes_count: 2,
            completed_count: 1,
            voided_count: 1,
            gross_completed_sales_usd: 20,
            voided_sales_usd: 10,
            refunds_count: 1,
            refunds_usd: 10,
            payments_collected_usd: 32,
            change_delivered_usd: 2,
            cash_net_inflow_usd: 20,
          },
          sales_by_day: [],
          payments_by_method: [],
          top_products: [],
        },
        error: null,
      },
    },
  });
  testState.supabaseClient = ownerMock;
  const badRangeRes = await reportsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/reports/commercial?from=2026-12-10&to=2026-12-01'),
  });
  assert.equal(badRangeRes.status, 400);

  // 4) owner con rango válido -> 200 pasando p_tenant_id = TENANT_A
  const okRes = await reportsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/reports/commercial?from=2026-12-01&to=2026-12-01'),
  });
  assert.equal(okRes.status, 200);
  assert.equal(ownerMock.rpcCalls[0].fn, 'get_commercial_report');
  assert.equal(ownerMock.rpcCalls[0].args.p_tenant_id, TENANT_A);

  // 5) Coherencia matemática entre reporte comercial y resumen de cierre de caja (sin doble conteo)
  const report = buildCommercialReportFromRows({
    from: '2026-12-01T00:00:00.000Z',
    to: '2026-12-02T00:00:00.000Z',
    notes: [
      { id: 'n1', status: 'completed', total_usd: 18, change_usd: 2, created_at: '2026-12-01T10:00:00.000Z' },
      { id: 'n2', status: 'voided', total_usd: 10, change_usd: 0, created_at: '2026-12-01T11:00:00.000Z' },
    ],
    items: [
      { delivery_note_id: 'n1', product_id: PROD_ID, product_name_snapshot: 'Harina', unit_snapshot: 'kg', qty: 3, line_total_usd: 18 },
      // Nota anulada n2 NO debe contarse en top_products
      { delivery_note_id: 'n2', product_id: PROD_ID, product_name_snapshot: 'Harina', unit_snapshot: 'kg', qty: 5, line_total_usd: 10 },
    ],
    payments: [
      { payment_kind: 'sale_payment', method: 'cash_usd', currency: 'USD', amount_original: 20, amount_usd_equivalent: 20, created_at: '2026-12-01T10:00:00.000Z' },
      { payment_kind: 'sale_payment', method: 'pago_movil', currency: 'BS', amount_original: 500, amount_usd_equivalent: 10, created_at: '2026-12-01T11:00:00.000Z' },
    ],
    refunds: [
      { method: 'pago_movil', currency: 'BS', amount_original: 500, amount_usd_equivalent: 10, created_at: '2026-12-01T11:30:00.000Z' },
    ],
  });

  assert.equal(report.summary.gross_completed_sales_usd, 18);
  assert.equal(report.summary.voided_sales_usd, 10);
  assert.equal(report.summary.refunds_usd, 10);
  assert.equal(report.summary.cash_net_inflow_usd, 18); // 30 cobrado - 2 cambio - 10 reembolso = 18
  assert.equal(report.top_products.length, 1);
  assert.equal(report.top_products[0].qty_sold, 3); // excluye los 5 de la nota anulada
  assert.equal(report.top_products[0].revenue_usd, 18);

  // Confirmar que cash_net_inflow_usd === totalExpectedUsd (con apertura 0)
  const cashMockClient = {
    from(table) {
      const data =
        table === 'cash_register_sessions'
          ? [{ id: SESSION_ID, opening_cash_usd: 0, opening_cash_bs: 0, opening_rate_bcv_usd: 50 }]
          : table === 'payments'
            ? [
                { payment_kind: 'sale_payment', method: 'cash_usd', currency: 'USD', amount_original: 20, amount_usd_equivalent: 20, is_voided: false },
                { payment_kind: 'sale_payment', method: 'pago_movil', currency: 'BS', amount_original: 500, amount_usd_equivalent: 10, is_voided: true },
              ]
            : table === 'delivery_notes'
              ? [
                  { status: 'completed', change_currency: 'USD', change_amount_original: 2, change_usd: 2 },
                  { status: 'voided', change_currency: null, change_amount_original: 0, change_usd: 0 },
                ]
              : table === 'delivery_note_refunds'
                ? [{ method: 'pago_movil', currency: 'BS', amount_original: 500, amount_usd_equivalent: 10 }]
                : [];
      const q = {
        select() { return q; }, eq() { return q; }, order() { return q; },
        maybeSingle() { return Promise.resolve({ data: data[0] ?? null, error: null }); },
        then(res, rej) { return Promise.resolve({ data, error: null }).then(res, rej); },
      };
      return q;
    },
  };
  const cashSummary = await getCashRegisterSessionSummary(cashMockClient, TENANT_A, SESSION_ID);
  assert.equal(cashSummary.data.totalExpectedUsd, report.summary.cash_net_inflow_usd);
});

/* ========================================================================== */
/* BLOQUE 5 — GAP-07: Activación/desactivación global de negocios             */
/* ========================================================================== */
test('GAP-07: PATCH /api/platform/tenants y setPlatformTenantActiveAction restringidos exclusivamente a platform_admin', async () => {
  // 1) Anónimo -> 401 sin leer JSON malformado
  testState.supabaseClient = createMockSupabase({ user: null });
  const anonRes = await platformTenantsRoute.PATCH(
    new Request('http://localhost:3000/api/platform/tenants', { method: 'PATCH', body: '{bad' })
  );
  assert.equal(anonRes.status, 401);

  // 2) Owner de tenant (no platform_admin) -> 403
  const nonPlatformMock = createMockSupabase({ user: USER_A, isPlatformAdmin: false });
  testState.supabaseClient = nonPlatformMock;
  const forbiddenRes = await platformTenantsRoute.PATCH(
    new Request('http://localhost:3000/api/platform/tenants', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tenantId: TENANT_A, isActive: false }),
    })
  );
  assert.equal(forbiddenRes.status, 403);
  const actionForbidden = await platformActions.setPlatformTenantActiveAction(
    null,
    form({ tenant_id: TENANT_A, is_active: 'false' })
  );
  assert.ok(actionForbidden.error);
  assert.equal(
    nonPlatformMock.rpcCalls.some((c) => c.fn === 'platform_set_tenant_active'),
    false
  );

  // 3) platform_admin -> 200 e invoca platform_set_tenant_active
  const platformMock = createMockSupabase({ user: USER_A, isPlatformAdmin: true });
  testState.supabaseClient = platformMock;
  const okRes = await platformTenantsRoute.PATCH(
    new Request('http://localhost:3000/api/platform/tenants', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tenantId: TENANT_A, isActive: false, reason: 'Mora prolongada' }),
    })
  );
  assert.equal(okRes.status, 200);
  const rpcCall = platformMock.rpcCalls.find((c) => c.fn === 'platform_set_tenant_active');
  assert.deepEqual(rpcCall, {
    fn: 'platform_set_tenant_active',
    args: { p_tenant_id: TENANT_A, p_is_active: false, p_reason: 'Mora prolongada' },
  });
});

/* ========================================================================== */
/* BLOQUE 6 — GAP-08: Consulta de auditoría del negocio                       */
/* ========================================================================== */
test('GAP-08: GET /api/audit-logs restringe a owner/admin, filtra y pagina en servidor aislando por tenant', async () => {
  const logsA = [
    { id: 'log-3', tenant_id: TENANT_A, actor_id: USER_A.id, action: 'sale.voided', entity_type: 'delivery_note', created_at: '2026-12-01T15:00:00.000Z', metadata: {} },
    { id: 'log-2', tenant_id: TENANT_A, actor_id: USER_A.id, action: 'sale.voided', entity_type: 'delivery_note', created_at: '2026-12-01T14:00:00.000Z', metadata: {} },
    { id: 'log-1', tenant_id: TENANT_A, actor_id: USER_A.id, action: 'product.created', entity_type: 'product', created_at: '2026-12-01T13:00:00.000Z', metadata: {} },
  ];
  const logsB = [
    { id: 'log-b1', tenant_id: TENANT_B, actor_id: USER_A.id, action: 'sale.voided', entity_type: 'delivery_note', created_at: '2026-12-01T16:00:00.000Z', metadata: {} },
  ];

  // cajero -> 403
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  testState.supabaseClient = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'cajero') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    auditLogsByTenant: { [TENANT_A]: logsA, [TENANT_B]: logsB },
  });
  const cajeroRes = await auditLogsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/audit-logs'),
  });
  assert.equal(cajeroRes.status, 403);

  // owner (incluso con suscripción vencida) -> 200 paginado y aislado a TENANT_A
  testState.supabaseClient = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A, 'expired') },
    auditLogsByTenant: { [TENANT_A]: logsA, [TENANT_B]: logsB },
  });
  const okRes = await auditLogsRoute.GET({
    nextUrl: new URL('http://localhost:3000/api/audit-logs?action=sale.voided&page=1&pageSize=1'),
  });
  assert.equal(okRes.status, 200);
  const body = await okRes.json();
  assert.equal(body.data.length, 1);
  assert.equal(body.data[0].id, 'log-3');
  assert.equal(body.data[0].tenant_id, TENANT_A);
  assert.deepEqual(body.pagination, {
    page: 1,
    pageSize: 1,
    total: 2,
    totalPages: 2,
    hasNextPage: true,
    hasPrevPage: false,
  });
});

/* ========================================================================== */
/* BLOQUE 7 — GAP-09: Errores K0001-K0003, max_users y entitlements           */
/* ========================================================================== */
test('GAP-09: mapeo de K0001-K0003 y max_users sin filtrar detalles internos SQL, checkTenantFeature y excepciones correctivas', async () => {
  const k1 = mapSupabaseError({ code: 'K0001', message: 'El negocio está inactivo. DETAIL: table public.tenants' });
  assert.equal(k1.code, 'TENANT_INACTIVE');
  assert.equal(k1.status, 403);
  assert.doesNotMatch(k1.message, /public\.tenants|DETAIL/i);

  const k2 = mapSupabaseError({ code: 'K0002', message: 'La suscripción del negocio no está vigente.' });
  assert.equal(k2.code, 'SUBSCRIPTION_INACTIVE');
  assert.equal(k2.status, 403);

  const k3 = mapSupabaseError({ code: 'K0003', message: 'La funcionalidad "reports" no está incluida' });
  assert.equal(k3.code, 'FEATURE_NOT_AVAILABLE');
  assert.equal(k3.status, 403);

  const maxUsers = mapSupabaseError({
    code: '23514',
    message: 'El plan permite hasta 3 usuarios activos. Actualmente hay 3.',
  });
  assert.equal(maxUsers.code, 'PLAN_LIMIT_REACHED');
  assert.equal(maxUsers.status, 409);

  // Error SQL desconocido no filtra detalles internos
  const rawInternal = toBackendError({
    code: '42P01',
    message: 'relation "public.secret_table" does not exist at character 15',
  });
  assert.equal(rawInternal.code, 'SUPABASE_ERROR');
  assert.doesNotMatch(rawInternal.message, /secret_table|relation/i);

  // requireTenantFeature bloquea cuando tenant_has_feature devuelve false
  const deniedFeatureClient = createMockSupabase({
    rpcResponses: { tenant_has_feature: { data: false, error: null } },
  });
  await assert.rejects(
    () => requireTenantFeature(deniedFeatureClient, TENANT_A, 'sales'),
    (err) => err instanceof BackendError && err.code === 'FEATURE_NOT_AVAILABLE'
  );

  // Excepciones correctivas (anulación y cierre de caja) siguen permitidas con suscripción vencida si tenant está activo
  const expiredSubMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A, 'expired') },
  });
  testState.supabaseClient = expiredSubMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const voidRes = await salesActions.voidDeliveryNoteAction(
    null,
    form({ delivery_note_id: NOTE_ID, void_reason: 'Error de cobro' })
  );
  assert.deepEqual(voidRes, { success: true });

  // Mapeo de K0003 en Server Action operativa devuelve mensaje comercial claro
  const k3Mock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      create_product: { data: null, error: { code: 'K0003', message: 'feature inventory disabled' } },
    },
  });
  testState.supabaseClient = k3Mock;
  const k3Res = await inventoryActions.createProductAction(
    null,
    form({ name: 'Prod', unit: 'und', cost_usd: '1', price_usd: '2', min_stock_alert: '0', quantity_decimals: '0' })
  );
  assert.equal(k3Res.error, 'Esta funcionalidad no está habilitada en el plan actual.');
});

/* ========================================================================== */
/* BLOQUE 8 — GAP-04: Invitaciones seguras de miembros                        */
/* ========================================================================== */
test('GAP-04: flujo de invitaciones aplica jerarquía de roles, límite max_users, revocación y aceptación autenticada', async () => {
  // 1) owner invita admin -> permitido
  const ownerMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      create_tenant_invitation: {
        data: {
          invitation_id: INV_ID,
          email: 'nuevo@kora.test',
          role: 'admin',
          expires_at: '2026-12-08T00:00:00Z',
          invite_token: 'a'.repeat(64),
        },
        error: null,
      },
    },
  });
  testState.supabaseClient = ownerMock;
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  const invited = await memberActions.createTenantInvitationAction(
    null,
    form({ email: 'Nuevo@Kora.Test', role: 'admin', expires_in_days: '7' })
  );
  assert.equal(invited.success, true);
  assert.equal(invited.invitation.email, 'nuevo@kora.test');
  assert.deepEqual(ownerMock.rpcCalls[0], {
    fn: 'create_tenant_invitation',
    args: {
      p_tenant_id: TENANT_A,
      p_email: 'nuevo@kora.test',
      p_role: 'admin',
      p_expires_in_days: 7,
      p_delivery_channel: 'manual_code',
    },
  });

  // 2) Nadie puede invitar como owner
  const inviteOwner = await memberActions.createTenantInvitationAction(
    null,
    form({ email: 'otro@kora.test', role: 'owner' })
  );
  assert.ok(inviteOwner.error);

  // 3) admin NO puede invitar admin (solo cajero/almacen)
  const adminMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'admin') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      create_tenant_invitation: {
        data: null,
        error: { code: '23514', message: 'El plan permite hasta 2 usuarios activos.' },
      },
    },
  });
  testState.supabaseClient = adminMock;
  const adminInviteAdmin = await memberActions.createTenantInvitationAction(
    null,
    form({ email: 'admin2@kora.test', role: 'admin' })
  );
  assert.ok(adminInviteAdmin.error);
  assert.equal(adminMock.rpcCalls.length, 0);

  // 4) Error max_users (23514) al invitar cajero devuelve mensaje comercial claro
  const maxUsersRes = await memberActions.createTenantInvitationAction(
    null,
    form({ email: 'cajero@kora.test', role: 'cajero' })
  );
  assert.equal(maxUsersRes.error, 'Se alcanzó el límite máximo de usuarios activos permitido por el plan actual.');

  // 5) Aceptación requiere usuario autenticado y token válido
  testState.supabaseClient = createMockSupabase({ user: null });
  const anonAccept = await memberActions.acceptTenantInvitationAction(
    null,
    form({ token: 'a'.repeat(64) })
  );
  assert.ok(anonAccept.error);

  const acceptMock = createMockSupabase({
    user: USER_A,
    rpcResponses: { accept_tenant_invitation: { data: TENANT_A, error: null } },
  });
  testState.supabaseClient = acceptMock;
  const okAccept = await memberActions.acceptTenantInvitationAction(
    null,
    form({ token: 'a'.repeat(64) })
  );
  assert.deepEqual(okAccept, { success: true, tenantId: TENANT_A });
});

/* ========================================================================== */
/* Validación estática de migraciones 00011–00014                             */
/* ========================================================================== */
test('Migraciones 00011-00015 (estática): RLS, privilegios mínimos, SECURITY DEFINER search_path y cero escritura en auth.users o grants a service_role', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const files = [
    'supabase/migrations/00011_add_product_categories.sql',
    'supabase/migrations/00012_add_commercial_reports_rpc.sql',
    'supabase/migrations/00013_add_platform_set_tenant_active.sql',
    'supabase/migrations/00014_add_tenant_invitations.sql',
    'supabase/migrations/00015_add_update_my_profile_rpc.sql',
  ];

  for (const rel of files) {
    const sql = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    const codeOnly = sql.replace(/--.*$/gm, '');
    assert.match(codeOnly, /SECURITY DEFINER/, `${rel} debe usar SECURITY DEFINER`);
    assert.match(codeOnly, /SET search_path TO 'pg_catalog', 'public'/, `${rel} debe fijar search_path`);
    assert.match(codeOnly, /REVOKE ALL ON FUNCTION[^;]*FROM PUBLIC, anon, authenticated, service_role;/, `${rel} debe revocar privilegios`);
    assert.match(codeOnly, /GRANT EXECUTE ON FUNCTION[^;]*TO (?:anon, )?authenticated;/, `${rel} debe otorgar EXECUTE controlado`);
    assert.doesNotMatch(codeOnly, /GRANT[^;]*\bTO\s+(PUBLIC|service_role)\b/i, `${rel} nunca debe otorgar privilegios a PUBLIC ni service_role`);
    if (!rel.endsWith('00014_add_tenant_invitations.sql')) {
      assert.doesNotMatch(codeOnly, /GRANT[^;]*\bTO\s+anon\b/i, `${rel} nunca debe otorgar privilegios a anon`);
    }
    assert.doesNotMatch(codeOnly, /INSERT\s+INTO\s+auth\.users/i, `${rel} nunca debe insertar manualmente en auth.users`);
  }

  const m11 = fs.readFileSync(path.join(repoRoot, files[0]), 'utf8');
  assert.match(m11, /ENABLE ROW LEVEL SECURITY/);
  assert.match(m11, /FOREIGN KEY \(tenant_id, category_id\)/);
  assert.match(m11, /ON DELETE RESTRICT/);

  const m14 = fs.readFileSync(path.join(repoRoot, files[3]), 'utf8');
  const m14Code = m14.replace(/--.*$/gm, '');
  assert.match(m14, /ENABLE ROW LEVEL SECURITY/);
  assert.match(m14, /idx_tenant_invitations_one_pending_email/);
  // Asegurar que GRANT SELECT en tenant_invitations NO incluya token_hash ni otorgue tabla a anon
  const grantSelectMatch = m14.match(/GRANT SELECT \(([\s\S]*?)\) ON TABLE public\.tenant_invitations TO authenticated;/);
  assert.ok(grantSelectMatch, '00014 debe otorgar SELECT por columnas en tenant_invitations');
  assert.doesNotMatch(grantSelectMatch[1], /token_hash/);
  assert.doesNotMatch(m14Code, /GRANT[^;]*ON TABLE[^;]*\bTO\s+anon\b/i);
  // Solo inspect_tenant_invitation (lectura de estado + rate limit interno) puede ser ejecutada por anon
  const anonGrants = [...m14Code.matchAll(/GRANT[^;]*\bTO\s+[^;]*\banon\b[^;]*;/gi)].map((m) => m[0]);
  assert.equal(anonGrants.length, 1);
  assert.match(anonGrants[0], /inspect_tenant_invitation\(text, uuid, text\)/);
});
