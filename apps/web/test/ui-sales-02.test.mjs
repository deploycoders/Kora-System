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

const salesHelpers = await import('../src/app/(dashboard)/ventas/_lib/sales-helpers.ts');
const customerLookup = await import('../src/app/(dashboard)/ventas/_lib/customer-lookup.ts');
const customerActions = await import('../src/app/actions/customers.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const USER_CAJERO = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'cajero@kora.test', user_metadata: {} };
const USER_ALMACEN = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', email: 'almacen@kora.test', user_metadata: {} };
const CREATED_CUSTOMER_ID = '77777777-7777-4777-8777-777777777771';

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
      name: 'Negocio A',
      rif: 'J-12345678',
      default_iva: 0,
      is_active: true,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  };
}

function makeSub(tenantId, customersEnabled) {
  return {
    id: `sub-${tenantId}`,
    tenant_id: tenantId,
    status: 'active',
    is_current: true,
    expires_at: '2099-01-01T00:00:00Z',
    features_snapshot: { sales: true, customers: customersEnabled },
  };
}

test('UI02-01: búsqueda de catálogo POS ignora acentos, mayúsculas y excluye productos inactivos', () => {
  const products = [
    {
      id: 'p1',
      tenant_id: 't1',
      name: 'Café Molido Premium 250g',
      sku: 'CAF-250',
      unit: 'und',
      price_usd: 6,
      cost_usd: 3,
      stock_qty: 1,
      min_stock_alert: 5,
      quantity_decimals: 0,
      is_active: true,
      category_id: 'cat-1',
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    },
    {
      id: 'p2',
      tenant_id: 't1',
      name: 'Café Descontinuado',
      sku: 'CAF-OLD',
      unit: 'und',
      price_usd: 4,
      cost_usd: 2,
      stock_qty: 10,
      min_stock_alert: 2,
      quantity_decimals: 0,
      is_active: false,
      category_id: 'cat-1',
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    },
    {
      id: 'p3',
      tenant_id: 't1',
      name: 'Agua Mineral 500ml',
      sku: 'AGU-500',
      unit: 'und',
      price_usd: 2.5,
      cost_usd: 1,
      stock_qty: 0,
      min_stock_alert: 5,
      quantity_decimals: 0,
      is_active: true,
      category_id: null,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    },
  ];

  const cafeResults = salesHelpers.filterPosCatalogProducts(products, 'cafe', 'all');
  assert.deepEqual(cafeResults.map((p) => p.id), ['p1']);

  const skuResults = salesHelpers.filterPosCatalogProducts(products, 'agu-500', 'all');
  assert.deepEqual(skuResults.map((p) => p.id), ['p3']);

  const allActive = salesHelpers.filterPosCatalogProducts(products, '', 'all');
  assert.deepEqual(allActive.map((p) => p.id), ['p1', 'p3']);

  const uncategorized = salesHelpers.filterPosCatalogProducts(products, '', 'uncategorized');
  assert.deepEqual(uncategorized.map((p) => p.id), ['p3']);
});

test('UI02-02: búsqueda y filtros del historial de notas soportan acentos (maria -> María), estado, periodo y cliente', () => {
  const notes = [
    {
      id: 'n1',
      tenant_id: 't1',
      correlative_number: 12,
      created_at: '2026-12-03T14:00:00Z',
      status: 'completed',
      total_usd: 25,
      paid_usd: 25,
      subtotal_usd: 25,
      iva_rate: 0,
      iva_usd: 0,
      change_usd: 0,
      change_amount_original: 0,
      change_currency: null,
      change_exchange_rate_used: null,
      credit_added_usd: 0,
      overpayment_added_usd: 0,
      customer_id: 'c1',
      created_by: 'u1',
      session_id: 's1',
      rate_bcv_usd: 50,
      rate_euro: null,
      rate_usdt: null,
      notes: 'Entrega rápida',
      void_reason: null,
      voided_at: null,
      voided_by: null,
      customers: { id: 'c1', name: 'María José Pérez', document_id: 'V-12345678' },
    },
    {
      id: 'n2',
      tenant_id: 't1',
      correlative_number: 11,
      created_at: '2026-11-10T14:00:00Z',
      status: 'voided',
      total_usd: 10,
      paid_usd: 10,
      subtotal_usd: 10,
      iva_rate: 0,
      iva_usd: 0,
      change_usd: 0,
      change_amount_original: 0,
      change_currency: null,
      change_exchange_rate_used: null,
      credit_added_usd: 0,
      overpayment_added_usd: 0,
      customer_id: null,
      created_by: 'u1',
      session_id: 's1',
      rate_bcv_usd: 50,
      rate_euro: null,
      rate_usdt: null,
      notes: null,
      void_reason: 'Error de cobro',
      voided_at: '2026-11-10T15:00:00Z',
      voided_by: 'u1',
      customers: null,
    },
  ];

  const now = new Date('2026-12-03T16:00:00Z');

  const byName = salesHelpers.filterDeliveryNotesList(notes, {
    query: 'maria jose',
    status: 'all',
    period: 'all',
    customerId: 'all',
    now,
  });
  assert.deepEqual(byName.map((n) => n.id), ['n1']);

  const byRef = salesHelpers.filterDeliveryNotesList(notes, {
    query: '#11',
    status: 'all',
    period: 'all',
    customerId: 'all',
    now,
  });
  assert.deepEqual(byRef.map((n) => n.id), ['n2']);

  const todayOnly = salesHelpers.filterDeliveryNotesList(notes, {
    query: '',
    status: 'completed',
    period: 'today',
    customerId: 'all',
    now,
  });
  assert.deepEqual(todayOnly.map((n) => n.id), ['n1']);

  const metrics = salesHelpers.computeSalesListMetrics(notes, now);
  assert.equal(metrics.todayCount, 1);
  assert.equal(metrics.todayTotalUsd, 25);
  assert.equal(metrics.completedCount, 1);
  assert.equal(metrics.voidedCount, 1);
});

