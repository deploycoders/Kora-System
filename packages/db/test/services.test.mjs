import test from 'node:test';
import assert from 'node:assert/strict';
import { registerExchangeRate } from '../src/queries/rates.ts';
import { getProducts, getProductById, getInventoryMovements, registerInventoryMovement } from '../src/queries/inventory.ts';
import {
  getDeliveryNotes,
  getDeliveryNoteById,
  getDeliveryNoteItems,
  getDeliveryNotePayments,
  createDeliveryNote,
  voidDeliveryNote,
  registerDeliveryNoteRefund,
} from '../src/queries/sales.ts';
import {
  getCustomers,
  getCustomerById,
  getCustomerPurchaseSummary,
  getCustomerPurchaseHistory,
  getCustomerProductPurchaseSummary,
  createCustomer,
  updateCustomer,
  setCustomerActive,
} from '../src/queries/customers.ts';
import {
  getSuppliers,
  getSupplierById,
  getSupplierInventoryHistory,
  createSupplier,
  updateSupplier,
  setSupplierActive,
} from '../src/queries/suppliers.ts';
import {
  getTenantMembers,
  addTenantMember,
  updateTenantMemberRole,
  setTenantMemberActive,
  transferTenantOwnership,
} from '../src/queries/members.ts';
import {
  isPlatformAdmin,
  getTenantCurrentSubscription,
  getTenantEffectiveEntitlements,
  checkTenantFeature,
} from '../src/queries/tenants.ts';
import {
  getPlatformPlans,
  createPlatformPlan,
  updatePlatformPlan,
  setPlatformPlanActive,
  getPlatformBillingOptions,
  createPlatformBillingOption,
  updatePlatformBillingOption,
  setPlatformBillingOptionActive,
  getPlatformTenants,
  getPlatformTenantSubscriptions,
  createPlatformTenant,
  assignPlatformSubscription,
  replacePlatformSubscription,
  setPlatformSubscriptionStatus,
  getPlatformAuditLogs,
} from '../src/queries/platform.ts';
import {
  getOpenCashRegister,
  getCashRegisterHistory,
  getCashPaymentsForSession,
  getCashRefundsForSession,
  getCashRegisterSessionSummary,
  openCashRegister,
  closeCashRegister,
} from '../src/queries/cash-register.ts';

function createMockClient({ rows = [], rpcResult = { data: 'created-id', error: null } } = {}) {
  const calls = [];
  const client = {
    calls,
    from(table) {
      calls.push({ kind: 'from', table });
      const query = {
        select(value) { calls.push({ kind: 'select', value }); return query; },
        eq(column, value) { calls.push({ kind: 'eq', column, value }); return query; },
        is(column, value) { calls.push({ kind: 'is', column, value }); return query; },
        order(column, options) { calls.push({ kind: 'order', column, options }); return query; },
        limit(value) { calls.push({ kind: 'limit', value }); return query; },
        or(value) { calls.push({ kind: 'or', value }); return query; },
        maybeSingle() { return Promise.resolve({ data: rows[0] ?? null, error: null }); },
        then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
      };
      return query;
    },
    rpc(name, args) {
      calls.push({ kind: 'rpc', name, args });
      return Promise.resolve(rpcResult);
    },
  };
  return client;
}

test('inventory reads products, product detail, and movement ledger', async () => {
  const client = createMockClient();
  await getProducts(client, 'tenant-1', { activeOnly: true, search: 'tea' });
  await getProductById(client, 'tenant-1', 'product-1');
  await getInventoryMovements(client, 'tenant-1', { productId: 'product-1', limit: 10 });

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map((call) => call.table), [
    'products', 'products', 'inventory_movements',
  ]);
  assert.equal(client.calls.some((call) => call.kind === 'eq' && call.column === 'stock_qty'), false);
});

test('inventory movement writes use register_inventory_movement RPC', async () => {
  const client = createMockClient();
  await registerInventoryMovement(client, 'tenant-1', {
    productId: 'product-1', movementType: 'purchase_in', qty: 3, notes: 'receipt',
  });

  assert.deepEqual(client.calls.find((call) => call.kind === 'rpc'), {
    kind: 'rpc',
    name: 'register_inventory_movement',
    args: { p_tenant_id: 'tenant-1', p_product_id: 'product-1', p_movement_type: 'purchase_in', p_qty: 3, p_notes: 'receipt' },
  });
  assert.equal(client.calls.some((call) => call.kind === 'from'), false);
});

