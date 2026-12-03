import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockSupabase, installWebTestHooks, testState } from './_harness.mjs';

installWebTestHooks();

const platformActions = await import('../src/app/actions/platform.ts');
const plansRoute = await import('../src/app/api/platform/plans/route.ts');
const billingOptionsRoute = await import('../src/app/api/platform/billing-options/route.ts');
const {
  ALL_ENABLED_PLAN_FEATURES,
  BILLING_PERIOD_CATALOG,
  CANONICAL_PLAN_FEATURE_KEYS,
  PLAN_FEATURE_CATALOG,
  POS_BASIC_PLAN_FEATURES,
  SUPPORTED_BILLING_CURRENCIES,
  computePlanConfigurationWarnings,
  extractCanonicalPlanFeatures,
  getActiveSelectablePlans,
  getRegisteredPeriodsForPlan,
  summarizePlanFeatures,
} = await import('@kora/domain');

const ADMIN_USER = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'admin@kora.test',
  user_metadata: {},
};

const ACTIVE_PLAN_ID = '11111111-1111-4111-8111-111111111111';
const INACTIVE_PLAN_ID = '22222222-2222-4222-8222-222222222222';
const MISSING_PLAN_ID = '33333333-3333-4333-8333-333333333333';
const OPTION_ID = '44444444-4444-4444-8444-444444444444';

function buildFormData(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    fd.append(k, String(v));
  }
  return fd;
}

test('Fase 3.23: catálogo canónico expone exactamente las 7 claves PostgreSQL e identifica proveedores sin pantalla dedicada', () => {
  assert.deepEqual(CANONICAL_PLAN_FEATURE_KEYS, [
    'sales',
    'inventory',
    'cash_register',
    'exchange_rates',
    'customers',
    'team',
    'suppliers',
  ]);
  assert.equal(PLAN_FEATURE_CATALOG.length, 7);

  const suppliersItem = PLAN_FEATURE_CATALOG.find((item) => item.key === 'suppliers');
  assert.ok(suppliersItem);
  assert.equal(suppliersItem.hasDedicatedScreen, false);
  assert.equal(suppliersItem.integrationStatus, 'backend_only');
});

test('Fase 3.23: createPlatformPlanAction serializa las 7 funcionalidades como booleanos JSON reales y rechaza JSON manual o claves arbitrarias', async () => {
  const mock = createMockSupabase({ user: ADMIN_USER, isPlatformAdmin: true });
  testState.supabaseClient = mock;

  const createFd = buildFormData({
    code: 'Comercial_Basico',
    name: 'Plan Comercial Básico',
    description: 'Operación comercial POS para comercios',
    max_users: '3',
    feature_sales: 'true',
    feature_inventory: 'true',
    feature_cash_register: 'true',
    feature_exchange_rates: 'true',
    feature_customers: 'true',
    feature_team: 'true',
    // feature_suppliers omitida (casilla desmarcada)
  });

  const res = await platformActions.createPlatformPlanAction(null, createFd);
  assert.equal(res.success, true);

  const rpcCall = mock.rpcCalls.find((call) => call.fn === 'platform_create_plan');
  assert.ok(rpcCall);
  assert.equal(rpcCall.args.p_code, 'comercial_basico');
  assert.equal(rpcCall.args.p_max_users, 3);
  assert.deepEqual(rpcCall.args.p_features, {
    sales: true,
    inventory: true,
    cash_register: true,
    exchange_rates: true,
    customers: true,
    team: true,
    suppliers: false,
  });

  // Verificar que todos los valores sean estrictamente booleanos (nunca strings "true"/"false")
  for (const key of CANONICAL_PLAN_FEATURE_KEYS) {
    assert.equal(typeof rpcCall.args.p_features[key], 'boolean');
  }

  // Rechaza envío de campo manual `features` JSON desde el navegador
  const rawJsonFd = buildFormData({
    code: 'hack_plan',
    name: 'Plan Hack',
    description: 'Intento manual',
    max_users: '2',
    features: '{"sales": true, "arbitrary": 99}',
  });
  const rawJsonRes = await platformActions.createPlatformPlanAction(null, rawJsonFd);
  assert.equal(rawJsonRes.success, undefined);
  assert.match(rawJsonRes.error ?? '', /funcionalidades.*mal configuradas/i);

  // Rechaza clave desconocida `feature_analytics`
  const unknownKeyFd = buildFormData({
    code: 'unknown_feat',
    name: 'Plan Desconocido',
    description: 'Clave extra',
    max_users: '2',
    feature_analytics: 'true',
  });
  const unknownKeyRes = await platformActions.createPlatformPlanAction(null, unknownKeyFd);
  assert.equal(unknownKeyRes.success, undefined);
  assert.match(unknownKeyRes.error ?? '', /funcionalidad no reconocida/i);

  // Rechaza valor no booleano en `feature_sales`
  const badBoolFd = buildFormData({
    code: 'bad_bool',
    name: 'Plan Malo',
    description: 'Texto no booleano',
    max_users: '2',
    feature_sales: 'maybe',
  });
  const badBoolRes = await platformActions.createPlatformPlanAction(null, badBoolFd);
  assert.equal(badBoolRes.success, undefined);
  assert.match(badBoolRes.error ?? '', /no booleanos/i);
});

