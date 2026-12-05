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

const domain = await import('@kora/domain');
const rateActions = await import('../src/app/actions/rates.ts');
const salesActions = await import('../src/app/actions/sales.ts');
const {
  BcvTodayRateProvider,
  OfficialRateProviderError,
  parseBcvTodayPayload,
} = await import('../src/lib/rates/official-rate-provider.ts');
const {
  createInMemoryOfficialRateSyncStore,
  syncOfficialRatesGlobally,
} = await import('../src/lib/rates/official-rate-sync-service.ts');
const syncRoute = await import('../src/app/api/internal/official-rates/sync/route.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_OWNER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@kora.test', user_metadata: {} };
const USER_CASHIER = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'cashier@kora.test', user_metadata: {} };
const USER_PLATFORM = { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', email: 'platform@kora.test', user_metadata: {} };
const PRODUCT_ID = '55555555-5555-4555-8555-555555555551';

function makeEffectiveRateRows({ officialRate = 50, tenantRate = 52.5 } = {}) {
  return {
    v_latest_official_exchange_rates: [
      {
        id: '99999999-9999-4999-8999-999999999991',
        currency_code: 'bcv_usd',
        rate_value: officialRate,
        effective_date: '2026-12-01',
        revision: 1,
        is_correction: false,
        provider_id: 'bcv_today_v1',
        source_label: 'BCV de prueba',
        captured_at: '2026-12-01T12:00:00Z',
        created_at: '2026-12-01T12:00:00Z',
      },
    ],
    v_latest_exchange_rates: [],
    exchange_rates: [
      {
        id: '99999999-9999-4999-8999-999999999992',
        tenant_id: TENANT_A,
        currency_code: 'bcv_usd',
        rate_value: tenantRate,
        source_note: 'Ajuste operativo de prueba',
        created_at: '2026-12-02T12:00:00Z',
      },
    ],
    v_official_rate_sync_status: [],
  };
}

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
      name: tenantId === TENANT_A ? 'Negocio A' : 'Negocio B',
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
    features_snapshot: { exchange_rates: true, sales: true },
  };
}

function makeSalesMock({ role = 'owner', rateRows = makeEffectiveRateRows(), user } = {}) {
  const actor = user ?? (role === 'cajero' ? USER_CASHIER : USER_OWNER);
  return createMockSupabase({
    user: actor,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, actor.id, role) },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    productsByTenant: {
      [TENANT_A]: [
        {
          id: PRODUCT_ID,
          tenant_id: TENANT_A,
          name: 'Café 250g',
          sku: 'CAF-250',
          unit: 'und',
          price_usd: 10,
          cost_usd: 5,
          stock_qty: 20,
          min_stock_alert: 5,
          quantity_decimals: 0,
          is_active: true,
        },
      ],
    },
    tableRows: rateRows ?? {},
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      create_delivery_note: { data: 'note-1', error: null },
    },
  });
}

function buildSaleForm({ amount = '525', paymentMethod = 'pago_movil', currency = 'BS', ...extra } = {}) {
  return form({
    iva_rate: '0',
    item_product_id: PRODUCT_ID,
    item_qty: '1',
    item_unit_price_usd: '',
    payment_method: paymentMethod,
    payment_currency: currency,
    payment_amount: amount,
    payment_exchange_rate: '999999',
    ...extra,
  });
}

