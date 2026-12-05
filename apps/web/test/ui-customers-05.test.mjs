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

const customerHelpers = await import('../src/app/(dashboard)/clientes/_lib/customer-helpers.ts');
const customerLookup = await import('../src/app/(dashboard)/ventas/_lib/customer-lookup.ts');
const customerActions = await import('../src/app/actions/customers.ts');

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const USER_CAJERO = { id: '33333333-3333-4333-8333-333333333333', email: 'cajero@kora.test' };
const USER_ALMACEN = { id: '44444444-4444-4444-8444-444444444444', email: 'almacen@kora.test' };

const CUSTOMERS_FILES = [
  'src/app/(dashboard)/clientes/page.tsx',
  'src/app/(dashboard)/clientes/loading.tsx',
  'src/app/(dashboard)/clientes/error.tsx',
  'src/app/(dashboard)/clientes/[id]/page.tsx',
  'src/app/(dashboard)/clientes/[id]/loading.tsx',
  'src/app/(dashboard)/clientes/[id]/error.tsx',
  'src/app/(dashboard)/clientes/_components/CustomersWorkspace.tsx',
  'src/app/(dashboard)/clientes/_components/CustomerFormModal.tsx',
  'src/app/(dashboard)/clientes/_components/CustomerDetailView.tsx',
];

const SAMPLE_CUSTOMERS = [
  {
    id: 'c1',
    tenant_id: TENANT_ID,
    name: 'María José Pérez',
    document_id: 'V-12345678',
    phone: '0414-5551234',
    email: 'maria.perez@correo.com',
    address: 'Chacao, Caracas',
    notes: 'Cliente frecuente',
    is_active: true,
    credit_balance_usd: 0,
    credit_limit_usd: 0,
    overpayment_balance_usd: 0,
    created_at: '2026-11-28T10:00:00Z',
    updated_at: '2026-11-28T10:00:00Z',
  },
  {
    id: 'c2',
    tenant_id: TENANT_ID,
    name: 'Inversiones El Valle C.A.',
    document_id: 'J-40123456-7',
    phone: '0212-9998877',
    email: 'compras@elvalle.ve',
    address: 'Altamira',
    notes: null,
    is_active: true,
    credit_balance_usd: 0,
    credit_limit_usd: 0,
    overpayment_balance_usd: 0,
    created_at: '2026-08-10T10:00:00Z',
    updated_at: '2026-08-10T10:00:00Z',
  },
  {
    id: 'c3',
    tenant_id: TENANT_ID,
    name: 'Carlos Ramírez',
    document_id: 'E-81223344',
    phone: null,
    email: null,
    address: null,
    notes: null,
    is_active: false,
    credit_balance_usd: 0,
    credit_limit_usd: 0,
    overpayment_balance_usd: 0,
    created_at: '2026-07-01T10:00:00Z',
    updated_at: '2026-07-01T10:00:00Z',
  },
];

const SAMPLE_SUMMARIES = [
  {
    customer_id: 'c1',
    tenant_id: TENANT_ID,
    customer_name: 'María José Pérez',
    document_id: 'V-12345678',
    is_active: true,
    customer_since: '2026-11-28T10:00:00Z',
    completed_purchases: 4,
    voided_purchases: 0,
    total_spent_usd: 120.5,
    voided_sales_total_usd: 0,
    total_refunded_usd: 0,
    average_ticket_usd: 30.13,
    first_purchase_at: '2026-11-28T12:00:00Z',
    last_purchase_at: '2026-12-02T15:00:00Z',
  },
  {
    customer_id: 'c2',
    tenant_id: TENANT_ID,
    customer_name: 'Inversiones El Valle C.A.',
    document_id: 'J-40123456-7',
    is_active: true,
    customer_since: '2026-08-10T10:00:00Z',
    completed_purchases: 1,
    voided_purchases: 1,
    total_spent_usd: 450,
    voided_sales_total_usd: 50,
    total_refunded_usd: 0,
    average_ticket_usd: 450,
    first_purchase_at: '2026-09-01T10:00:00Z',
    last_purchase_at: '2026-09-01T10:00:00Z',
  },
];

function buildFormData(entries) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    fd.append(key, String(value));
  }
  return fd;
}