test('Fase 3.23: POST /api/platform/plans rechaza strings como booleanos y claves arbitrarias del cliente', async () => {
  testState.supabaseClient = createMockSupabase({ user: ADMIN_USER, isPlatformAdmin: true });

  const stringBoolRes = await plansRoute.POST(
    new Request('http://localhost:3000/api/platform/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'plan_str',
        name: 'Plan String',
        description: 'Prueba string',
        maxUsers: 2,
        features: { sales: 'true' },
      }),
    })
  );
  assert.equal(stringBoolRes.status, 400);
  const stringBoolBody = await stringBoolRes.json();
  assert.match(stringBoolBody.error.message, /funcionalidades.*mal configuradas/i);

  const arbitraryKeyRes = await plansRoute.POST(
    new Request('http://localhost:3000/api/platform/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'plan_arb',
        name: 'Plan Arbitrario',
        description: 'Prueba clave arbitraria',
        maxUsers: 2,
        features: { sales: true, custom_secret: true },
      }),
    })
  );
  assert.equal(arbitraryKeyRes.status, 400);
  const arbitraryKeyBody = await arbitraryKeyRes.json();
  assert.match(arbitraryKeyBody.error.message, /funcionalidades.*mal configuradas/i);
});

test('Fase 3.23: updatePlatformPlanAction edita planes existentes preservando claves desconocidas de BD sin permitir que sustituyan las canónicas', async () => {
  const existingPlanInDb = {
    id: ACTIVE_PLAN_ID,
    code: 'pro_legacy',
    name: 'Plan Pro',
    description: 'Plan existente',
    max_users: 5,
    is_active: true,
    // Contiene una clave desconocida histórica y un string corrupto en `sales`
    features: {
      legacy_note: 'v1_preserved',
      experimental_tier: 2,
      sales: 'false_as_string',
      inventory: true,
      suppliers: true,
    },
  };

  const mock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    plansById: { [ACTIVE_PLAN_ID]: existingPlanInDb },
  });
  testState.supabaseClient = mock;

  // Estado inicial al editar interpreta estrictamente `=== true` (sales era string -> false)
  const extracted = extractCanonicalPlanFeatures(existingPlanInDb.features);
  assert.equal(extracted.sales, false);
  assert.equal(extracted.inventory, true);
  assert.equal(extracted.suppliers, true);
  assert.deepEqual(summarizePlanFeatures(existingPlanInDb.features).unknownKeys, [
    'legacy_note',
    'experimental_tier',
  ]);

  const updateFd = buildFormData({
    plan_id: ACTIVE_PLAN_ID,
    name: 'Plan Pro Renovado',
    description: 'Actualizado visualmente',
    max_users: '8',
    feature_sales: 'true',
    feature_inventory: 'true',
    feature_cash_register: 'true',
    feature_exchange_rates: 'true',
    feature_customers: 'true',
    feature_team: 'true',
    // suppliers desmarcado -> debe persistirse como `false` booleano real
  });

  const res = await platformActions.updatePlatformPlanAction(null, updateFd);
  assert.equal(res.success, true);

  const updateRpc = mock.rpcCalls.find((call) => call.fn === 'platform_update_plan');
  assert.ok(updateRpc);
  assert.deepEqual(updateRpc.args.p_features, {
    legacy_note: 'v1_preserved',
    experimental_tier: 2,
    sales: true,
    inventory: true,
    cash_register: true,
    exchange_rates: true,
    customers: true,
    team: true,
    suppliers: false,
  });

  // Plan inexistente al editar -> error específico
  const missingFd = buildFormData({
    plan_id: MISSING_PLAN_ID,
    name: 'Plan Fantasma',
    description: 'No existe',
    max_users: '2',
    feature_sales: 'true',
  });
  const missingRes = await platformActions.updatePlatformPlanAction(null, missingFd);
  assert.equal(missingRes.error, 'El plan seleccionado no existe.');
});