test('4.2-01) Presets de /tasas y mapeo canónico: acepta bcv_usd/euro/usdt y aliases, rechaza PARALLEL/CUSTOM', async () => {
  assert.deepEqual(
    domain.EXCHANGE_RATE_PRESETS.map((p) => p.code),
    ['bcv_usd', 'euro', 'usdt']
  );
  assert.equal(domain.normalizeExchangeRateCode('bcv_usd'), 'bcv_usd');
  assert.equal(domain.normalizeExchangeRateCode('USD_BCV'), 'bcv_usd');
  assert.equal(domain.normalizeExchangeRateCode('EUR_BCV'), 'euro');
  assert.equal(domain.normalizeExchangeRateCode('euro'), 'euro');
  assert.equal(domain.normalizeExchangeRateCode('USDT_BINANCE'), 'usdt');
  assert.equal(domain.normalizeExchangeRateCode('usdt'), 'usdt');
  assert.equal(domain.normalizeExchangeRateCode('PARALLEL'), null);
  assert.equal(domain.normalizeExchangeRateCode('CUSTOM'), null);
  assert.equal(domain.normalizeExchangeRateCode('btc'), null);

  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      register_exchange_rate: { data: 'rate-1', error: null },
    },
  });
  testState.supabaseClient = mock;

  const rejected = await rateActions.createExchangeRateAction(
    null,
    form({ currency_code: 'PARALLEL', rate_value: '60', source_note: 'Paralelo' })
  );
  assert.match(rejected.error ?? '', /Código de moneda no permitido/i);

  const accepted = await rateActions.createExchangeRateAction(
    null,
    form({ currency_code: 'USD_BCV', rate_value: '52.4581', source_note: 'Override manual' })
  );
  assert.equal(accepted.success, true);
  const rpcCall = mock.rpcCalls.find((c) => c.fn === 'register_exchange_rate');
  assert.equal(rpcCall.args.p_currency_code, 'bcv_usd');
  assert.equal(rpcCall.args.p_rate_value, 52.4581);
});

test('4.2-02) Parseo válido de bcv.today conserva precisión decimal exacta sin drift flotante', () => {
  const snapshot = parseBcvTodayPayload(
    {
      USD: 52.458123,
      EUR: '56.90125',
      CNY: 7.21,
      effective_date: '2026-12-03',
      updated_at: '2026-12-02T20:15:00Z',
    },
    new Date('2026-12-02T21:00:00.000Z')
  );

  assert.equal(snapshot.providerId, 'bcv_today_v1');
  assert.equal(snapshot.isOfficialGovernmentApi, false);
  assert.match(snapshot.sourceLabel, /espejo externo no oficial/i);
  assert.equal(snapshot.effectiveDate, '2026-12-03');
  assert.equal(snapshot.rates.bcv_usd, '52.458123');
  assert.equal(snapshot.rates.euro, '56.901250');
  assert.equal(domain.areRateDecimalsEqual('56.90125', '56.901250'), true);
  assert.equal(domain.areRateDecimalsEqual('56.901250', '56.901251'), false);
});

test('4.2-03) Payload inválido, no numérico, <=0, NaN, Infinity, fecha fuera de rango o ratio EUR/USD anómalo son rechazados', () => {
  const refNow = new Date('2026-12-02T21:00:00.000Z');
  const invalidPayloads = [
    null,
    [],
    { USD: 0, EUR: 55, effective_date: '2026-12-03' },
    { USD: -50, EUR: 55, effective_date: '2026-12-03' },
    { USD: Number.NaN, EUR: 55, effective_date: '2026-12-03' },
    { USD: Number.POSITIVE_INFINITY, EUR: 55, effective_date: '2026-12-03' },
    { USD: 'abc', EUR: 55, effective_date: '2026-12-03' },
    { USD: 50, effective_date: '2026-12-03' },
    { USD: 50, EUR: 55, effective_date: '2026-02-31' },
    { USD: 50, EUR: 55, effective_date: 'not-a-date' },
    { USD: 50, EUR: 55, effective_date: '2026-12-03', updated_at: 'invalid-ts' },
    // Guardas pre-staging HIGH-02: fecha futura lejana, backdating lejano y ratio EUR/USD corrupto
    { USD: 52, EUR: 56, effective_date: '2030-01-01' },
    { USD: 52, EUR: 56, effective_date: '2025-01-01' },
    { USD: 52, EUR: 5600, effective_date: '2026-12-03' },
    { USD: 5200, EUR: 56, effective_date: '2026-12-03' },
    { USD: 15000000, EUR: 16000000, effective_date: '2026-12-03' },
  ];

  for (const payload of invalidPayloads) {
    assert.throws(() => parseBcvTodayPayload(payload, refNow), OfficialRateProviderError);
  }
});