test('UI02-03: stepper de cantidad respeta quantity_decimals y cálculo de saldo faltante convierte correctamente', () => {
  assert.equal(salesHelpers.stepProductQuantity('1', 1, 0), '2');
  assert.equal(salesHelpers.stepProductQuantity('1.5', 0.5, 2), '2');
  assert.equal(salesHelpers.stepProductQuantity('0.25', 0.25, 2), '0.5');
  assert.equal(salesHelpers.stepProductQuantity('1', -2, 0), '0');

  assert.equal(salesHelpers.computeRemainingForPaymentMethod(11, 'cash_usd', '1'), '11.00');
  assert.equal(salesHelpers.computeRemainingForPaymentMethod(11, 'pago_movil', '50'), '550.00');
  assert.equal(salesHelpers.computeRemainingForPaymentMethod(11, 'pago_movil', ''), '');
});

test('UI02-04: búsqueda de clientes prioriza cédula/RIF exacto, evita auto-selección ambigua y permite nombre/teléfono', () => {
  const customers = [
    {
      id: 'c1',
      name: 'María José González',
      document_id: 'V-12345678',
      phone: '0414-5551234',
      address: 'Chacao, Caracas',
      email: null,
      is_active: true,
    },
    {
      id: 'c2',
      name: 'Comercial La Palma C.A.',
      document_id: 'J-40123456-7',
      phone: '0212-9998877',
      address: 'Altamira',
      email: null,
      is_active: true,
    },
    {
      id: 'c3',
      name: 'Extranjero Homónimo',
      document_id: 'E-22223333',
      phone: null,
      address: null,
      email: null,
      is_active: true,
    },
    {
      id: 'c4',
      name: 'Venezolano Mismo Número',
      document_id: 'V-22223333',
      phone: null,
      address: null,
      email: null,
      is_active: true,
    },
    {
      id: 'c5',
      name: 'Cliente Inactivo',
      document_id: 'V-99999999',
      phone: null,
      address: null,
      email: null,
      is_active: false,
    },
  ];

  // Exacto por cédula normalizando espacios, puntos y minúsculas
  const exactV = customerLookup.searchPosCustomers(customers, 'v-12.345.678');
  assert.equal(exactV.mode, 'exact_document');
  assert.equal(exactV.exactMatch?.id, 'c1');

  // Exacto por RIF sin guiones
  const exactRif = customerLookup.searchPosCustomers(customers, 'j401234567');
  assert.equal(exactRif.mode, 'exact_document');
  assert.equal(exactRif.exactMatch?.id, 'c2');

  // Solo dígitos cuando hay un único cliente -> match exacto
  const exactDigitsUnique = customerLookup.searchPosCustomers(customers, '12345678');
  assert.equal(exactDigitsUnique.mode, 'exact_document');
  assert.equal(exactDigitsUnique.exactMatch?.id, 'c1');

  // Solo dígitos cuando hay DOS clientes (V-22223333 y E-22223333) -> NO auto-selecciona!
  const ambiguousDigits = customerLookup.searchPosCustomers(customers, '22223333');
  assert.equal(ambiguousDigits.mode, 'matches');
  assert.equal(ambiguousDigits.exactMatch, null);
  assert.equal(ambiguousDigits.matches.length, 2);

  // Alternativa por nombre sin acentos -> lista explícita (no auto-selecciona)
  const byName = customerLookup.searchPosCustomers(customers, 'maria jose');
  assert.equal(byName.mode, 'matches');
  assert.equal(byName.exactMatch, null);
  assert.deepEqual(byName.matches.map((c) => c.id), ['c1']);

  // Alternativa por teléfono (columna real `phone`)
  const byPhone = customerLookup.searchPosCustomers(customers, '04145551234');
  assert.equal(byPhone.mode, 'matches');
  assert.deepEqual(byPhone.matches.map((c) => c.id), ['c1']);

  // Documento no encontrado (ni clientes inactivos) -> prepara draft preservando el documento
  const notFound = customerLookup.searchPosCustomers(customers, 'v 29.888.777');
  assert.equal(notFound.mode, 'not_found');
  assert.equal(notFound.queryIsDocument, true);
  assert.equal(notFound.formattedDocumentDraft, 'V-29888777');

  const inactiveIgnored = customerLookup.searchPosCustomers(customers, 'V-99999999');
  assert.equal(inactiveIgnored.mode, 'not_found');
});

