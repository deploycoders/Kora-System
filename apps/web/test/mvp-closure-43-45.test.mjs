import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createMemoryCookieStore,
  createMockSupabase,
  installWebTestHooks,
  testState,
} from './_harness.mjs';

installWebTestHooks();

const inventoryActions = await import('../src/app/actions/inventory.ts');
const { mapSupabaseError } = await import('../src/lib/errors/backend-error.ts');
const dashboardHelpers = await import('../src/app/(dashboard)/_lib/dashboard-helpers.ts');
const catalogFilters = await import('../src/lib/inventory/catalog-filters.ts');
const { computeTeamSeatQuota } = await import('../src/lib/team/seat-quota.ts');
const { resolveAuditActorLabel, resolveMemberFilterLabel } = await import('../src/lib/audit/actor-display.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const USER_OWNER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@kora.test', user_metadata: {} };
const USER_CAJERO = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'cajero@kora.test', user_metadata: {} };
const PRODUCT_ID = '55555555-5555-4555-8555-555555555551';
const CATEGORY_ID = '66666666-6666-4666-8666-666666666661';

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
      name: 'Negocio Demo',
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
    features_snapshot: { inventory: true, sales: true, cash_register: true },
  };
}

/* -------------------------------------------------------------------------- */
/* FASE 4.3 — DASHBOARD REAL (DEF-QA-05)                                      */
/* -------------------------------------------------------------------------- */

test('4.3-01) Zona horaria Venezuela (America/Caracas UTC-4): calcula límites exactos del día', () => {
  // 2026-12-03 01:30 UTC corresponde aún al 2026-12-02 21:30 en Caracas
  const bounds = dashboardHelpers.resolveDashboardTodayBounds(new Date('2026-12-03T01:30:00.000Z'));
  assert.equal(bounds.dateStr, '2026-12-02');
  assert.equal(bounds.fromIso, '2026-12-02T04:00:00.000Z');
  assert.equal(bounds.toIso, '2026-12-03T04:00:00.000Z');
});

test('4.3-02) Dashboard distingue claramente 0 real (negocio nuevo) vs métrica no disponible', () => {
  const zeroReal = dashboardHelpers.resolveDashboardTodaySalesMetric({
    summary: {
      total_notes_count: 0,
      completed_count: 0,
      voided_count: 0,
      gross_completed_sales_usd: 0,
      voided_sales_usd: 0,
      refunds_count: 0,
      refunds_usd: 0,
      payments_collected_usd: 0,
      change_delivered_usd: 0,
      cash_net_inflow_usd: 0,
    },
    hasError: false,
  });
  assert.equal(zeroReal.available, true);
  assert.equal(zeroReal.totalSoldUsd, 0);
  assert.equal(zeroReal.completedCount, 0);

  const unavailable = dashboardHelpers.resolveDashboardTodaySalesMetric({
    summary: null,
    hasError: true,
  });
  assert.equal(unavailable.available, false);
  assert.equal(unavailable.totalSoldUsd, null);

  const noRate = dashboardHelpers.formatDashboardRateCard(null);
  assert.equal(noRate.available, false);
  assert.equal(noRate.displayValue, 'No disponible');
});

test('4.3-03) Dashboard distingue correctamente Caja abierta, Caja cerrada y Sin caja abierta', () => {
  const noSession = dashboardHelpers.resolveDashboardCashStatus({
    openSession: null,
    latestHistorySession: null,
  });
  assert.equal(noSession.state, 'no_session');
  assert.equal(noSession.label, 'Sin caja abierta');

  const open = dashboardHelpers.resolveDashboardCashStatus({
    openSession: { opened_at: '2026-12-02T12:00:00.000Z' },
    latestHistorySession: null,
  });
  assert.equal(open.state, 'open');
  assert.equal(open.label, 'Caja abierta');

  const closed = dashboardHelpers.resolveDashboardCashStatus({
    openSession: null,
    latestHistorySession: { opened_at: '2026-12-01T12:00:00.000Z', closed_at: '2026-12-01T22:00:00.000Z' },
  });
  assert.equal(closed.state, 'closed');
  assert.equal(closed.label, 'Caja cerrada');
});

/* -------------------------------------------------------------------------- */
/* FASE 4.4 — GESTIÓN DE PRODUCTOS (DEF-QA-06)                                */
/* -------------------------------------------------------------------------- */