test('CLI05-01: computeCustomerMetrics calcula indicadores reales desde clientes y customer_purchase_summary', () => {
  const summaryMap = customerHelpers.buildCustomerSummaryMap(SAMPLE_SUMMARIES);
  const now = new Date('2026-12-03T18:00:00Z');
  const metrics = customerHelpers.computeCustomerMetrics(SAMPLE_CUSTOMERS, summaryMap, now);

  assert.equal(metrics.totalCustomers, 3);
  assert.equal(metrics.activeCustomers, 2);
  assert.equal(metrics.inactiveCustomers, 1);
  assert.equal(metrics.recentCustomersCount, 1);
  assert.equal(metrics.customersWithActivityCount, 2);
  assert.equal(metrics.totalHistoricalRevenueUsd, 570.5);
});

test('CLI05-02: filterAndSortCustomers soporta búsqueda por nombre sin acentos, documento, teléfono, correo, filtros y orden', () => {
  const summaryMap = customerHelpers.buildCustomerSummaryMap(SAMPLE_SUMMARIES);
  const now = new Date('2026-12-03T18:00:00Z');

  // Búsqueda sin acentos por nombre
  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, { query: 'maria jose', now }).map((c) => c.id),
    ['c1']
  );

  // Búsqueda por documento sin guiones
  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, { query: 'J401234567', now }).map((c) => c.id),
    ['c2']
  );

  // Búsqueda por teléfono
  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, { query: '0414555', now }).map((c) => c.id),
    ['c1']
  );

  // Búsqueda por correo electrónico
  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, { query: 'elvalle.ve', now }).map((c) => c.id),
    ['c2']
  );

  // Filtro por actividad y estado
  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, {
      activity: 'without_purchases',
      now,
    }).map((c) => c.id),
    ['c3']
  );

  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, {
      activity: 'recent_30d',
      now,
    }).map((c) => c.id),
    ['c1']
  );

  // Ordenamiento por mayor monto
  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, {
      status: 'active',
      sort: 'spent_desc',
      now,
    }).map((c) => c.id),
    ['c2', 'c1']
  );

  // Ordenamiento por más compras
  assert.deepEqual(
    customerHelpers.filterAndSortCustomers(SAMPLE_CUSTOMERS, summaryMap, {
      status: 'active',
      sort: 'purchases_desc',
      now,
    }).map((c) => c.id),
    ['c1', 'c2']
  );
});

test('CLI05-03: validación de documentos, normalización por prefijo, correo y detección de duplicados', () => {
  assert.deepEqual(customerHelpers.parseDocumentIdParts('V-12345678'), {
    type: 'V',
    number: '12345678',
  });
  assert.deepEqual(customerHelpers.parseDocumentIdParts('J-40123456-7'), {
    type: 'J',
    number: '40123456-7',
  });
  assert.deepEqual(customerHelpers.parseDocumentIdParts('EXT-9900'), {
    type: 'OTHER',
    number: 'EXT-9900',
  });

  // Normalización evitando prefijo duplicado
  assert.equal(customerHelpers.composeDocumentId('V', 'V-12.345.678'), 'V-12345678');
  assert.equal(customerHelpers.composeDocumentId('J', '40123456-7'), 'J-40123456-7');
  assert.equal(customerHelpers.composeDocumentId('V', ''), '');

  // Validaciones de documento
  assert.deepEqual(customerHelpers.validateCustomerDocument('V', '12345678'), {
    ok: true,
    formatted: 'V-12345678',
  });
  assert.equal(customerHelpers.validateCustomerDocument('V', '12').ok, false);
  assert.equal(customerHelpers.validateCustomerDocument('J', 'abc').ok, false);
  assert.deepEqual(customerHelpers.validateCustomerDocument('V', ''), {
    ok: true,
    formatted: '',
  });

  // Validación de correo
  assert.equal(customerHelpers.validateCustomerEmail('').ok, true);
  assert.equal(customerHelpers.validateCustomerEmail('cliente@dominio.com').ok, true);
  assert.equal(customerHelpers.validateCustomerEmail('correo-invalido').ok, false);

  // Detección de duplicados (excluyendo el cliente en edición)
  const dup = customerHelpers.findDuplicateCustomerByDocument(SAMPLE_CUSTOMERS, 'v-12.345.678');
  assert.equal(dup?.id, 'c1');
  const selfEdit = customerHelpers.findDuplicateCustomerByDocument(
    SAMPLE_CUSTOMERS,
    'V-12345678',
    'c1'
  );
  assert.equal(selfEdit, null);
});