test('UI02-05: createCustomerAction devuelve el ID y ficha real del servidor, respeta opcionales y mapea duplicados (23505)', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const rpcCalls = [];
  testState.supabaseClient = createMockSupabase({
    user: USER_CAJERO,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_CAJERO.id, 'cajero') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A, true) },
    rpcResponses: {
      tenant_has_feature: ({ p_feature_key }) => ({ data: p_feature_key === 'customers', error: null }),
      create_customer: (args) => {
        rpcCalls.push(args);
        if (args.p_document_id === 'V-12345678') {
          return {
            data: null,
            error: {
              code: '23505',
              message: 'Ya existe un cliente con ese documento en este negocio',
              details: 'uq_customers_tenant_document',
            },
          };
        }
        return { data: CREATED_CUSTOMER_ID, error: null };
      },
    },
  });

  // Registro rápido con documento y nombre (teléfono y dirección opcionales)
  const okRes = await customerActions.createCustomerAction(
    null,
    form({ name: 'Pedro Medina', document_id: 'V-29888777', phone: '', address: '' })
  );
  assert.equal(okRes.success, true);
  assert.equal(okRes.customer?.id, CREATED_CUSTOMER_ID);
  assert.equal(okRes.customer?.name, 'Pedro Medina');
  assert.equal(okRes.customer?.document_id, 'V-29888777');
  assert.equal(okRes.customer?.phone, null);
  assert.equal(okRes.customer?.address, null);
  assert.equal(rpcCalls[0].p_tenant_id, TENANT_A);

  // Documento duplicado -> error claro sin romper contrato
  const dupRes = await customerActions.createCustomerAction(
    null,
    form({ name: 'Otro Cliente', document_id: 'V-12345678' })
  );
  assert.equal(dupRes.success, undefined);
  assert.match(dupRes.error ?? '', /Ya existe un cliente con ese documento/i);
});

test('UI02-06: createCustomerAction respeta entitlement customers=false y permisos RBAC (almacen bloqueado)', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // Plan sin módulo de clientes
  let rpcCalled = false;
  testState.supabaseClient = createMockSupabase({
    user: USER_CAJERO,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_CAJERO.id, 'cajero') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A, false) },
    rpcResponses: {
      tenant_has_feature: () => ({ data: false, error: null }),
      create_customer: () => {
        rpcCalled = true;
        return { data: CREATED_CUSTOMER_ID, error: null };
      },
    },
  });
  const blockedPlan = await customerActions.createCustomerAction(
    null,
    form({ name: 'Cliente Bloqueado', document_id: 'V-11112222' })
  );
  assert.match(blockedPlan.error ?? '', /no está habilitada en el plan actual/i);
  assert.equal(rpcCalled, false);

  // Rol almacen sin permiso para crear clientes
  testState.supabaseClient = createMockSupabase({
    user: USER_ALMACEN,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_ALMACEN.id, 'almacen') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A, true) },
    rpcResponses: {
      tenant_has_feature: () => ({ data: true, error: null }),
      create_customer: () => {
        rpcCalled = true;
        return { data: CREATED_CUSTOMER_ID, error: null };
      },
    },
  });
  const blockedRole = await customerActions.createCustomerAction(
    null,
    form({ name: 'Cliente Sin Rol', document_id: 'V-11113333' })
  );
  assert.match(blockedRole.error ?? '', /No tienes permisos para realizar esta operación/i);
  assert.equal(rpcCalled, false);
});

test('UI02-07: PosCustomerPicker evita doble envío, preserva el documento buscado y permite venta sin cliente', () => {
  const pickerSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/ventas/_components/PosCustomerPicker.tsx'),
    'utf8'
  );
  assert.match(pickerSrc, /submittingRef\.current/);
  assert.match(pickerSrc, /Consumidor ocasional/);
  assert.match(pickerSrc, /formatDocumentIdForStorage/);
  assert.match(pickerSrc, /Registrar nuevo cliente/);
});