test('4.4-01) Búsqueda y filtros combinables de inventario (nombre/SKU + categoría + stock)', () => {
  assert.equal(
    catalogFilters.buildInventoryQueryHref({ q: 'cafe', category: CATEGORY_ID, stock: 'low' }),
    `/inventario?q=cafe&category=${CATEGORY_ID}&stock=low`
  );
  assert.equal(catalogFilters.buildInventoryQueryHref({ q: '', category: '', stock: 'all' }), '/inventario');

  const sampleProducts = [
    { id: '1', name: 'Harina', stock_qty: 2, min_stock_alert: 5, is_active: true },
    { id: '2', name: 'Arroz', stock_qty: 0, min_stock_alert: 5, is_active: true },
    { id: '3', name: 'Azúcar', stock_qty: 20, min_stock_alert: 5, is_active: true },
    { id: '4', name: 'Inactivo', stock_qty: 0, min_stock_alert: 5, is_active: false },
  ];

  assert.deepEqual(
    catalogFilters.filterProductsByStockStatus(sampleProducts, 'low').map((p) => p.id),
    ['1', '2']
  );
  assert.deepEqual(
    catalogFilters.filterProductsByStockStatus(sampleProducts, 'out').map((p) => p.id),
    ['2', '4']
  );
  assert.equal(catalogFilters.filterProductsByStockStatus(sampleProducts, 'all').length, 4);
});

test('4.4-02) Edición de producto usa update_product sin tocar stock_qty, maneja SKU duplicado, producto inexistente y RBAC', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 1) Edición válida por owner: envía campos editables y JAMÁS stock_qty
  const mockOk = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      update_product: { data: PRODUCT_ID, error: null },
    },
  });
  testState.supabaseClient = mockOk;

  const okRes = await inventoryActions.updateProductAction(
    null,
    form({
      product_id: PRODUCT_ID,
      name: 'Café Molido Premium',
      sku: 'CAF-500',
      unit: 'und',
      category_id: CATEGORY_ID,
      cost_usd: '4.5',
      price_usd: '7.5',
      min_stock_alert: '5',
      quantity_decimals: '0',
      stock_qty: '99999', // intento malicioso inyectado en FormData debe ser ignorado por completo
    })
  );
  assert.equal(okRes.success, true);
  const updateCall = mockOk.rpcCalls.find((c) => c.fn === 'update_product');
  assert.ok(updateCall);
  assert.equal(updateCall.args.p_name, 'Café Molido Premium');
  assert.equal(updateCall.args.p_sku, 'CAF-500');
  assert.equal('p_stock_qty' in updateCall.args, false);

  // 2) SKU duplicado (23505)
  const mockDup = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      update_product: {
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint "uq_products_tenant_sku"' },
      },
    },
  });
  testState.supabaseClient = mockDup;
  const dupRes = await inventoryActions.updateProductAction(
    null,
    form({
      product_id: PRODUCT_ID,
      name: 'Café Molido',
      sku: 'DUP-01',
      unit: 'und',
      cost_usd: '4',
      price_usd: '7',
      min_stock_alert: '2',
      quantity_decimals: '0',
    })
  );
  assert.match(dupRes.error ?? '', /Ya existe otro producto con ese SKU/i);

  // 3) Producto inexistente o de otro tenant
  const mockMissing = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      update_product: {
        data: null,
        error: { code: 'P0001', message: 'Producto no encontrado en este negocio' },
      },
    },
  });
  testState.supabaseClient = mockMissing;
  const missingRes = await inventoryActions.updateProductAction(
    null,
    form({
      product_id: PRODUCT_ID,
      name: 'Café',
      sku: 'CAF-1',
      unit: 'und',
      cost_usd: '4',
      price_usd: '7',
      min_stock_alert: '2',
      quantity_decimals: '0',
    })
  );
  assert.match(missingRes.error ?? '', /No se encontró el producto solicitado/i);

  // 4) Rol cajero bloqueado para editar productos
  const mockCajero = createMockSupabase({
    user: USER_CAJERO,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_CAJERO.id, 'cajero') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
  });
  testState.supabaseClient = mockCajero;
  const forbiddenRes = await inventoryActions.updateProductAction(
    null,
    form({
      product_id: PRODUCT_ID,
      name: 'Intento Cajero',
      sku: 'CAF-2',
      unit: 'und',
      cost_usd: '4',
      price_usd: '7',
      min_stock_alert: '2',
      quantity_decimals: '0',
    })
  );
  assert.match(forbiddenRes.error ?? '', /No tienes permisos/i);
});

/* -------------------------------------------------------------------------- */
/* FASE 4.5 — CORRECCIONES FUNCIONALES (DEF-QA-04, 07, 08, 09, 10)            */
/* -------------------------------------------------------------------------- */

test('4.5-01) DEF-QA-04: DeliveryNoteForm usa campos controlados, onSubmit con preventDefault y guardia anti doble envío', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx'),
    'utf8'
  );
  assert.match(source, /const \[customerId, setCustomerId\] = useState\(''\)/);
  assert.match(source, /const \[notes, setNotes\] = useState\(''\)/);
  assert.match(source, /event\.preventDefault\(\)/);
  assert.match(source, /submittingRef\.current/);
  assert.doesNotMatch(source, /<form[^>]*action=\{formAction\}/);
});