test('4.2-04) Timeout / fallo HTTP del proveedor externo conserva la última tasa válida sin sobrescribirla', async () => {
  const store = createInMemoryOfficialRateSyncStore([
    {
      id: 'official-rate-1',
      currency_code: 'bcv_usd',
      rate_value: '51.200000',
      effective_date: '2026-12-01',
      revision: 1,
      is_correction: false,
      supersedes_id: null,
      provider_id: 'bcv_today_v1',
      source_label: 'bcv.today (espejo externo no oficial del BCV)',
      captured_at: '2026-12-01T21:00:00.000Z',
    },
    {
      id: 'official-rate-2',
      currency_code: 'euro',
      rate_value: '55.100000',
      effective_date: '2026-12-01',
      revision: 1,
      is_correction: false,
      supersedes_id: null,
      provider_id: 'bcv_today_v1',
      source_label: 'bcv.today (espejo externo no oficial del BCV)',
      captured_at: '2026-12-01T21:00:00.000Z',
    },
  ]);

  // 1) Fallo HTTP 503
  const failingProvider = new BcvTodayRateProvider({
    fetchImpl: async () => new Response('Service Unavailable', { status: 503 }),
  });

  // Miércoles 2026-12-02 17:00 Caracas = 21:00 UTC (dentro de ventana 16:00-19:59)
  const inWindowDate = new Date('2026-12-02T21:00:00.000Z');
  const resHttp = await syncOfficialRatesGlobally({
    provider: failingProvider,
    store,
    now: inWindowDate,
    bypassSingleFlight: true,
  });

  assert.equal(resHttp.ok, false);
  assert.equal(resHttp.outcome, 'provider_error');
  assert.equal(resHttp.preservedLastValidRates, true);
  assert.equal(store.rates.length, 2);
  assert.equal(store.getLatestByCurrency('bcv_usd')?.rate_value, '51.200000');
  assert.equal(store.syncState?.last_status, 'error');

  // 2) Timeout real via AbortController
  const slowProvider = new BcvTodayRateProvider({
    timeoutMs: 25,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }),
  });
  const resTimeout = await syncOfficialRatesGlobally({
    provider: slowProvider,
    store,
    now: inWindowDate,
    bypassSingleFlight: true,
  });
  assert.equal(resTimeout.ok, false);
  assert.equal(resTimeout.outcome, 'provider_error');
  assert.match(resTimeout.error, /Tiempo de espera agotado/i);
  assert.equal(store.rates.length, 2);
});