test('CLI05-04: createCustomerAction, updateCustomerAction y setCustomerActiveAction validan entradas y ejecutan RPCs reales', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_ID });
  const mock = createMockSupabase({
    user: USER_CAJERO,
    membershipByTenant: {
      [TENANT_ID]: {
        role: 'cajero',
        is_active: true,
        tenants: { id: TENANT_ID, name: 'Kora Market', is_active: true, default_iva: 16 },
      },
    },
    subscriptionByTenant: {
      [TENANT_ID]: {
        status: 'active',
        is_current: true,
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: '2027-01-01T00:00:00Z',
        features_snapshot: { customers: true, sales: true },
      },
    },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      create_customer: { data: CUSTOMER_ID, error: null },
      update_customer: { data: CUSTOMER_ID, error: null },
      set_customer_active: { data: CUSTOMER_ID, error: null },
    },
  });
  testState.supabaseClient = mock;

  // Correo inválido rechazado antes del RPC
  const badEmailRes = await customerActions.createCustomerAction(
    null,
    buildFormData({ name: 'Ana Gómez', email: 'no-es-correo' })
  );
  assert.match(badEmailRes.error ?? '', /correo/i);
  assert.equal(mock.rpcCalls.filter((c) => c.fn === 'create_customer').length, 0);

  // Creación completa
  const createRes = await customerActions.createCustomerAction(
    null,
    buildFormData({
      name: 'Ana Gómez',
      document_id: 'V-19876543',
      phone: '0412-1112233',
      email: 'ana@kora.ve',
      address: 'Valencia',
      notes: 'Entrega en tienda',
    })
  );
  assert.equal(createRes.success, true);
  assert.equal(createRes.customer?.id, CUSTOMER_ID);
  assert.equal(createRes.customer?.email, 'ana@kora.ve');

  // Edición completa
  const editRes = await customerActions.updateCustomerAction(
    null,
    buildFormData({
      customer_id: CUSTOMER_ID,
      name: 'Ana Gómez Actualizada',
      document_id: 'V-19876543',
      phone: '0412-9990000',
      email: 'ana.nueva@kora.ve',
      address: 'Caracas',
      notes: 'Actualizado',
    })
  );
  assert.equal(editRes.success, true);
  const updateCall = mock.rpcCalls.find((c) => c.fn === 'update_customer');
  assert.ok(updateCall);
  assert.equal(updateCall.args.p_customer_id, CUSTOMER_ID);
  assert.equal(updateCall.args.p_email, 'ana.nueva@kora.ve');

  // Cambio de estado activo/inactivo
  const toggleRes = await customerActions.setCustomerActiveAction(
    null,
    buildFormData({ customer_id: CUSTOMER_ID, is_active: 'false' })
  );
  assert.equal(toggleRes.success, true);
  const toggleCall = mock.rpcCalls.find((c) => c.fn === 'set_customer_active');
  assert.ok(toggleCall);
  assert.equal(toggleCall.args.p_is_active, false);
});