test('exchange rate registration calls its RPC with the generated PostgreSQL arguments', async () => {
  const client = createMockClient();
  await registerExchangeRate(client, 'tenant-1', 'USD', 42.5, 'manual');

  assert.deepEqual(client.calls, [{
    kind: 'rpc',
    name: 'register_exchange_rate',
    args: {
      p_tenant_id: 'tenant-1',
      p_currency_code: 'USD',
      p_rate_value: 42.5,
      p_source_note: 'manual',
    },
  }]);
});

test('delivery note, item, payment reads target their real tables', async () => {
  const client = createMockClient();
  await getDeliveryNotes(client, 'tenant-1');
  await getDeliveryNoteById(client, 'tenant-1', 'note-1');
  await getDeliveryNoteItems(client, 'tenant-1', 'note-1');
  await getDeliveryNotePayments(client, 'tenant-1', 'note-1');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map((call) => call.table), [
    'delivery_notes', 'delivery_notes', 'delivery_note_items', 'payments',
  ]);
});

test('delivery note writes use only the existing business RPCs', async () => {
  const client = createMockClient();
  await createDeliveryNote(client, 'tenant-1', {
    items: [{ productId: 'product-1', qty: 2 }],
  });
  await voidDeliveryNote(client, 'note-1', 'duplicate');
  await registerDeliveryNoteRefund(client, 'tenant-1', {
    deliveryNoteId: 'note-1', amountOriginal: 5, currency: 'USD',
    method: 'CASH_USD', exchangeRateUsed: 1, reason: 'return',
  });

  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc').map(({ name }) => name), [
    'create_delivery_note', 'void_delivery_note', 'register_delivery_note_refund',
  ]);
  assert.equal(client.calls.some((call) => call.kind === 'from'), false);
  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc')[0].args, {
    p_tenant_id: 'tenant-1',
    p_items: [{ product_id: 'product-1', qty: 2 }],
  });
});

test('Supabase RPC errors are returned to callers without being swallowed', async () => {
  const dbError = { code: 'P0001', message: 'operation rejected' };
  const client = createMockClient({ rpcResult: { data: null, error: dbError } });
  const result = await createDeliveryNote(client, 'tenant-1', { items: [] });
  assert.equal(result.error, dbError);
});

test('customer reads filter/search the table and query the three generated views', async () => {
  const client = createMockClient();
  await getCustomers(client, 'tenant-1', { active: false, search: 'id-1' });
  await getCustomerById(client, 'tenant-1', 'customer-1');
  await getCustomerPurchaseSummary(client, 'tenant-1', 'customer-1');
  await getCustomerPurchaseHistory(client, 'tenant-1', 'customer-1');
  await getCustomerProductPurchaseSummary(client, 'tenant-1', 'customer-1');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map((call) => call.table), [
    'customers', 'customers', 'customer_purchase_summary', 'customer_purchase_history', 'customer_product_purchase_summary',
  ]);
  assert.ok(client.calls.some((call) => call.kind === 'or' && call.value.includes('document_id')));
});

test('customer writes use generated RPCs and never write financial balance fields', async () => {
  const client = createMockClient();
  const input = { name: 'Customer A', documentId: null, phone: '123', email: null, address: null, notes: null };
  await createCustomer(client, 'tenant-1', input);
  await updateCustomer(client, 'tenant-1', { ...input, customerId: 'customer-1' });
  await setCustomerActive(client, 'tenant-1', 'customer-1', false);

  const calls = client.calls.filter((call) => call.kind === 'rpc');
  assert.deepEqual(calls.map(({ name }) => name), ['create_customer', 'update_customer', 'set_customer_active']);
  assert.deepEqual(calls[0].args, {
    p_tenant_id: 'tenant-1', p_name: 'Customer A', p_document_id: undefined,
    p_phone: '123', p_email: undefined, p_address: undefined, p_notes: undefined,
  });
  assert.equal(JSON.stringify(calls).includes('credit_balance'), false);
  assert.equal(client.calls.some((call) => call.kind === 'from'), false);
});