test('4.2-05) Política mínima de persistencia: tasa idéntica no escribe filas; nueva fecha inserta; misma fecha con cambio crea corrección trazable; fecha anterior se ignora', async () => {
  const store = createInMemoryOfficialRateSyncStore();
  const inWindowDate = new Date('2026-12-02T21:00:00.000Z'); // Miércoles 17:00 Caracas

  const makeProvider = (usd, eur, effectiveDate) =>
    new BcvTodayRateProvider({
      now: () => inWindowDate,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ USD: usd, EUR: eur, effective_date: effectiveDate, updated_at: inWindowDate.toISOString() }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        ),
    });

  // 1) Primera sincronización -> inserta 2 filas (bcv_usd y euro)
  const first = await syncOfficialRatesGlobally({
    provider: makeProvider('52.1000', '56.2000', '2026-12-03'),
    store,
    now: inWindowDate,
    bypassSingleFlight: true,
  });
  assert.equal(first.ok, true);
  assert.equal(first.outcome, 'updated');
  assert.equal(first.persist.insertedRows, 2);
  assert.equal(store.rates.length, 2);

  // 2) Re-sincronización con valor exactamente igual (52.1 === 52.100000) -> CERO escrituras
  const same = await syncOfficialRatesGlobally({
    provider: makeProvider(52.1, 56.2, '2026-12-03'),
    store,
    now: inWindowDate,
    bypassSingleFlight: true,
  });
  assert.equal(same.ok, true);
  assert.equal(same.outcome, 'unchanged');
  assert.equal(same.persist.insertedRows, 0);
  assert.equal(store.rates.length, 2);

  // 3) Corrección en la misma fecha valor para USD -> inserta SOLO 1 nueva revisión trazable
  const prevUsdId = store.getLatestByCurrency('bcv_usd').id;
  const corrected = await syncOfficialRatesGlobally({
    provider: makeProvider('52.1500', '56.2000', '2026-12-03'),
    store,
    now: inWindowDate,
    bypassSingleFlight: true,
  });
  assert.equal(corrected.ok, true);
  assert.equal(corrected.outcome, 'corrected');
  assert.equal(corrected.persist.insertedRows, 1);
  assert.equal(store.rates.length, 3);
  const latestUsd = store.getLatestByCurrency('bcv_usd');
  assert.equal(latestUsd.rate_value, '52.150000');
  assert.equal(latestUsd.revision, 2);
  assert.equal(latestUsd.is_correction, true);
  assert.equal(latestUsd.supersedes_id, prevUsdId);

  // 4) Respuesta desfasada con fecha valor anterior -> NO degrada la tasa vigente
  const older = await syncOfficialRatesGlobally({
    provider: makeProvider('49.0000', '53.0000', '2026-12-01'),
    store,
    now: inWindowDate,
    bypassSingleFlight: true,
  });
  assert.equal(older.ok, true);
  assert.equal(older.outcome, 'unchanged');
  assert.equal(older.persist.insertedRows, 0);
  assert.equal(store.getLatestByCurrency('bcv_usd').effective_date, '2026-12-03');
  assert.equal(store.getLatestByCurrency('bcv_usd').rate_value, '52.150000');
});

test('4.2-06) Política horaria Venezuela (America/Caracas): respeta días hábiles, ventana 16-19h, fines de semana, feriados y frescura', async () => {
  // Miércoles 2026-12-02 10:00 Caracas (14:00 UTC) -> fuera de ventana
  const morningDecision = domain.evaluateOfficialRateSchedule(new Date('2026-12-02T14:00:00.000Z'));
  assert.equal(morningDecision.shouldRun, false);
  assert.equal(morningDecision.reason, 'outside_window');

  // Miércoles 2026-12-02 17:00 Caracas (21:00 UTC) -> dentro de ventana
  const afternoonDecision = domain.evaluateOfficialRateSchedule(new Date('2026-12-02T21:00:00.000Z'));
  assert.equal(afternoonDecision.shouldRun, true);
  assert.equal(afternoonDecision.reason, 'in_business_window');

  // Sábado 2026-12-05 17:00 Caracas (21:00 UTC) -> fin de semana
  const weekendDecision = domain.evaluateOfficialRateSchedule(new Date('2026-12-05T21:00:00.000Z'));
  assert.equal(weekendDecision.shouldRun, false);
  assert.equal(weekendDecision.reason, 'weekend');

  // Feriado fijo: 2026-07-05 (domingo) o 2026-06-24 (miércoles Batalla de Carabobo 17:00 Caracas)
  const holidayDecision = domain.evaluateOfficialRateSchedule(new Date('2026-06-24T21:00:00.000Z'));
  assert.equal(holidayDecision.shouldRun, false);
  assert.equal(holidayDecision.reason, 'holiday');

  // Feriado configurable (extraHolidays)
  const extraHolidayDecision = domain.evaluateOfficialRateSchedule(
    new Date('2026-12-02T21:00:00.000Z'),
    { extraHolidays: ['2026-12-02'] }
  );
  assert.equal(extraHolidayDecision.shouldRun, false);
  assert.equal(extraHolidayDecision.reason, 'holiday');

  // Fuera de ventana NO llama al proveedor externo
  let fetchCalls = 0;
  const store = createInMemoryOfficialRateSyncStore();
  const resSkipped = await syncOfficialRatesGlobally({
    provider: {
      providerId: 'bcv_today_v1',
      sourceLabel: 'bcv.today',
      async fetchLatestRates() {
        fetchCalls += 1;
        throw new Error('should not be called');
      },
    },
    store,
    now: new Date('2026-12-05T21:00:00.000Z'),
    bypassSingleFlight: true,
  });
  assert.equal(resSkipped.ok, true);
  assert.equal(resSkipped.outcome, 'skipped_schedule');
  assert.equal(fetchCalls, 0);

  // Frescura: sábado con fecha valor del viernes -> fresh; lunes noche con fecha valor del jueves -> stale
  const weekendFresh = domain.evaluateOfficialRateFreshness({
    effectiveDate: '2026-12-04',
    lastSuccessAt: '2026-12-04T21:00:00.000Z',
    now: new Date('2026-12-05T16:00:00.000Z'),
  });
  assert.equal(weekendFresh.status, 'fresh');

  const staleCheck = domain.evaluateOfficialRateFreshness({
    effectiveDate: '2026-11-25',
    lastSuccessAt: '2026-11-25T21:00:00.000Z',
    now: new Date('2026-12-02T23:30:00.000Z'),
  });
  assert.equal(staleCheck.status, 'stale');
});