test('CLI05-05: respeta permisos (almacen bloqueado), entitlement customers=false y mapea duplicado 23505', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_ID });

  // 1. Entitlement customers=false bloquea la operación
  assert.equal(customerHelpers.isCustomersFeatureEnabled({ customers: false }), false);
  assert.equal(customerHelpers.isCustomersFeatureEnabled({ customers: true }), true);

  const noFeatureMock = createMockSupabase({
    user: USER_CAJERO,
    membershipByTenant: {
      [TENANT_ID]: {
        role: 'cajero',
        is_active: true,
        tenants: { id: TENANT_ID, name: 'Kora Market', is_active: true, default_iva: 16 },
      },
    },
    subscriptionByTenant: {
      [TENANT_ID]: {
        status: 'active',
        is_current: true,
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: '2027-01-01T00:00:00Z',
        features_snapshot: { customers: false },
      },
    },
    rpcResponses: {
      tenant_has_feature: { data: false, error: null },
    },
  });
  testState.supabaseClient = noFeatureMock;

  const blockedFeatureRes = await customerActions.updateCustomerAction(
    null,
    buildFormData({ customer_id: CUSTOMER_ID, name: 'Sin Plan' })
  );
  assert.equal(blockedFeatureRes.success, undefined);
  assert.match(blockedFeatureRes.error ?? '', /no está habilitada|plan/i);
  assert.equal(noFeatureMock.rpcCalls.filter((c) => c.fn === 'update_customer').length, 0);

  // 2. Rol almacen bloqueado
  const almacenMock = createMockSupabase({
    user: USER_ALMACEN,
    membershipByTenant: {
      [TENANT_ID]: {
        role: 'almacen',
        is_active: true,
        tenants: { id: TENANT_ID, name: 'Kora Market', is_active: true, default_iva: 16 },
      },
    },
    subscriptionByTenant: {
      [TENANT_ID]: {
        status: 'active',
        is_current: true,
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: '2027-01-01T00:00:00Z',
        features_snapshot: { customers: true },
      },
    },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
    },
  });
  testState.supabaseClient = almacenMock;

  const blockedRoleRes = await customerActions.setCustomerActiveAction(
    null,
    buildFormData({ customer_id: CUSTOMER_ID, is_active: 'false' })
  );
  assert.equal(blockedRoleRes.success, undefined);
  assert.match(blockedRoleRes.error ?? '', /permisos/i);

  // 3. Error de documento duplicado (23505) mapeado limpiamente
  const dupMock = createMockSupabase({
    user: USER_CAJERO,
    membershipByTenant: {
      [TENANT_ID]: {
        role: 'cajero',
        is_active: true,
        tenants: { id: TENANT_ID, name: 'Kora Market', is_active: true, default_iva: 16 },
      },
    },
    subscriptionByTenant: {
      [TENANT_ID]: {
        status: 'active',
        is_current: true,
        starts_at: '2026-01-01T00:00:00Z',
        expires_at: '2027-01-01T00:00:00Z',
        features_snapshot: { customers: true },
      },
    },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      update_customer: {
        data: null,
        error: {
          code: '23505',
          message: 'duplicate key value violates unique constraint "uq_customers_tenant_document"',
          details: 'uq_customers_tenant_document',
        },
      },
    },
  });
  testState.supabaseClient = dupMock;

  const dupRes = await customerActions.updateCustomerAction(
    null,
    buildFormData({ customer_id: CUSTOMER_ID, name: 'Duplicado', document_id: 'V-12345678' })
  );
  assert.equal(dupRes.success, undefined);
  assert.match(dupRes.error ?? '', /documento|existe/i);
});

test('CLI05-06: integración rápida de Ventas encuentra clientes por documento, nombre, teléfono y correo y detecta duplicados en registro rápido', () => {
  const byEmail = customerLookup.searchPosCustomers(SAMPLE_CUSTOMERS, 'maria.perez@correo.com');
  assert.equal(byEmail.mode, 'matches');
  assert.deepEqual(byEmail.matches.map((c) => c.id), ['c1']);

  const byExactDoc = customerLookup.searchPosCustomers(SAMPLE_CUSTOMERS, 'v12345678');
  assert.equal(byExactDoc.mode, 'exact_document');
  assert.equal(byExactDoc.exactMatch?.id, 'c1');

  const pickerSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/ventas/_components/PosCustomerPicker.tsx'),
    'utf8'
  );
  assert.match(pickerSrc, /existingByDoc/);
  assert.match(pickerSrc, /Usar existente/);
  assert.match(pickerSrc, /submittingRef/);
});

test('CLI05-07: módulo Clientes cumple Design System Kora (sin alert/confirm, sin legacy colors, Tailwind v4 canónico y estados completos)', () => {
  for (const relPath of CUSTOMERS_FILES) {
    const abs = resolve(process.cwd(), relPath);
    const source = readFileSync(abs, 'utf8');

    assert.equal(
      /window\.(confirm|alert|prompt)\s*\(|Swal\./i.test(source),
      false,
      `${relPath} no debe usar alert, confirm ni SweetAlert2`
    );
    assert.equal(
      /\[var\(--/.test(source),
      false,
      `${relPath} debe usar sintaxis canónica Tailwind v4`
    );
    assert.equal(
      /\b(?:bg|text|border)-(?:slate|emerald|amber|red|rose|zinc|gray)-\d{2,3}\b/.test(source),
      false,
      `${relPath} no debe usar colores hardcoded legacy`
    );
    assert.equal(
      /text-\[10px\]/.test(source),
      false,
      `${relPath} no debe usar tipografía menor a 11px`
    );
  }

  const formModalSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/clientes/_components/CustomerFormModal.tsx'),
    'utf8'
  );
  assert.match(formModalSrc, /submittingRef/);
  assert.match(formModalSrc, /<Dialog/);
  assert.match(formModalSrc, /notify\.(success|error)/);

  const workspaceSrc = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/clientes/_components/CustomersWorkspace.tsx'),
    'utf8'
  );
  assert.match(workspaceSrc, /<DropdownMenu/);
  assert.match(workspaceSrc, /<ConfirmDialog/);
  assert.match(workspaceSrc, /<EmptyState/);
});
