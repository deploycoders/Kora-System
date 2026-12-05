import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMockSupabase, installWebTestHooks, testState } from './_harness.mjs';

installWebTestHooks();

const route = await import('../src/app/api/internal/official-rates/sync/route.ts');
const USER = { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', email: 'platform@kora.test', user_metadata: {} };

function quota({ reserved, used, remaining, availableAt = null }) {
  return {
    data: {
      authorized: true,
      reserved,
      attempts_used: used,
      attempts_remaining: remaining,
      available_at: availableAt,
    },
    error: null,
  };
}

function localEffectiveDate() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function providerResponse(status = 200) {
  return new Response(JSON.stringify({
    USD: 52.4,
    EUR: 56.8,
    effective_date: localEffectiveDate(),
    updated_at: new Date().toISOString(),
  }), { status, headers: { 'content-type': 'application/json' } });
}

test('GET de cuota requiere platform_admin; anónimo y usuario normal no reciben cuota', async () => {
  testState.supabaseClient = createMockSupabase({ user: null });
  const anonymous = await route.GET(new Request('http://localhost/api/internal/official-rates/sync'));
  assert.equal(anonymous.status, 401);

  const regular = createMockSupabase({ user: USER, isPlatformAdmin: false });
  testState.supabaseClient = regular;
  const forbidden = await route.GET(new Request('http://localhost/api/internal/official-rates/sync'));
  assert.equal(forbidden.status, 403);
  assert.equal(regular.rpcCalls.some(({ fn }) => fn === 'reserve_official_rate_sync_attempt'), false);
});

test('el estado refleja la liberación de una plaza cuando expira el intento más antiguo', async () => {
  let reads = 0;
  const mock = createMockSupabase({
    user: USER,
    isPlatformAdmin: true,
    rpcResponses: {
      reserve_official_rate_sync_attempt: async ({ p_reserve }) => {
        assert.equal(p_reserve, false);
        reads += 1;
        return reads === 1
          ? quota({ reserved: false, used: 3, remaining: 0, availableAt: '2026-12-05T19:00:00Z' })
          : quota({ reserved: false, used: 2, remaining: 1 });
      },
    },
  });
  testState.supabaseClient = mock;

  const beforeExpiry = await route.GET(new Request('http://localhost/api/internal/official-rates/sync'));
  assert.equal((await beforeExpiry.json()).quota.attempts_remaining, 0);
  const afterExpiry = await route.GET(new Request('http://localhost/api/internal/official-rates/sync'));
  const state = await afterExpiry.json();
  assert.equal(afterExpiry.status, 200);
  assert.equal(state.quota.attempts_used, 2);
  assert.equal(state.quota.attempts_remaining, 1);
  assert.equal(state.quota.available_at, null);
});

test('POST manual reserva cuota antes del proveedor y devuelve fecha efectiva, resultado y disponibilidad', async () => {
  const order = [];
  const mock = createMockSupabase({
    user: USER,
    isPlatformAdmin: true,
    rpcResponses: {
      reserve_official_rate_sync_attempt: async ({ p_reserve }) => {
        assert.equal(p_reserve, true);
        order.push('reserve');
        return quota({ reserved: true, used: 1, remaining: 2 });
      },
      sync_official_exchange_rates: {
        data: {
          status: 'updated', bcv_usd: 'new_date', euro: 'new_date',
          inserted_rows: 2, synced_at: new Date().toISOString(),
        },
        error: null,
      },
    },
  });
  testState.supabaseClient = mock;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    order.push('provider');
    return providerResponse();
  };

  try {
    const response = await route.POST(new Request('http://localhost/api/internal/official-rates/sync', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cron: true }),
    }));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.outcome, 'updated');
    assert.equal(body.effectiveDate, localEffectiveDate());
    assert.equal(body.quota.attempts_remaining, 2);
    assert.deepEqual(order, ['reserve', 'provider']);
    assert.equal(mock.rpcCalls.find(({ fn }) => fn === 'reserve_official_rate_sync_attempt').args.p_reserve, true);
    assert.equal(mock.rpcCalls.some(({ fn }) => fn === 'sync_official_exchange_rates'), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('cuarta solicitud recibe 429 sin consultar al proveedor; intentos simultáneos se reservan antes de salir al proveedor', async () => {
  let used = 0;
  let providerCalls = 0;
  const mock = createMockSupabase({
    user: USER,
    isPlatformAdmin: true,
    rpcResponses: {
      reserve_official_rate_sync_attempt: async ({ p_reserve }) => {
        assert.equal(p_reserve, true);
        used += 1;
        return used <= 3
          ? quota({ reserved: true, used, remaining: 3 - used, availableAt: used === 3 ? '2026-12-05T20:00:00Z' : null })
          : quota({ reserved: false, used: 3, remaining: 0, availableAt: '2026-12-05T20:00:00Z' });
      },
    },
  });
  testState.supabaseClient = mock;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    providerCalls += 1;
    return new Response('unavailable', { status: 503 });
  };

  try {
    const responses = await Promise.all(Array.from({ length: 4 }, () => route.POST(
      new Request('http://localhost/api/internal/official-rates/sync', { method: 'POST' })
    )));
    assert.equal(responses.filter((response) => response.status === 502).length, 3);
    const limited = responses.find((response) => response.status === 429);
    assert.ok(limited);
    const limitedBody = await limited.json();
    assert.equal(limitedBody.code, 'RATE_LIMITED');
    assert.equal(limitedBody.quota.attempts_remaining, 0);
    assert.ok(limitedBody.quota.available_at);
    assert.equal(used, 4); // tres reservas concedidas y una consulta denegada
    assert.equal(providerCalls, 1); // single-flight comparte un solo fetch entre las reservas concedidas
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('el fallo del proveedor conserva la cuota consumida y el endpoint no expone el error interno', async () => {
  const mock = createMockSupabase({
    user: USER,
    isPlatformAdmin: true,
    rpcResponses: {
      reserve_official_rate_sync_attempt: quota({ reserved: true, used: 2, remaining: 1 }),
    },
  });
  testState.supabaseClient = mock;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('private upstream diagnostic', { status: 503 });

  try {
    const response = await route.POST(new Request('http://localhost/api/internal/official-rates/sync', { method: 'POST' }));
    const body = await response.json();
    assert.equal(response.status, 502);
    assert.equal(body.code, 'PROVIDER_ERROR');
    assert.equal(body.quota.attempts_remaining, 1);
    assert.doesNotMatch(JSON.stringify(body), /private upstream diagnostic/i);
    assert.equal(mock.rpcCalls.some(({ fn }) => fn === 'record_official_rate_sync_failure'), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('cron autenticado no reserva cuota ni depende de datos enviados por el navegador', async () => {
  const env = {
    url: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    syncSecret: process.env.KORA_RATES_SYNC_SECRET,
    cronSecret: process.env.CRON_SECRET,
  };
  process.env.SUPABASE_URL = 'http://localhost:54321';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  process.env.KORA_RATES_SYNC_SECRET = 'test-cron-secret';
  delete process.env.CRON_SECRET;
  const mock = createMockSupabase({ user: USER, isPlatformAdmin: true });
  testState.supabaseClient = mock;
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('bcv.today')) return providerResponse();
    if (url.includes('/rest/v1/rpc/sync_official_exchange_rates')) {
      return Response.json({
        status: 'updated', bcv_usd: 'new_date', euro: 'new_date',
        inserted_rows: 2, synced_at: new Date().toISOString(),
      });
    }
    throw new Error('Ruta de red inesperada');
  };

  try {
    const response = await route.POST(new Request('http://localhost/api/internal/official-rates/sync', {
      method: 'POST',
      headers: { authorization: 'Bearer test-cron-secret' },
      body: JSON.stringify({ force: true }),
    }));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.outcome, 'skipped_schedule');
    assert.equal(mock.rpcCalls.some(({ fn }) => fn === 'reserve_official_rate_sync_attempt'), false);
    assert.deepEqual(calls, []);
  } finally {
    globalThis.fetch = originalFetch;
    if (env.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = env.url;
    if (env.serviceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceKey;
    if (env.syncSecret === undefined) delete process.env.KORA_RATES_SYNC_SECRET; else process.env.KORA_RATES_SYNC_SECRET = env.syncSecret;
    if (env.cronSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = env.cronSecret;
  }
});

test('migración de cuota usa lock global, ventana móvil, autorización PostgreSQL y privilegios restringidos', () => {
  const sql = readFileSync(resolve(process.cwd(), '../../supabase/migrations/00020_global_official_rate_manual_quota.sql'), 'utf8');
  const functionBody = sql.match(/CREATE OR REPLACE FUNCTION public\.reserve_official_rate_sync_attempt[\s\S]*?\$function\$;/)?.[0];
  assert.ok(functionBody);
  assert.match(functionBody, /SECURITY DEFINER/);
  assert.match(functionBody, /SET search_path TO 'pg_catalog', 'public'/);
  assert.match(functionBody, /auth\.uid\(\) IS NULL/);
  assert.match(functionBody, /NOT public\.is_platform_admin\(\)/);
  assert.match(functionBody, /pg_advisory_xact_lock/);
  assert.match(functionBody, /interval '60 minutes'/);
  assert.match(functionBody, /v_attempts_used < 3/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.official_rate_manual_sync_attempts FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.reserve_official_rate_sync_attempt\(boolean\)[\s\S]*?FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.reserve_official_rate_sync_attempt\(boolean\)[\s\S]*?TO authenticated/);
  assert.doesNotMatch(sql, /user_id|email|secret|token/i);
});

test('la pantalla global de tasas tiene protección platform_admin heredada y estados de carga y cuota', () => {
  const page = readFileSync(resolve(process.cwd(), 'src/app/platform/rates/page.tsx'), 'utf8');
  const component = readFileSync(resolve(process.cwd(), 'src/app/platform/_components/ManualOfficialRateSync.tsx'), 'utf8');
  const layout = readFileSync(resolve(process.cwd(), 'src/app/platform/layout.tsx'), 'utf8');
  assert.match(layout, /requirePlatformAdmin/);
  assert.match(page, /getLatestOfficialExchangeRates/);
  assert.match(component, /Actualizar tasas oficiales/);
  assert.match(component, /attempts_remaining/);
  assert.match(component, /Límite por hora alcanzado/);
  assert.match(component, /router\.refresh\(\)/);
});