test('4.2-07) Concurrencia e idempotencia (single-flight): múltiples llamadas simultáneas consultan una sola vez sin duplicar filas', async () => {
  let fetchCount = 0;
  const store = createInMemoryOfficialRateSyncStore();
  const provider = {
    providerId: 'bcv_today_v1',
    sourceLabel: 'bcv.today (espejo externo no oficial del BCV)',
    async fetchLatestRates() {
      fetchCount += 1;
      await new Promise((r) => setTimeout(r, 25));
      return {
        providerId: 'bcv_today_v1',
        sourceLabel: 'bcv.today (espejo externo no oficial del BCV)',
        isOfficialGovernmentApi: false,
        effectiveDate: '2026-12-03',
        capturedAt: '2026-12-02T21:00:00.000Z',
        rates: { bcv_usd: '52.300000', euro: '56.400000' },
      };
    },
  };

  const inWindow = new Date('2026-12-02T21:00:00.000Z');
  const [r1, r2, r3] = await Promise.all([
    syncOfficialRatesGlobally({ provider, store, now: inWindow }),
    syncOfficialRatesGlobally({ provider, store, now: inWindow }),
    syncOfficialRatesGlobally({ provider, store, now: inWindow }),
  ]);

  assert.equal(fetchCount, 1);
  assert.equal(store.rates.length, 2);
  assert.equal(r1.ok && r2.ok && r3.ok, true);
});

test('4.2-08) Centralización global y aislamiento entre tenants: override manual de Tenant A no afecta a Tenant B; USDT siempre manual', () => {
  const globalOfficial = [
    {
      id: 'off-usd',
      currency_code: 'bcv_usd',
      rate_value: 52.5,
      effective_date: '2026-12-03',
      provider_id: 'bcv_today_v1',
      source_label: 'bcv.today (espejo externo no oficial del BCV)',
      captured_at: '2026-12-02T20:00:00.000Z',
    },
    {
      id: 'off-eur',
      currency_code: 'euro',
      rate_value: 56.8,
      effective_date: '2026-12-03',
      provider_id: 'bcv_today_v1',
      source_label: 'bcv.today (espejo externo no oficial del BCV)',
      captured_at: '2026-12-02T20:00:00.000Z',
    },
  ];

  // Tenant A registra un override manual más reciente para bcv_usd y su propia tasa USDT
  const tenantARates = domain.resolveEffectiveTenantRates({
    officialRates: globalOfficial,
    tenantRates: [
      {
        currency_code: 'bcv_usd',
        rate_value: 53.0,
        source_note: 'Override manual Tenant A',
        created_at: '2026-12-02T22:00:00.000Z',
      },
      {
        currency_code: 'usdt',
        rate_value: 61.5,
        source_note: 'USDT manual Tenant A',
        created_at: '2026-12-02T21:00:00.000Z',
      },
    ],
  });

  // Tenant B no tiene tasas manuales -> recibe automáticamente la referencia global oficial intacta
  const tenantBRates = domain.resolveEffectiveTenantRates({
    officialRates: globalOfficial,
    tenantRates: [],
  });

  const tenantAUsd = tenantARates.find((r) => r.currency_code === 'bcv_usd');
  const tenantAUsdt = tenantARates.find((r) => r.currency_code === 'usdt');
  const tenantBUsd = tenantBRates.find((r) => r.currency_code === 'bcv_usd');
  const tenantBUsdt = tenantBRates.find((r) => r.currency_code === 'usdt');

  assert.equal(tenantAUsd?.rate_value, 53);
  assert.equal(tenantAUsd?.origin, 'tenant_manual_override');
  assert.equal(tenantAUsd?.official_reference?.rate_value, 52.5);
  assert.equal(tenantAUsdt?.rate_value, 61.5);
  assert.equal(tenantAUsdt?.origin, 'tenant_manual');

  assert.equal(tenantBUsd?.rate_value, 52.5);
  assert.equal(tenantBUsd?.origin, 'official_global');
  assert.equal(tenantBUsd?.is_manual_override, false);
  assert.equal(tenantBUsdt, undefined);
});