test('supplier reads and history use suppliers and inventory_movements', async () => {
  const client = createMockClient();
  await getSuppliers(client, 'tenant-1', { active: true, search: 'rif-1' });
  await getSupplierById(client, 'tenant-1', 'supplier-1');
  await getSupplierInventoryHistory(client, 'tenant-1', 'supplier-1');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map((call) => call.table), [
    'suppliers', 'suppliers', 'inventory_movements',
  ]);
  assert.ok(client.calls.some((call) => call.kind === 'eq' && call.column === 'supplier_id'));
});

test('supplier writes use only generated supplier RPCs', async () => {
  const client = createMockClient();
  const input = { name: 'Supplier A', rifOrId: null, phone: null, notes: null };
  await createSupplier(client, 'tenant-1', input);
  await updateSupplier(client, 'tenant-1', { ...input, supplierId: 'supplier-1' });
  await setSupplierActive(client, 'tenant-1', 'supplier-1', false);

  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc').map(({ name }) => name), [
    'create_supplier', 'update_supplier', 'set_supplier_active',
  ]);
  assert.equal(client.calls.some((call) => call.kind === 'from'), false);
});

test('tenant member listing and management invoke the exact existing RPC contracts', async () => {
  const client = createMockClient();
  await getTenantMembers(client, 'tenant-1');
  await addTenantMember(client, 'tenant-1', 'user-2', 'cajero');
  await updateTenantMemberRole(client, 'tenant-1', 'membership-2', 'almacen');
  await setTenantMemberActive(client, 'tenant-1', 'membership-2', false);
  await transferTenantOwnership(client, 'tenant-1', 'user-2');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc'), [
    { kind: 'rpc', name: 'get_tenant_members', args: { p_tenant_id: 'tenant-1' } },
    { kind: 'rpc', name: 'add_tenant_member', args: { p_tenant_id: 'tenant-1', p_user_id: 'user-2', p_role: 'cajero' } },
    { kind: 'rpc', name: 'update_tenant_member_role', args: { p_tenant_id: 'tenant-1', p_membership_id: 'membership-2', p_new_role: 'almacen' } },
    { kind: 'rpc', name: 'set_tenant_member_active', args: { p_tenant_id: 'tenant-1', p_membership_id: 'membership-2', p_is_active: false } },
    { kind: 'rpc', name: 'transfer_tenant_ownership', args: { p_tenant_id: 'tenant-1', p_new_owner_user_id: 'user-2' } },
  ]);
});

test('member RPC failures are returned for centralized action error handling', async () => {
  const rpcError = { code: '42501', message: 'permission denied' };
  const client = createMockClient({ rpcResult: { data: null, error: rpcError } });
  const response = await setTenantMemberActive(client, 'tenant-1', 'membership-2', false);
  assert.equal(response.error, rpcError);
});

test('cash session and financial reads are tenant/session scoped', async () => {
  const client = createMockClient();
  await getOpenCashRegister(client, 'tenant-1');
  await getCashRegisterHistory(client, 'tenant-1', 12);
  await getCashPaymentsForSession(client, 'tenant-1', 'session-1');
  await getCashRefundsForSession(client, 'tenant-1', 'session-1');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map(({ table }) => table), [
    'cash_register_sessions', 'cash_register_sessions', 'payments', 'delivery_note_refunds',
  ]);
  assert.ok(client.calls.some((call) => call.kind === 'is' && call.column === 'closed_at' && call.value === null));
  assert.ok(client.calls.filter((call) => call.kind === 'eq' && call.column === 'tenant_id').length >= 4);
});