test('Fase 3.23: advertencias preventivas cuando se deshabilitan módulos esenciales o max_users > 1 sin team', () => {
  assert.deepEqual(computePlanConfigurationWarnings(POS_BASIC_PLAN_FEATURES, 1), []);
  assert.deepEqual(computePlanConfigurationWarnings(ALL_ENABLED_PLAN_FEATURES, 10), []);

  const warningsMultiUserNoTeam = computePlanConfigurationWarnings(POS_BASIC_PLAN_FEATURES, 4);
  assert.equal(warningsMultiUserNoTeam.length, 1);
  assert.match(warningsMultiUserNoTeam[0], /hasta 4 usuarios.*Equipo/i);

  const warningsMissingEssentials = computePlanConfigurationWarnings(
    { ...POS_BASIC_PLAN_FEATURES, sales: false, cash_register: false },
    1
  );
  assert.equal(warningsMissingEssentials.length, 1);
  assert.match(warningsMissingEssentials[0], /Ventas, Caja/);
});

test('Fase 3.23: opciones de facturación aceptan los 4 periodos, las 4 monedas (incluyendo USDT 30) y precios con 0, enteros y 2 decimales', async () => {
  const activePlan = {
    id: ACTIVE_PLAN_ID,
    code: 'basico',
    name: 'Plan Básico',
    is_active: true,
  };

  // Caso exacto del reporte original: Plan activo + monthly + USDT + 30
  const usdtMock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    plansById: { [ACTIVE_PLAN_ID]: activePlan },
    billingOptions: [],
  });
  testState.supabaseClient = usdtMock;

  const exactOriginalCase = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: ACTIVE_PLAN_ID,
      billing_period: 'monthly',
      currency_code: 'USDT',
      price_amount: '30',
    })
  );
  assert.equal(exactOriginalCase.success, true);
  assert.deepEqual(
    usdtMock.rpcCalls.find((c) => c.fn === 'platform_create_billing_option')?.args,
    {
      p_plan_id: ACTIVE_PLAN_ID,
      p_billing_period: 'monthly',
      p_currency_code: 'USDT',
      p_price_amount: 30,
    }
  );

  // Verificar los 4 periodos + las 4 monedas + precios 0, entero y 2 decimales
  const matrix = [
    { period: 'monthly', currency: 'USD', price: '0', expectedPrice: 0 },
    { period: 'quarterly', currency: 'USDT', price: '0.00', expectedPrice: 0 },
    { period: 'semiannual', currency: 'EUR', price: '150', expectedPrice: 150 },
    { period: 'annual', currency: 'VES', price: '1299.95', expectedPrice: 1299.95 },
  ];

  assert.equal(BILLING_PERIOD_CATALOG.length, 4);
  assert.deepEqual(SUPPORTED_BILLING_CURRENCIES, ['USD', 'USDT', 'EUR', 'VES']);

  for (const row of matrix) {
    const mock = createMockSupabase({
      user: ADMIN_USER,
      isPlatformAdmin: true,
      plansById: { [ACTIVE_PLAN_ID]: activePlan },
      billingOptions: [],
    });
    testState.supabaseClient = mock;

    const res = await platformActions.createBillingOptionAction(
      null,
      buildFormData({
        plan_id: ACTIVE_PLAN_ID,
        billing_period: row.period,
        currency_code: row.currency,
        price_amount: row.price,
      })
    );
    assert.equal(res.success, true, `Falló combinación válida ${JSON.stringify(row)}`);
    const call = mock.rpcCalls.find((c) => c.fn === 'platform_create_billing_option');
    assert.equal(call.args.p_billing_period, row.period);
    assert.equal(call.args.p_currency_code, row.currency);
    assert.equal(call.args.p_price_amount, row.expectedPrice);
  }
});