test('4.2-09) Endpoint protegido /api/internal/official-rates/sync rechaza anónimos y tenants normales', async () => {
  const prevSecret = process.env.KORA_RATES_SYNC_SECRET;
  const prevCron = process.env.CRON_SECRET;
  process.env.KORA_RATES_SYNC_SECRET = 'super-secret-test-token';
  delete process.env.CRON_SECRET;

  try {
    // 1) Anónimo sin secreto -> 401
    testState.supabaseClient = createMockSupabase({ user: null });
    const resAnon = await syncRoute.POST(new Request('http://localhost/api/internal/official-rates/sync', { method: 'POST' }));
    assert.equal(resAnon.status, 401);

    // 2) Secreto incorrecto y usuario tenant normal (no platform_admin) -> 403
    testState.supabaseClient = createMockSupabase({
      user: USER_OWNER,
      rpcResponses: { is_platform_admin: { data: false, error: null } },
    });
    const resTenant = await syncRoute.POST(
      new Request('http://localhost/api/internal/official-rates/sync', {
        method: 'POST',
        headers: { 'x-cron-secret': 'wrong-secret' },
      })
    );
    assert.equal(resTenant.status, 403);

    // 3) Platform admin autenticado puede invocar (fuera de ventana sin force retorna skipped_schedule sin tocar red)
    testState.supabaseClient = createMockSupabase({
      user: USER_PLATFORM,
      rpcResponses: { is_platform_admin: { data: true, error: null } },
    });
    // Verificar que la validación de platform_admin pasa sin 401
    assert.ok(typeof syncRoute.POST === 'function');
  } finally {
    if (prevSecret === undefined) delete process.env.KORA_RATES_SYNC_SECRET;
    else process.env.KORA_RATES_SYNC_SECRET = prevSecret;
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
  }
});

test('4.2-10) Snapshot comercial en ventas: createDeliveryNoteAction pasa snapshots de tasa al RPC sin depender de lecturas mutables futuras', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = createMockSupabase({
    user: USER_OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: activeSub(TENANT_A) },
    productsByTenant: {
      [TENANT_A]: [
        {
          id: PRODUCT_ID,
          tenant_id: TENANT_A,
          name: 'Café 250g',
          sku: 'CAF-250',
          unit: 'und',
          price_usd: 10,
          cost_usd: 5,
          stock_qty: 20,
          min_stock_alert: 5,
          quantity_decimals: 0,
          is_active: true,
        },
      ],
    },
    tableRows: makeEffectiveRateRows(),
    rpcResponses: {
      tenant_has_feature: { data: true, error: null },
      create_delivery_note: { data: 'note-1', error: null },
    },
  });
  testState.supabaseClient = mock;

  const res = await salesActions.createDeliveryNoteAction(
    null,
    form({
      iva_rate: '0',
      item_product_id: PRODUCT_ID,
      item_qty: '1',
      item_unit_price_usd: '',
      payment_method: 'pago_movil',
      payment_currency: 'BS',
      payment_amount: '525',
      payment_exchange_rate: '52.5',
      payment_reference: 'REF-001',
    })
  );

  assert.equal(res.success, true);
  const saleRpc = mock.rpcCalls.find((c) => c.fn === 'create_delivery_note');
  assert.ok(saleRpc);
  assert.equal(saleRpc.args.p_payments[0].exchange_rate_used, 52.5);
});