test('cash opening and closing use generated RPC arguments without direct writes', async () => {
  const client = createMockClient();
  await openCashRegister(client, 'tenant-1', { openingCashBs: 25, openingCashUsd: 10, openingRateBcvUsd: 40 });
  const openArgs = client.calls.find((call) => call.kind === 'rpc').args;
  assert.deepEqual(openArgs, {
    p_tenant_id: 'tenant-1', p_opening_cash_bs: 25, p_opening_cash_usd: 10, p_opening_rate_bcv_usd: 40,
  });

  const closeClient = createMockClient({ rows: [{ id: 'session-1', closed_at: null }] });
  const countedSummary = {
    cash_usd: 10,
    cash_bs: 400,
    pago_movil_bs: 250,
    transfer_bs: 100,
    usdt: 5,
  };
  await closeCashRegister(closeClient, 'tenant-1', {
    sessionId: 'session-1', countedSummary, closingRateBcvUsd: 41, notes: 'ok',
  });
  const closeCall = closeClient.calls.find((call) => call.kind === 'rpc');
  assert.equal(closeCall.name, 'close_cash_register');
  assert.deepEqual(closeCall.args, {
    p_tenant_id: 'tenant-1', p_session_id: 'session-1', p_counted_summary: countedSummary,
    p_closing_rate_bcv_usd: 41, p_notes: 'ok',
  });
  assert.equal(closeClient.calls.some((call) => call.kind === 'from' && call.table === 'cash_closures'), false);
});

test('cash close rejects missing/already closed sessions before calling the RPC', async () => {
  const client = createMockClient({ rows: [] });
  const result = await closeCashRegister(client, 'tenant-1', {
    sessionId: 'foreign-session', countedSummary: {}, closingRateBcvUsd: 41,
  });
  assert.ok(result.error);
  assert.equal(client.calls.some((call) => call.kind === 'rpc'), false);
});

test('cash session summary separates currencies and reports stored USD equivalents', async () => {
  const paymentRows = [
    { id: 'p1', tenant_id: 'tenant-1', session_id: 'session-1', method: 'CASH_VES', currency: 'VES', amount_original: 400, amount_usd_equivalent: 10, is_voided: false },
    { id: 'p2', tenant_id: 'tenant-1', session_id: 'session-1', method: 'CASH_VES', currency: 'VES', amount_original: 80, amount_usd_equivalent: 2, is_voided: true },
  ];
  const client = createMockClient({ rows: paymentRows });
  client.from = (table) => {
    client.calls.push({ kind: 'from', table });
    const result = table === 'cash_register_sessions'
      ? [{ id: 'session-1', tenant_id: 'tenant-1', closed_at: null }]
      : table === 'payments' ? paymentRows : [];
    const query = {
      select() { return query; }, eq() { return query; }, order() { return query; }, limit() { return query; },
      maybeSingle() { return Promise.resolve({ data: result[0] ?? null, error: null }); },
      then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
    };
    return query;
  };
  const summary = await getCashRegisterSessionSummary(client, 'tenant-1', 'session-1');
  assert.equal(summary.error, null);
  assert.deepEqual(summary.data.paymentsByMethodCurrency, [
    { method: 'CASH_VES', currency: 'VES', amountOriginal: 400, amountUsdEquivalent: 10, count: 1 },
  ]);
});

test('platform admin and tenant subscription helpers invoke exact contracts', async () => {
  const client = createMockClient({ rpcResult: { data: true, error: null } });
  await isPlatformAdmin(client);
  await getTenantCurrentSubscription(client, 'tenant-1');
  await getTenantEffectiveEntitlements(client, 'tenant-1');
  await checkTenantFeature(client, 'tenant-1', 'pos');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc'), [
    { kind: 'rpc', name: 'is_platform_admin', args: undefined },
    { kind: 'rpc', name: '_get_tenant_effective_entitlements', args: { p_tenant_id: 'tenant-1' } },
    { kind: 'rpc', name: 'tenant_has_feature', args: { p_tenant_id: 'tenant-1', p_feature_key: 'pos' } },
  ]);
  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map(({ table }) => table), [
    'tenant_subscriptions',
  ]);
});

