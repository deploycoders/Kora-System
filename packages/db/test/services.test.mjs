import test from 'node:test';
import assert from 'node:assert/strict';
import { registerExchangeRate, reserveOfficialRateSyncAttempt } from '../src/queries/rates.ts';
import {
  getProducts,
  getProductById,
  getProductsByIds,
  getInventoryMovements,
  registerInventoryMovement,
  getProductCategories,
  createProductCategory,
  updateProductCategory,
  deleteProductCategory,
} from '../src/queries/inventory.ts';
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
  getTenantCustomerPurchaseSummaries,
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
  getTenantInvitations,
  createTenantInvitation,
  inspectTenantInvitation,
  getMyInvitationActivationStatus,
  revokeTenantInvitation,
  acceptTenantInvitation,
  rejectTenantInvitation,
} from '../src/queries/members.ts';
import {
  isPlatformAdmin,
  getTenantCurrentSubscription,
  checkTenantFeature,
  updateTenantSettings,
  updateMyProfile,
} from '../src/queries/tenants.ts';
import {
  getPlatformPlans,
  getPlatformPlanById,
  createPlatformPlan,
  updatePlatformPlan,
  setPlatformPlanActive,
  getPlatformBillingOptions,
  getPlatformBillingOptionById,
  createPlatformBillingOption,
  updatePlatformBillingOption,
  setPlatformBillingOptionActive,
  getPlatformTenants,
  getPlatformTenantById,
  getPlatformTenantByProvisioningKey,
  getPlatformUserMemberships,
  getPlatformTenantSubscriptions,
  createPlatformTenant,
  setPlatformTenantActive,
  assignPlatformSubscription,
  replacePlatformSubscription,
  setPlatformSubscriptionStatus,
  getPlatformAuditLogs,
} from '../src/queries/platform.ts';
import { getAuditLogs } from '../src/queries/audit-logs.ts';
import { getCommercialReport } from '../src/queries/reports.ts';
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
  await registerExchangeRate(client, 'tenant-1', 'bcv_usd', 42.5, 'manual');

  assert.deepEqual(client.calls, [{
    kind: 'rpc',
    name: 'register_exchange_rate',
    args: {
      p_tenant_id: 'tenant-1',
      p_currency_code: 'bcv_usd',
      p_rate_value: 42.5,
      p_source_note: 'manual',
    },
  }]);
});

test('manual official-rate quota wrapper sends exact arguments and validates the PostgreSQL response', async () => {
  const client = createMockClient({
    rpcResult: {
      data: {
        authorized: true,
        reserved: true,
        attempts_used: 2,
        attempts_remaining: 1,
        available_at: null,
      },
      error: null,
    },
  });

  const reservation = await reserveOfficialRateSyncAttempt(client, true);
  assert.deepEqual(client.calls, [{
    kind: 'rpc',
    name: 'reserve_official_rate_sync_attempt',
    args: { p_reserve: true },
  }]);
  assert.deepEqual(reservation, {
    data: {
      authorized: true,
      reserved: true,
      attempts_used: 2,
      attempts_remaining: 1,
      available_at: null,
    },
    error: null,
  });

  const denied = await reserveOfficialRateSyncAttempt(createMockClient({
    rpcResult: { data: null, error: { code: '42501', message: 'forbidden' } },
  }), true);
  assert.equal(denied.data, null);
  assert.equal(denied.error.code, '42501');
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
  await voidDeliveryNote(client, 'tenant-1', 'note-1', 'duplicate');
  await registerDeliveryNoteRefund(client, 'tenant-1', {
    deliveryNoteId: 'note-1', amountOriginal: 5, currency: 'USD',
    method: 'cash_usd', exchangeRateUsed: 1, reason: 'return',
  });

  const rpcCalls = client.calls.filter((call) => call.kind === 'rpc');
  assert.deepEqual(rpcCalls.map(({ name }) => name), [
    'create_delivery_note', 'void_delivery_note', 'register_delivery_note_refund',
  ]);
  assert.equal(client.calls.some((call) => call.kind === 'from'), false);
  assert.deepEqual(rpcCalls[0].args, {
    p_tenant_id: 'tenant-1',
    p_items: [{ product_id: 'product-1', qty: 2 }],
  });
  assert.deepEqual(rpcCalls[1].args, {
    p_tenant_id: 'tenant-1',
    p_delivery_note_id: 'note-1',
    p_void_reason: 'duplicate',
  });
});