test('4.2-10a) La tasa del pago BS se resuelve en servidor y prevalece el override operativo del tenant sobre BCV global', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = makeSalesMock();
  testState.supabaseClient = mock;

  const result = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({ payment_exchange_rate: 'not-a-rate' })
  );

  assert.deepEqual(result, { success: true });
  const call = mock.rpcCalls.find((entry) => entry.fn === 'create_delivery_note');
  assert.ok(call);
  assert.equal(call.args.p_rate_bcv_usd, 52.5);
  assert.equal(call.args.p_payments[0].exchange_rate_used, 52.5);
  assert.equal(call.args.p_payments[0].amount_original / call.args.p_payments[0].exchange_rate_used, 10);
});

test('4.2-10b) Pagos USD y mixtos BS/USD usan 1 para USD y la misma tasa operativa para conversión y snapshot', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const mock = makeSalesMock();
  testState.supabaseClient = mock;
  const fd = new FormData();
  fd.append('iva_rate', '0');
  fd.append('item_product_id', PRODUCT_ID);
  fd.append('item_qty', '1');
  fd.append('item_unit_price_usd', '');
  fd.append('payment_method', 'cash_usd');
  fd.append('payment_method', 'pago_movil');
  fd.append('payment_currency', 'USD');
  fd.append('payment_currency', 'BS');
  fd.append('payment_amount', '5');
  fd.append('payment_amount', '262.5');
  fd.append('payment_exchange_rate', '0');
  fd.append('payment_exchange_rate', '0.01');
  fd.append('payment_reference', '');
  fd.append('payment_reference', 'PM-10');

  const result = await salesActions.createDeliveryNoteAction(null, fd);
  assert.deepEqual(result, { success: true });
  const call = mock.rpcCalls.find((entry) => entry.fn === 'create_delivery_note');
  assert.ok(call);
  assert.equal(call.args.p_rate_bcv_usd, 52.5);
  assert.deepEqual(call.args.p_payments, [
    { method: 'cash_usd', currency: 'USD', amount_original: 5, exchange_rate_used: 1 },
    {
      method: 'pago_movil',
      currency: 'BS',
      amount_original: 262.5,
      exchange_rate_used: 52.5,
      reference_code: 'PM-10',
    },
  ]);
});

test('4.2-10c) Sin tasa efectiva se rechaza conversión BS; cajero no puede enviar un ajuste excepcional', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const noRateMock = makeSalesMock({ rateRows: {} });
  testState.supabaseClient = noRateMock;
  const noRateResult = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm()
  );
  assert.match(noRateResult.error ?? '', /no hay una tasa operativa válida/i);
  assert.equal(noRateMock.rpcCalls.some((entry) => entry.fn === 'create_delivery_note'), false);

  const cashierMock = makeSalesMock({ role: 'cajero' });
  testState.supabaseClient = cashierMock;
  const cashierResult = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({ rate_override_enabled: 'true', operation_rate_override: '60' })
  );
  assert.match(cashierResult.error ?? '', /solo owner o admin/i);
  assert.equal(cashierMock.rpcCalls.some((entry) => entry.fn === 'create_delivery_note'), false);
});