test('Fase 3.23: exclusión de planes inactivos, rechazo de periodos duplicados, precios inválidos, monedas inválidas y mensajes específicos seguros', async () => {
  const activePlan = { id: ACTIVE_PLAN_ID, code: 'activo', name: 'Plan Activo', is_active: true };
  const inactivePlan = {
    id: INACTIVE_PLAN_ID,
    code: 'inactivo',
    name: 'Plan Inactivo',
    is_active: false,
  };

  // Selector UI excluye planes inactivos e identifica periodos ya registrados
  const selectable = getActiveSelectablePlans([activePlan, inactivePlan]);
  assert.deepEqual(selectable.map((p) => p.id), [ACTIVE_PLAN_ID]);

  const registered = getRegisteredPeriodsForPlan(ACTIVE_PLAN_ID, [
    { plan_id: ACTIVE_PLAN_ID, billing_period: 'monthly' },
    { plan_id: INACTIVE_PLAN_ID, billing_period: 'annual' },
  ]);
  assert.deepEqual(Array.from(registered), ['monthly']);

  const mock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    plansById: {
      [ACTIVE_PLAN_ID]: activePlan,
      [INACTIVE_PLAN_ID]: inactivePlan,
    },
    billingOptions: [
      {
        id: OPTION_ID,
        plan_id: ACTIVE_PLAN_ID,
        billing_period: 'monthly',
        duration_months: 1,
        currency_code: 'USDT',
        price_amount: 30,
        is_active: true,
      },
    ],
  });
  testState.supabaseClient = mock;

  // 1) Periodo no válido ("Mensual") -> error específico de periodo
  const badPeriod = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: ACTIVE_PLAN_ID,
      billing_period: 'Mensual',
      currency_code: 'USDT',
      price_amount: '30',
    })
  );
  assert.match(badPeriod.error ?? '', /periodo de facturación no es válido/i);

  // 2) Moneda inválida -> error específico de moneda
  const badCurrency = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: ACTIVE_PLAN_ID,
      billing_period: 'annual',
      currency_code: 'BTC',
      price_amount: '30',
    })
  );
  assert.match(badCurrency.error ?? '', /moneda no es válida.*USD, USDT, EUR o VES/i);

  // 3) Precio negativo -> error específico de precio
  const negPrice = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: ACTIVE_PLAN_ID,
      billing_period: 'annual',
      currency_code: 'USDT',
      price_amount: '-5',
    })
  );
  assert.match(negPrice.error ?? '', /precio no puede ser negativo/i);

  // 4) Precio con más de dos decimales -> error específico de decimales
  const threeDecimals = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: ACTIVE_PLAN_ID,
      billing_period: 'annual',
      currency_code: 'USDT',
      price_amount: '30.125',
    })
  );
  assert.match(threeDecimals.error ?? '', /máximo dos decimales/i);

  // 5) Plan inactivo -> error específico
  const inactiveRes = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: INACTIVE_PLAN_ID,
      billing_period: 'monthly',
      currency_code: 'USD',
      price_amount: '25',
    })
  );
  assert.match(inactiveRes.error ?? '', /plan seleccionado está inactivo/i);

  // 6) Plan inexistente -> error específico
  const missingPlanRes = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: MISSING_PLAN_ID,
      billing_period: 'monthly',
      currency_code: 'USD',
      price_amount: '25',
    })
  );
  assert.equal(missingPlanRes.error, 'El plan seleccionado no existe.');

  // 7) Periodo duplicado en pre-check -> error específico
  const duplicatePrecheck = await platformActions.createBillingOptionAction(
    null,
    buildFormData({
      plan_id: ACTIVE_PLAN_ID,
      billing_period: 'monthly',
      currency_code: 'USD',
      price_amount: '25',
    })
  );
  assert.match(
    duplicatePrecheck.error ?? '',
    /ya existe una opción de facturación registrada para ese plan y periodo/i
  );

  // 8) Condición de carrera en PostgreSQL (23505 plan_billing_plan_period_unique) en ruta API:
  // devuelve 409 con mensaje específico SIN filtrar nombres internos de constraints SQL.
  const raceMock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    rpcResponses: {
      platform_create_billing_option: {
        data: null,
        error: {
          code: '23505',
          message:
            'duplicate key value violates unique constraint "plan_billing_plan_period_unique"',
          details: 'Key (plan_id, billing_period)=(1111..., quarterly) already exists.',
        },
      },
    },
  });
  testState.supabaseClient = raceMock;

  const raceApiRes = await billingOptionsRoute.POST(
    new Request('http://localhost:3000/api/platform/billing-options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planId: ACTIVE_PLAN_ID,
        billingPeriod: 'quarterly',
        currencyCode: 'USDT',
        priceAmount: 80,
      }),
    })
  );
  assert.equal(raceApiRes.status, 409);
  const raceBody = await raceApiRes.json();
  assert.equal(
    raceBody.error.message,
    'Ya existe una opción de facturación registrada para ese plan y periodo.'
  );
  assert.equal(/plan_billing_plan_period_unique/i.test(raceBody.error.message), false);

  // 9) updateBillingOptionAction valida moneda y decimales
  const badUpdatePrice = await platformActions.updateBillingOptionAction(
    null,
    buildFormData({
      option_id: OPTION_ID,
      currency_code: 'USDT',
      price_amount: '10.999',
    })
  );
  assert.match(badUpdatePrice.error ?? '', /máximo dos decimales/i);
});