test('4.5-02) DEF-QA-08: Error de stock insuficiente en inventario muestra mensaje específico de inventario (no de venta)', async () => {
  // Error proveniente de 00001 (staging actual) y 00017 (local)
  const errLegacy = mapSupabaseError({
    code: 'P0001',
    message: 'Stock insuficiente. Stock actual: 2, delta solicitado: -5',
  });
  assert.equal(errLegacy.message, 'No hay stock suficiente para registrar este movimiento de inventario.');

  const errNew = mapSupabaseError({
    code: 'P0001',
    message: 'Stock insuficiente para movimiento de inventario. Stock actual: 2, delta solicitado: -5',
  });
  assert.equal(errNew.message, 'No hay stock suficiente para registrar este movimiento de inventario.');

  // Mientras que el error de venta sigue mostrando el mensaje de venta
  const errSale = mapSupabaseError({
    code: 'P0001',
    message: 'Stock insuficiente para "Café". Disponible: 2, Solicitado: 5',
  });
  assert.equal(errSale.message, 'No hay stock suficiente para completar la venta.');

  // Flujo real de Server Action de merma
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  testState.supabaseClient = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      register_inventory_movement: {
        data: null,
        error: { code: 'P0001', message: 'Stock insuficiente. Stock actual: 1, delta solicitado: -10' },
      },
    },
  });

  const wasteRes = await inventoryActions.registerInventoryMovementAction(
    null,
    form({
      product_id: PRODUCT_ID,
      movement_type: 'waste',
      qty: '10',
      notes: 'Merma de prueba',
    })
  );
  assert.equal(wasteRes.error, 'No hay stock suficiente para registrar este movimiento de inventario.');
});

test('4.5-03) DEF-QA-09: Cálculo de cupo de usuarios del plan (activos + invitaciones pendientes vigentes = regla 00014)', () => {
  const nowMs = Date.parse('2026-12-02T18:00:00.000Z');
  const fullByMembersAndInvites = computeTeamSeatQuota({
    members: [{ is_active: true }, { is_active: false }],
    invitations: [
      { status: 'pending', expires_at: '2026-12-10T00:00:00.000Z' },
      { status: 'pending', expires_at: '2026-11-01T00:00:00.000Z' }, // expirada, no ocupa cupo
    ],
    subscription: { max_users_snapshot: 2, plan_name_snapshot: 'Básico' },
    nowMs,
  });

  assert.equal(fullByMembersAndInvites.activeMembersCount, 1);
  assert.equal(fullByMembersAndInvites.pendingInvitationsCount, 1);
  assert.equal(fullByMembersAndInvites.occupiedSeats, 2);
  assert.equal(fullByMembersAndInvites.maxUsers, 2);
  assert.equal(fullByMembersAndInvites.availableSeats, 0);
  assert.equal(fullByMembersAndInvites.isAtLimit, true);

  const openQuota = computeTeamSeatQuota({
    members: [{ is_active: true }],
    invitations: [{ status: 'pending', expires_at: '2026-12-10T00:00:00.000Z' }],
    subscription: { max_users_snapshot: 5, plan_name_snapshot: 'Pro' },
    nowMs,
  });
  assert.equal(openQuota.occupiedSeats, 2);
  assert.equal(openQuota.availableSeats, 3);
  assert.equal(openQuota.isAtLimit, false);
});

test('4.5-04) DEF-QA-10: Bitácora nunca expone UUID crudo como Actor ni inventa nombres ficticios', () => {
  const rawUuid = '99999999-9999-4999-8999-999999999999';
  const membersById = new Map([
    [USER_OWNER.id, { full_name: null, email: 'owner@kora.test' }],
  ]);

  assert.equal(
    resolveAuditActorLabel({
      actor_id: rawUuid,
      action: 'sale.created',
      metadata: {},
      profiles: { id: rawUuid, full_name: 'María Pérez', email: 'maria@kora.test' },
    }),
    'María Pérez'
  );

  assert.equal(
    resolveAuditActorLabel({
      actor_id: rawUuid,
      action: 'sale.created',
      metadata: {},
      profiles: { id: rawUuid, full_name: '', email: 'maria@kora.test' },
    }),
    'maria@kora.test'
  );

  assert.equal(
    resolveAuditActorLabel(
      {
        actor_id: USER_OWNER.id,
        action: 'product.created',
        metadata: {},
        profiles: null,
      },
      membersById
    ),
    'owner@kora.test'
  );

  assert.equal(
    resolveAuditActorLabel({
      actor_id: rawUuid,
      action: 'member.invited',
      metadata: { invitation_purpose: 'owner_onboarding' },
      profiles: null,
    }),
    'Administrador de plataforma'
  );

  const fallbackLabel = resolveAuditActorLabel({
    actor_id: rawUuid,
    action: 'inventory.purchase_in',
    metadata: {},
    profiles: null,
  });
  assert.equal(fallbackLabel, 'Usuario del sistema');
  assert.notEqual(fallbackLabel, rawUuid);

  assert.equal(
    resolveAuditActorLabel({
      actor_id: null,
      action: 'system.sync',
      metadata: {},
      profiles: null,
    }),
    'Sistema'
  );

  assert.equal(
    resolveMemberFilterLabel({ full_name: null, email: null, role: 'cajero' }),
    'Usuario (cajero)'
  );
});