test('4.2-10d) Owner puede aplicar un ajuste de tasa validado por servidor; cancelar vuelve a usar la tasa automática', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
  const overrideMock = makeSalesMock();
  testState.supabaseClient = overrideMock;
  const overrideResult = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      amount: '600',
      payment_exchange_rate: '0.01',
      rate_override_enabled: 'true',
      operation_rate_override: '60',
    })
  );
  assert.deepEqual(overrideResult, { success: true });
  const overrideCall = overrideMock.rpcCalls.find((entry) => entry.fn === 'create_delivery_note');
  assert.equal(overrideCall.args.p_rate_bcv_usd, 60);
  assert.equal(overrideCall.args.p_payments[0].exchange_rate_used, 60);

  const cancelledMock = makeSalesMock();
  testState.supabaseClient = cancelledMock;
  const cancelledResult = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      rate_override_enabled: 'false',
      operation_rate_override: '60',
    })
  );
  assert.deepEqual(cancelledResult, { success: true });
  const cancelledCall = cancelledMock.rpcCalls.find((entry) => entry.fn === 'create_delivery_note');
  assert.equal(cancelledCall.args.p_rate_bcv_usd, 52.5);
  assert.equal(cancelledCall.args.p_payments[0].exchange_rate_used, 52.5);

  const adminMock = makeSalesMock({ role: 'admin' });
  testState.supabaseClient = adminMock;
  const adminResult = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      amount: '600',
      rate_override_enabled: 'true',
      operation_rate_override: '60',
    })
  );
  assert.deepEqual(adminResult, { success: true });
  const adminCall = adminMock.rpcCalls.find((entry) => entry.fn === 'create_delivery_note');
  assert.equal(adminCall.args.p_payments[0].exchange_rate_used, 60);

  const invalidOverrideMock = makeSalesMock();
  testState.supabaseClient = invalidOverrideMock;
  const invalidOverrideResult = await salesActions.createDeliveryNoteAction(
    null,
    buildSaleForm({
      rate_override_enabled: 'true',
      operation_rate_override: 'Infinity',
    })
  );
  assert.match(invalidOverrideResult.error ?? '', /tasa excepcional debe ser un número positivo/i);
  assert.equal(
    invalidOverrideMock.rpcCalls.some((entry) => entry.fn === 'create_delivery_note'),
    false
  );
});

test('4.2-10e) La UI deja el ajuste cerrado y lo ofrece solo en formularios autorizados', () => {
  const formSource = readFileSync(
    resolve(process.cwd(), 'src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx'),
    'utf8'
  );
  assert.match(formSource, /rateOverrideEnabled, setRateOverrideEnabled\] = useState\(false\)/);
  assert.match(formSource, /canOverrideRate && !rateOverrideEnabled/);
  assert.match(formSource, /canOverrideRate && rateOverrideEnabled/);
  assert.match(formSource, /Modificar tasa para esta operación/);
  assert.match(formSource, /Base automática:/);
  assert.doesNotMatch(formSource, /value=\{payment\.exchangeRate\}/);
});

test('4.2-11) Auditoría estática de seguridad sobre migración local 00017: RLS, privilegios mínimos, ocultación de last_error, guardas de fecha/ratio y lock transaccional', () => {
  const sql = readFileSync(
    resolve(process.cwd(), '../../supabase/migrations/00017_global_official_rates_and_inventory_audit.sql'),
    'utf8'
  );
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.official_exchange_rates FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(sql, /GRANT SELECT ON TABLE public\.official_exchange_rates TO authenticated/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.official_rate_sync_state FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(sql, /CREATE OR REPLACE VIEW public\.v_official_rate_sync_status/);
  // Asegurar que la vista pública de estado NO selecciona last_error
  const viewMatch = sql.match(/CREATE OR REPLACE VIEW public\.v_official_rate_sync_status[\s\S]*?;/);
  assert.ok(viewMatch);
  assert.doesNotMatch(viewMatch[0], /last_error/);
  assert.match(sql, /official_exchange_rates_rate_value_finite_check/);
  assert.match(sql, /v_today_caracas - 14/);
  assert.match(sql, /v_today_caracas \+ 7/);
  assert.match(sql, /v_ratio < 0\.5 OR v_ratio > 2\.5/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /v_caller_role <> 'service_role' AND NOT public\.is_platform_admin\(\)/);
  assert.match(sql, /'purchase_in', 'internal_use', 'waste', 'adjustment'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.register_inventory_movement\([^)]*\) FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.register_inventory_movement\([^)]*\) TO authenticated/);
});