test('createDeliveryNote serializes multiple mixed payments in exact PostgreSQL order', async () => {
  const client = createMockClient();
  await createDeliveryNote(client, 'tenant-1', {
    items: [{ productId: 'product-1', qty: 2 }],
    ivaRate: 16,
    payments: [
      { method: 'cash_usd', currency: 'USD', amountOriginal: 5 },
      { method: 'pago_movil', currency: 'BS', amountOriginal: 400, exchangeRateUsed: 50, referenceCode: 'PM-001' },
      { method: 'usdt', currency: 'USDT', amountOriginal: 10.2, referenceCode: 'TX-99' },
    ],
  });

  const rpcCalls = client.calls.filter((call) => call.kind === 'rpc');
  assert.equal(rpcCalls.length, 1);
  assert.deepEqual(rpcCalls[0], {
    kind: 'rpc',
    name: 'create_delivery_note',
    args: {
      p_tenant_id: 'tenant-1',
      p_iva_rate: 16,
      p_items: [{ product_id: 'product-1', qty: 2 }],
      p_payments: [
        { method: 'cash_usd', currency: 'USD', amount_original: 5 },
        {
          method: 'pago_movil',
          currency: 'BS',
          amount_original: 400,
          exchange_rate_used: 50,
          reference_code: 'PM-001',
        },
        { method: 'usdt', currency: 'USDT', amount_original: 10.2, reference_code: 'TX-99' },
      ],
    },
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
  await getTenantCustomerPurchaseSummaries(client, 'tenant-1');
  await getCustomerPurchaseSummary(client, 'tenant-1', 'customer-1');
  await getCustomerPurchaseHistory(client, 'tenant-1', 'customer-1');
  await getCustomerProductPurchaseSummary(client, 'tenant-1', 'customer-1');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map((call) => call.table), [
    'customers',
    'customers',
    'customer_purchase_summary',
    'customer_purchase_summary',
    'customer_purchase_history',
    'customer_product_purchase_summary',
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

test('GAP-06: cash session summary matches close_cash_register SQL across voided payments, change, partial/full refunds, and payment_kind', async () => {
  const sessionRow = {
    id: 'session-1',
    tenant_id: 'tenant-1',
    closed_at: null,
    opening_cash_usd: 100,
    opening_cash_bs: 1000,
    opening_rate_bcv_usd: 50, // = $20
  };
  const paymentRows = [
    // Venta completada: $20 en efectivo USD (con $2 de cambio USD) + Bs 400 pago móvil ($8)
    { id: 'p1', tenant_id: 'tenant-1', session_id: 'session-1', payment_kind: 'sale_payment', method: 'cash_usd', currency: 'USD', amount_original: 20, amount_usd_equivalent: 20, is_voided: false },
    { id: 'p2', tenant_id: 'tenant-1', session_id: 'session-1', payment_kind: 'sale_payment', method: 'pago_movil', currency: 'BS', amount_original: 400, amount_usd_equivalent: 8, is_voided: false },
    // Venta anulada posteriormente: sus pagos se conservan en caja (is_voided: true) y los egresos se descuentan solo vía delivery_note_refunds
    { id: 'p3', tenant_id: 'tenant-1', session_id: 'session-1', payment_kind: 'sale_payment', method: 'cash_bs', currency: 'BS', amount_original: 500, amount_usd_equivalent: 10, is_voided: true },
    { id: 'p4', tenant_id: 'tenant-1', session_id: 'session-1', payment_kind: 'sale_payment', method: 'usdt', currency: 'USDT', amount_original: 15, amount_usd_equivalent: 15, is_voided: true },
    // Pago no perteneciente a sale_payment debe excluirse igual que close_cash_register SQL
    { id: 'p5', tenant_id: 'tenant-1', session_id: 'session-1', payment_kind: 'customer_credit_payment', method: 'cash_usd', currency: 'USD', amount_original: 50, amount_usd_equivalent: 50, is_voided: false },
  ];
  const salesRows = [
    { id: 'n1', tenant_id: 'tenant-1', session_id: 'session-1', status: 'completed', change_currency: 'USD', change_amount_original: 2, change_usd: 2 },
    { id: 'n2', tenant_id: 'tenant-1', session_id: 'session-1', status: 'voided', change_currency: 'BS', change_amount_original: 50, change_usd: 1 },
  ];
  const refundRows = [
    // Reembolso parcial de cash_bs (Bs 200 = $4) y reembolso total de usdt ($15)
    { id: 'r1', tenant_id: 'tenant-1', session_id: 'session-1', method: 'cash_bs', currency: 'BS', amount_original: 200, amount_usd_equivalent: 4 },
    { id: 'r2', tenant_id: 'tenant-1', session_id: 'session-1', method: 'usdt', currency: 'USDT', amount_original: 15, amount_usd_equivalent: 15 },
  ];

  const client = createMockClient();
  client.from = (table) => {
    client.calls.push({ kind: 'from', table });
    const result =
      table === 'cash_register_sessions'
        ? [sessionRow]
        : table === 'payments'
          ? paymentRows
          : table === 'delivery_note_refunds'
            ? refundRows
            : table === 'delivery_notes'
              ? salesRows
              : [];
    const query = {
      select() { return query; }, eq() { return query; }, order() { return query; }, limit() { return query; },
      maybeSingle() { return Promise.resolve({ data: result[0] ?? null, error: null }); },
      then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
    };
    return query;
  };

  const summary = await getCashRegisterSessionSummary(client, 'tenant-1', 'session-1');
  assert.equal(summary.error, null);

  // Incluye pagos con is_voided = true, excluye customer_credit_payment
  assert.equal(summary.data.payments.length, 4);
  assert.deepEqual(summary.data.paymentsByMethodCurrency, [
    { method: 'cash_usd', currency: 'USD', amountOriginal: 20, amountUsdEquivalent: 20, count: 1 },
    { method: 'pago_movil', currency: 'BS', amountOriginal: 400, amountUsdEquivalent: 8, count: 1 },
    { method: 'cash_bs', currency: 'BS', amountOriginal: 500, amountUsdEquivalent: 10, count: 1 },
    { method: 'usdt', currency: 'USDT', amountOriginal: 15, amountUsdEquivalent: 15, count: 1 },
  ]);
  assert.deepEqual(summary.data.refundsByMethodCurrency, [
    { method: 'cash_bs', currency: 'BS', amountOriginal: 200, amountUsdEquivalent: 4, count: 1 },
    { method: 'usdt', currency: 'USDT', amountOriginal: 15, amountUsdEquivalent: 15, count: 1 },
  ]);
  assert.deepEqual(summary.data.changeDelivered, { usd: 2, bs: 50, totalUsdEquivalent: 3 });

  // Saldos esperados idénticos a close_cash_register SQL:
  // cash_usd = 100 + 20 - 2 - 0 = 118
  // cash_bs = 1000 + 500 - 50 - 200 = 1250
  // pago_movil_bs = 400 - 0 = 400
  // transfer_bs = 0 - 0 = 0
  // card_usd = 0 - 0 = 0
  // card_bs = 0 - 0 = 0
  // usdt = 15 - 15 = 0
  assert.deepEqual(summary.data.expectedSummary, {
    cash_usd: 118,
    cash_bs: 1250,
    pago_movil_bs: 400,
    transfer_bs: 0,
    card_usd: 0,
    card_bs: 0,
    usdt: 0,
  });

  // totalExpectedUsd = 100 + (1000/50=20) + (20+8+10+15=53) - (2+1=3) - (4+15=19) = 151.00
  assert.equal(summary.data.totalExpectedUsd, 151);
});

test('card payment & refund channels: card_usd and card_bs stay separated from physical cash in session summary', async () => {
  const sessionRow = {
    id: 'session-card',
    tenant_id: 'tenant-1',
    closed_at: null,
    opening_cash_usd: 40,
    opening_cash_bs: 500,
    opening_rate_bcv_usd: 50, // = $10
  };
  const paymentRows = [
    { id: 'p1', tenant_id: 'tenant-1', session_id: 'session-card', payment_kind: 'sale_payment', method: 'card', currency: 'USD', amount_original: 35, amount_usd_equivalent: 35, is_voided: false },
    { id: 'p2', tenant_id: 'tenant-1', session_id: 'session-card', payment_kind: 'sale_payment', method: 'card', currency: 'BS', amount_original: 1000, amount_usd_equivalent: 20, is_voided: false },
    { id: 'p3', tenant_id: 'tenant-1', session_id: 'session-card', payment_kind: 'sale_payment', method: 'cash_usd', currency: 'USD', amount_original: 15, amount_usd_equivalent: 15, is_voided: false },
  ];
  const refundRows = [
    { id: 'r1', tenant_id: 'tenant-1', session_id: 'session-card', method: 'card', currency: 'USD', amount_original: 5, amount_usd_equivalent: 5 },
    { id: 'r2', tenant_id: 'tenant-1', session_id: 'session-card', method: 'card', currency: 'BS', amount_original: 250, amount_usd_equivalent: 5 },
  ];

  const client = createMockClient();
  client.from = (table) => {
    const result =
      table === 'cash_register_sessions'
        ? [sessionRow]
        : table === 'payments'
          ? paymentRows
          : table === 'delivery_note_refunds'
            ? refundRows
            : [];
    const query = {
      select() { return query; }, eq() { return query; }, order() { return query; }, limit() { return query; },
      maybeSingle() { return Promise.resolve({ data: result[0] ?? null, error: null }); },
      then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
    };
    return query;
  };

  const summary = await getCashRegisterSessionSummary(client, 'tenant-1', 'session-card');
  assert.equal(summary.error, null);
  assert.deepEqual(summary.data.expectedSummary, {
    cash_usd: 55, // 40 apertura + 15 efectivo USD (NO incluye tarjeta USD)
    cash_bs: 500, // 500 apertura (NO incluye tarjeta BS)
    pago_movil_bs: 0,
    transfer_bs: 0,
    card_usd: 30, // 35 - 5 reembolso tarjeta USD
    card_bs: 750, // 1000 - 250 reembolso tarjeta BS
    usdt: 0,
  });
  // 40 + 10 + (35 + 20 + 15) - (5 + 5) = 110.00
  assert.equal(summary.data.totalExpectedUsd, 110);
});

test('platform admin and tenant subscription helpers invoke exact contracts', async () => {
  const client = createMockClient({ rpcResult: { data: true, error: null } });
  await isPlatformAdmin(client);
  await getTenantCurrentSubscription(client, 'tenant-1');
  await checkTenantFeature(client, 'tenant-1', 'pos');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc'), [
    { kind: 'rpc', name: 'is_platform_admin', args: undefined },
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
  await getPlatformPlanById(client, 'plan-1');
  await getPlatformBillingOptionById(client, 'opt-1');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'from').map(({ table }) => table), [
    'plans',
    'plan_billing_options',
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
  await getPlatformTenantById(client, 'tenant-1');
  await getPlatformTenantByProvisioningKey(client, 'op:req-12345678');
  await getPlatformUserMemberships(client, 'user-1');
  await getPlatformTenantSubscriptions(client, 'tenant-1');
  await createPlatformTenant(client, {
    name: 'Comercial Kora',
    ownerEmail: 'owner@kora.com',
    billingOptionId: 'opt-1',
    rif: 'J-12345678-9',
    defaultIva: 16,
    idempotencyKey: 'op:req-12345678',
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
    'tenants',
    'tenants',
    'tenant_memberships',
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
        p_idempotency_key: 'op:req-12345678',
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
      args: {
        p_tenant_id: 'tenant-1',
        p_billing_option_id: 'opt-2',
        p_notes: 'Upgrade',
        p_mode: 'scheduled',
      },
    },
    {
      kind: 'rpc',
      name: 'platform_set_subscription_status',
      args: { p_tenant_id: 'tenant-1', p_new_status: 'suspended', p_reason: 'Falta de pago' },
    },
  ]);
});

test('replacePlatformSubscription invoca la firma SQL de 4 parámetros con p_mode scheduled/immediate y rechaza modalidades inválidas', async () => {
  const client = createMockClient({ rpcResult: { data: 'sub-new', error: null } });

  await replacePlatformSubscription(client, {
    tenantId: 'tenant-1',
    billingOptionId: 'opt-pro',
    notes: 'Cambio inmediato',
    mode: 'immediate',
  });

  await replacePlatformSubscription(client, {
    tenantId: 'tenant-1',
    billingOptionId: 'opt-basic',
    mode: 'scheduled',
  });

  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc'), [
    {
      kind: 'rpc',
      name: 'platform_replace_subscription',
      args: {
        p_tenant_id: 'tenant-1',
        p_billing_option_id: 'opt-pro',
        p_notes: 'Cambio inmediato',
        p_mode: 'immediate',
      },
    },
    {
      kind: 'rpc',
      name: 'platform_replace_subscription',
      args: {
        p_tenant_id: 'tenant-1',
        p_billing_option_id: 'opt-basic',
        p_notes: null,
        p_mode: 'scheduled',
      },
    },
  ]);

  assert.throws(
    () =>
      replacePlatformSubscription(client, {
        tenantId: 'tenant-1',
        billingOptionId: 'opt-pro',
        // @ts-expect-error validación defensiva en tiempo de ejecución
        mode: 'instant',
      }),
    /Modalidad de cambio de suscripción inválida/
  );
});

test('GAP-01/02/03/04/07/08: new @kora/db wrappers invoke exact tenant-scoped tables and RPC contracts', async () => {
  const client = createMockClient({ rpcResult: { data: 'id-1', error: null } });

  await updateTenantSettings(client, 'tenant-1', { name: 'Kora Shop', rif: 'J-1', defaultIva: 16 });
  await getProductCategories(client, 'tenant-1');
  await createProductCategory(client, 'tenant-1', { name: 'Bebidas', description: 'Frías' });
  await updateProductCategory(client, 'tenant-1', { categoryId: 'cat-1', name: 'Bebidas y Jugos', description: null });
  await deleteProductCategory(client, 'tenant-1', 'cat-1');
  await getCommercialReport(client, 'tenant-1', { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z', topLimit: 5 });
  await setPlatformTenantActive(client, 'tenant-1', false, 'Mora');
  await getTenantInvitations(client, 'tenant-1');
  await createTenantInvitation(client, 'tenant-1', { email: 'user@kora.test', role: 'cajero', expiresInDays: 7, deliveryChannel: 'manual_code' });
  await inspectTenantInvitation(client, 'KORA-ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-6789', 'tenant-1', 'a'.repeat(64));
  await getMyInvitationActivationStatus(client, 'KORA-ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-6789', 'tenant-1');
  await revokeTenantInvitation(client, 'tenant-1', 'inv-1');
  await acceptTenantInvitation(client, 'tok'.repeat(22), { tenantId: 'tenant-1', activationMode: 'new_account', fullName: 'Ana Pérez' });
  await rejectTenantInvitation(client, 'inv-1');
  await updateMyProfile(client, 'Ana Pérez');

  assert.deepEqual(client.calls.filter((call) => call.kind === 'rpc'), [
    { kind: 'rpc', name: 'update_tenant_settings', args: { p_tenant_id: 'tenant-1', p_name: 'Kora Shop', p_rif: 'J-1', p_default_iva: 16 } },
    { kind: 'rpc', name: 'create_product_category', args: { p_tenant_id: 'tenant-1', p_name: 'Bebidas', p_description: 'Frías' } },
    { kind: 'rpc', name: 'update_product_category', args: { p_tenant_id: 'tenant-1', p_category_id: 'cat-1', p_name: 'Bebidas y Jugos', p_description: null } },
    { kind: 'rpc', name: 'delete_product_category', args: { p_tenant_id: 'tenant-1', p_category_id: 'cat-1' } },
    { kind: 'rpc', name: 'get_commercial_report', args: { p_tenant_id: 'tenant-1', p_from: '2026-12-01T00:00:00Z', p_to: '2026-12-02T00:00:00Z', p_top_limit: 5 } },
    { kind: 'rpc', name: 'platform_set_tenant_active', args: { p_tenant_id: 'tenant-1', p_is_active: false, p_reason: 'Mora' } },
    { kind: 'rpc', name: 'create_tenant_invitation', args: { p_tenant_id: 'tenant-1', p_email: 'user@kora.test', p_role: 'cajero', p_expires_in_days: 7, p_delivery_channel: 'manual_code' } },
    { kind: 'rpc', name: 'inspect_tenant_invitation', args: { p_code: 'KORA-ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-6789', p_tenant_id: 'tenant-1', p_client_key: 'a'.repeat(64) } },
    { kind: 'rpc', name: 'get_my_invitation_activation_status', args: { p_token: 'KORA-ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-6789', p_tenant_id: 'tenant-1' } },
    { kind: 'rpc', name: 'revoke_tenant_invitation', args: { p_tenant_id: 'tenant-1', p_invitation_id: 'inv-1' } },
    { kind: 'rpc', name: 'accept_tenant_invitation', args: { p_token: 'tok'.repeat(22), p_tenant_id: 'tenant-1', p_activation_mode: 'new_account', p_full_name: 'Ana Pérez' } },
    { kind: 'rpc', name: 'reject_tenant_invitation', args: { p_invitation_id: 'inv-1' } },
    { kind: 'rpc', name: 'update_my_profile', args: { p_full_name: 'Ana Pérez' } },
  ]);

  // Verificar getAuditLogs con filtros, orden estable y paginación en servidor
  const auditCalls = [];
  const auditClient = {
    from(table) {
      auditCalls.push({ kind: 'from', table });
      const q = {
        select(cols, opts) { auditCalls.push({ kind: 'select', cols, opts }); return q; },
        eq(c, v) { auditCalls.push({ kind: 'eq', c, v }); return q; },
        gte(c, v) { auditCalls.push({ kind: 'gte', c, v }); return q; },
        lt(c, v) { auditCalls.push({ kind: 'lt', c, v }); return q; },
        order(c, opts) { auditCalls.push({ kind: 'order', c, opts }); return q; },
        range(from, to) { auditCalls.push({ kind: 'range', from, to }); return Promise.resolve({ data: [{ id: 'a1' }], count: 30, error: null }); },
      };
      return q;
    },
  };
  const auditRes = await getAuditLogs(auditClient, 'tenant-1', {
    from: '2026-12-01T00:00:00Z',
    to: '2026-12-02T00:00:00Z',
    actorId: 'actor-1',
    action: 'sale.voided',
    page: 2,
    pageSize: 10,
  });
  assert.equal(auditRes.count, 30);
  assert.equal(auditRes.totalPages, 3);
  assert.equal(auditRes.hasPrevPage, true);
  assert.equal(auditRes.hasNextPage, true);
  assert.ok(auditCalls.some((c) => c.kind === 'eq' && c.c === 'tenant_id' && c.v === 'tenant-1'));
  assert.ok(auditCalls.some((c) => c.kind === 'order' && c.c === 'created_at'));
  assert.ok(auditCalls.some((c) => c.kind === 'order' && c.c === 'id'));
  assert.ok(auditCalls.some((c) => c.kind === 'range' && c.from === 10 && c.to === 19));
});

test('POST-01: getPlatformAuditLogs includes tenant-scoped entity events (tenant.activated/deactivated) when filtering by UUID tenantId while keeping global events separate and safe', async () => {
  const validTenantId = '11111111-1111-4111-8111-111111111111';
  const uuidClient = createMockClient();
  await getPlatformAuditLogs(uuidClient, { tenantId: validTenantId, limit: 25 });

  assert.ok(
    uuidClient.calls.some(
      (call) =>
        call.kind === 'or' &&
        call.value ===
          `tenant_id.eq.${validTenantId},and(entity_type.eq.tenant,entity_id.eq.${validTenantId})`
    )
  );
  assert.equal(uuidClient.calls.some((call) => call.kind === 'eq' && call.column === 'tenant_id'), false);

  // Sin filtro tenantId: consulta todos los eventos (globales y de negocios) sin cláusula or/eq(tenant_id)
  const globalClient = createMockClient();
  await getPlatformAuditLogs(globalClient, { limit: 25 });
  assert.equal(globalClient.calls.some((call) => call.kind === 'or'), false);
  assert.equal(globalClient.calls.some((call) => call.kind === 'eq' && call.column === 'tenant_id'), false);

  // Entrada no-UUID nunca se interpola en .or(...)
  const nonUuidClient = createMockClient();
  await getPlatformAuditLogs(nonUuidClient, { tenantId: 'not-a-uuid,evil()' });
  assert.equal(nonUuidClient.calls.some((call) => call.kind === 'or'), false);
  assert.ok(
    nonUuidClient.calls.some(
      (call) => call.kind === 'eq' && call.column === 'tenant_id' && call.value === 'not-a-uuid,evil()'
    )
  );
});

test('Generalización catálogo (db): getInventoryMovements y getProductsByIds seleccionan quantity_decimals del producto', async () => {
  const invClient = createMockClient();
  let capturedSelect = '';
  const origFrom = invClient.from;
  invClient.from = (table) => {
    const query = origFrom(table);
    const origSelect = query.select;
    query.select = (columns, ...rest) => {
      capturedSelect = String(columns ?? '');
      return origSelect.call(query, columns, ...rest);
    };
    query.in = () => query;
    return query;
  };

  await getInventoryMovements(invClient, 'tenant-1', { limit: 10 });
  assert.match(capturedSelect, /quantity_decimals/);
  assert.match(capturedSelect, /unit/);

  capturedSelect = '';
  await getProductsByIds(invClient, 'tenant-1', ['prod-1']);
  assert.match(capturedSelect, /quantity_decimals/);
});