test('platform plans and billing options wrappers invoke exact tables and RPCs', async () => {
  const client = createMockClient({ rpcResult: { data: 'id-1', error: null } });
  await getPlatformPlans(client, { activeOnly: true });
  await createPlatformPlan(client, {
    code: 'PRO',
    name: 'Plan Pro',
    description: 'Plan completo',
    maxUsers: 10,
    features: { pos: true },
  });
  await updatePlatformPlan(client, {
    planId: 'plan-1',
    name: 'Plan Pro Plus',
    description: 'Actualizado',
    maxUsers: 15,
    features: { pos: true, reports: true },
  });
  await setPlatformPlanActive(client, 'plan-1', false);

  await getPlatformBillingOptions(client, 'plan-1', { activeOnly: true });
  await createPlatformBillingOption(client, {
    planId: 'plan-1',
    billingPeriod: 'monthly',
    currencyCode: 'USD',
    priceAmount: 29.99,
  });
  await updatePlatformBillingOption(client, {
    optionId: 'opt-1',
    currencyCode: 'USD',
    priceAmount: 35,
  });
  await setPlatformBillingOptionActive(client, 'opt-1', true);

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map(({ table }) => table), [
    'plans',
    'plan_billing_options',
  ]);
  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc'), [
    {
      kind: 'rpc',
      name: 'platform_create_plan',
      args: { p_code: 'PRO', p_name: 'Plan Pro', p_description: 'Plan completo', p_max_users: 10, p_features: { pos: true } },
    },
    {
      kind: 'rpc',
      name: 'platform_update_plan',
      args: { p_plan_id: 'plan-1', p_name: 'Plan Pro Plus', p_description: 'Actualizado', p_max_users: 15, p_features: { pos: true, reports: true } },
    },
    { kind: 'rpc', name: 'platform_set_plan_active', args: { p_plan_id: 'plan-1', p_is_active: false } },
    {
      kind: 'rpc',
      name: 'platform_create_billing_option',
      args: { p_plan_id: 'plan-1', p_billing_period: 'monthly', p_currency_code: 'USD', p_price_amount: 29.99 },
    },
    {
      kind: 'rpc',
      name: 'platform_update_billing_option',
      args: { p_option_id: 'opt-1', p_currency_code: 'USD', p_price_amount: 35 },
    },
    { kind: 'rpc', name: 'platform_set_billing_option_active', args: { p_option_id: 'opt-1', p_is_active: true } },
  ]);
});

test('platform tenant, subscription, and audit log wrappers invoke exact tables and RPCs', async () => {
  const client = createMockClient({ rpcResult: { data: 'tenant-new', error: null } });
  await getPlatformTenants(client, { activeOnly: true, search: 'Kora' });
  await getPlatformTenantSubscriptions(client, 'tenant-1');
  await createPlatformTenant(client, {
    name: 'Comercial Kora',
    ownerEmail: 'owner@kora.com',
    billingOptionId: 'opt-1',
    rif: 'J-12345678-9',
    defaultIva: 16,
  });
  await assignPlatformSubscription(client, {
    tenantId: 'tenant-1',
    billingOptionId: 'opt-1',
    notes: 'Alta inicial',
  });
  await replacePlatformSubscription(client, {
    tenantId: 'tenant-1',
    billingOptionId: 'opt-2',
    notes: 'Upgrade',
  });
  await setPlatformSubscriptionStatus(client, {
    tenantId: 'tenant-1',
    newStatus: 'suspended',
    reason: 'Falta de pago',
  });
  await getPlatformAuditLogs(client, { tenantId: 'tenant-1', limit: 20 });

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map(({ table }) => table), [
    'tenants',
    'tenant_subscriptions',
    'platform_audit_logs',
  ]);
  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc'), [
    {
      kind: 'rpc',
      name: 'platform_create_tenant',
      args: {
        p_name: 'Comercial Kora',
        p_owner_email: 'owner@kora.com',
        p_billing_option_id: 'opt-1',
        p_rif: 'J-12345678-9',
        p_default_iva: 16,
      },
    },
    {
      kind: 'rpc',
      name: 'platform_assign_subscription',
      args: { p_tenant_id: 'tenant-1', p_billing_option_id: 'opt-1', p_notes: 'Alta inicial' },
    },
    {
      kind: 'rpc',
      name: 'platform_replace_subscription',
      args: { p_tenant_id: 'tenant-1', p_billing_option_id: 'opt-2', p_notes: 'Upgrade' },
    },
    {
      kind: 'rpc',
      name: 'platform_set_subscription_status',
      args: { p_tenant_id: 'tenant-1', p_new_status: 'suspended', p_reason: 'Falta de pago' },
    },
  ]);
});
