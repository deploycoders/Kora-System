import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMockSupabase, installWebTestHooks, testState } from './_harness.mjs';

installWebTestHooks();

const platformActions = await import('../src/app/actions/platform.ts');
const subscriptionsRoute = await import('../src/app/api/platform/subscriptions/route.ts');
const {
  estimateSubscriptionChangePreview,
  formatSubscriptionStatusLabel,
  resolveTenantSubscriptionOverview,
} = await import('@kora/domain');

const ADMIN_USER = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'admin@kora.test',
  user_metadata: {},
};

const REGULAR_USER = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  email: 'owner@tenant.test',
  user_metadata: {},
};

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const OPTION_PRO_ID = '22222222-2222-4222-8222-222222222222';
const OPTION_ENTERPRISE_ID = '33333333-3333-4333-8333-333333333333';

function buildFormData(entries) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined) {
      fd.append(key, String(value));
    }
  }
  return fd;
}

test('SUB-01: cambio inmediato envía la firma de 4 parámetros con p_mode = immediate y revalida vistas', async () => {
  const mock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    rpcResponses: {
      platform_replace_subscription: { data: 'sub-immediate-1', error: null },
    },
  });
  testState.supabaseClient = mock;

  const fd = buildFormData({
    tenant_id: TENANT_ID,
    billing_option_id: OPTION_PRO_ID,
    mode: 'immediate',
    notes: 'Upgrade solicitado por el cliente',
  });

  const res = await platformActions.replaceSubscriptionAction(null, fd);
  assert.equal(res.success, true);
  assert.equal(res.id, 'sub-immediate-1');

  const rpcCall = mock.rpcCalls.find((call) => call.fn === 'platform_replace_subscription');
  assert.ok(rpcCall);
  assert.deepEqual(rpcCall.args, {
    p_tenant_id: TENANT_ID,
    p_billing_option_id: OPTION_PRO_ID,
    p_notes: 'Upgrade solicitado por el cliente',
    p_mode: 'immediate',
  });
});

test('SUB-02: cambio programado envía la firma de 4 parámetros con p_mode = scheduled y p_notes null si está vacío', async () => {
  const mock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    rpcResponses: {
      platform_replace_subscription: { data: 'sub-scheduled-1', error: null },
    },
  });
  testState.supabaseClient = mock;

  const fd = buildFormData({
    tenant_id: TENANT_ID,
    billing_option_id: OPTION_ENTERPRISE_ID,
    mode: 'scheduled',
    notes: '   ',
  });

  const res = await platformActions.replaceSubscriptionAction(null, fd);
  assert.equal(res.success, true);
  assert.equal(res.id, 'sub-scheduled-1');

  const rpcCall = mock.rpcCalls.find((call) => call.fn === 'platform_replace_subscription');
  assert.ok(rpcCall);
  assert.deepEqual(rpcCall.args, {
    p_tenant_id: TENANT_ID,
    p_billing_option_id: OPTION_ENTERPRISE_ID,
    p_notes: null,
    p_mode: 'scheduled',
  });
});

test('SUB-03: validación rechaza modalidades inválidas u omitidas antes de invocar el RPC', async () => {
  const mock = createMockSupabase({ user: ADMIN_USER, isPlatformAdmin: true });
  testState.supabaseClient = mock;

  for (const invalidMode of [undefined, '', 'instant', 'now', 'delayed', 'scheduled_extra']) {
    const fd = buildFormData({
      tenant_id: TENANT_ID,
      billing_option_id: OPTION_PRO_ID,
      mode: invalidMode,
    });
    const res = await platformActions.replaceSubscriptionAction(null, fd);
    assert.equal(res.success, undefined);
    assert.match(res.error ?? '', /modalidad.*no es válida/i);
  }

  assert.equal(
    mock.rpcCalls.filter((call) => call.fn === 'platform_replace_subscription').length,
    0
  );

  // API POST /api/platform/subscriptions también rechaza applyMode inválido con 400
  const badReq = new Request('http://localhost/api/platform/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: 'replace',
      applyMode: 'instant',
      tenantId: TENANT_ID,
      billingOptionId: OPTION_PRO_ID,
    }),
  });
  const badRes = await subscriptionsRoute.POST(badReq);
  assert.equal(badRes.status, 400);
  assert.equal(
    mock.rpcCalls.filter((call) => call.fn === 'platform_replace_subscription').length,
    0
  );
});

test('SUB-04: rechaza usuarios no autenticados o que no sean platform_admin sin ejecutar el RPC', async () => {
  // Usuario autenticado pero sin rol global platform_admin
  const nonAdminMock = createMockSupabase({ user: REGULAR_USER, isPlatformAdmin: false });
  testState.supabaseClient = nonAdminMock;

  const fd = buildFormData({
    tenant_id: TENANT_ID,
    billing_option_id: OPTION_PRO_ID,
    mode: 'immediate',
  });
  const actionRes = await platformActions.replaceSubscriptionAction(null, fd);
  assert.equal(actionRes.success, undefined);
  assert.ok(actionRes.error);
  assert.equal(
    nonAdminMock.rpcCalls.filter((call) => call.fn === 'platform_replace_subscription').length,
    0
  );

  const apiReq = new Request('http://localhost/api/platform/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: 'replace',
      applyMode: 'immediate',
      tenantId: TENANT_ID,
      billingOptionId: OPTION_PRO_ID,
    }),
  });
  const apiRes = await subscriptionsRoute.POST(apiReq);
  assert.equal(apiRes.status, 403);

  // Usuario sin sesión
  const anonMock = createMockSupabase({ user: null, isPlatformAdmin: false });
  testState.supabaseClient = anonMock;
  const anonRes = await platformActions.replaceSubscriptionAction(null, fd);
  assert.equal(anonRes.success, undefined);
  assert.ok(anonRes.error);
});

test('SUB-05: errores del servidor (suspensión, permisos, fallo RPC) se mapean de forma segura y clara', async () => {
  const suspendedMock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    rpcResponses: {
      platform_replace_subscription: {
        data: null,
        error: {
          code: 'P0001',
          message:
            'La suscripción está suspendida. Debes resolver la suspensión antes de renovarla o cambiarla.',
        },
      },
    },
  });
  testState.supabaseClient = suspendedMock;

  const fd = buildFormData({
    tenant_id: TENANT_ID,
    billing_option_id: OPTION_PRO_ID,
    mode: 'immediate',
  });
  const suspendedRes = await platformActions.replaceSubscriptionAction(null, fd);
  assert.equal(suspendedRes.success, undefined);
  assert.match(suspendedRes.error ?? '', /suspendida/i);

  // Error interno de BD no filtra detalles SQL crudos
  const internalMock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    rpcResponses: {
      platform_replace_subscription: {
        data: null,
        error: {
          code: 'XX000',
          message: 'internal postgres failure relation tenant_subscriptions',
        },
      },
    },
  });
  testState.supabaseClient = internalMock;

  const internalRes = await platformActions.replaceSubscriptionAction(null, fd);
  assert.equal(internalRes.success, undefined);
  assert.ok(internalRes.error);
  assert.equal(/tenant_subscriptions/i.test(internalRes.error), false);
});

test('SUB-06: API POST /api/platform/subscriptions soporta applyMode immediate/scheduled y mantiene compatibilidad por defecto', async () => {
  const mock = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    rpcResponses: {
      platform_replace_subscription: { data: 'sub-api-1', error: null },
    },
  });
  testState.supabaseClient = mock;

  // Inmediato
  const immediateReq = new Request('http://localhost/api/platform/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: 'replace',
      applyMode: 'immediate',
      tenantId: TENANT_ID,
      billingOptionId: OPTION_PRO_ID,
      notes: 'Cambio vía API',
    }),
  });
  const immediateRes = await subscriptionsRoute.POST(immediateReq);
  assert.equal(immediateRes.status, 201);

  // Compatibilidad sin applyMode -> delega a scheduled
  const defaultReq = new Request('http://localhost/api/platform/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: 'replace',
      tenantId: TENANT_ID,
      billingOptionId: OPTION_ENTERPRISE_ID,
    }),
  });
  const defaultRes = await subscriptionsRoute.POST(defaultReq);
  assert.equal(defaultRes.status, 201);

  const replaceCalls = mock.rpcCalls.filter((c) => c.fn === 'platform_replace_subscription');
  assert.equal(replaceCalls.length, 2);
  assert.equal(replaceCalls[0].args.p_mode, 'immediate');
  assert.equal(replaceCalls[1].args.p_mode, 'scheduled');
});

test('SUB-07: sustitución de programación pendiente no acumula períodos y migración 00018 sincroniza ambas firmas y permisos', () => {
  const now = new Date('2026-05-10T10:00:00.000Z');
  const active = {
    id: 'sub-1',
    status: 'active',
    is_current: false,
    starts_at: '2026-05-01T10:00:00.000Z',
    expires_at: '2026-06-01T10:00:00.000Z',
  };
  const existingPending = {
    id: 'sub-2',
    status: 'pending',
    is_current: true,
    starts_at: '2026-06-01T10:00:00.000Z',
    expires_at: '2026-07-01T10:00:00.000Z',
  };

  const overview = resolveTenantSubscriptionOverview([existingPending, active], now);
  assert.equal(overview.effective?.id, 'sub-1');
  assert.equal(overview.pendingChange?.id, 'sub-2');

  // Reprogramar debe iniciar el 01/06 (vencimiento del plan activo), NO el 01/07
  const preview = estimateSubscriptionChangePreview({
    effective: overview.effective,
    pendingChange: overview.pendingChange,
    durationMonths: 1,
    mode: 'scheduled',
    now,
  });
  assert.equal(preview.startsAt.toISOString(), '2026-06-01T10:00:00.000Z');
  assert.equal(preview.expiresAt.toISOString(), '2026-07-01T10:00:00.000Z');
  assert.equal(preview.replacesPending, true);

  // Verificación estática de migración 00018
  const sqlPath = resolve(
    process.cwd(),
    '../../supabase/migrations/00018_platform_replace_subscription_modes.sql'
  );
  const sql = readFileSync(sqlPath, 'utf8');

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.platform_replace_subscription\(\s*p_tenant_id uuid,\s*p_billing_option_id uuid,\s*p_notes text,\s*p_mode text\s*\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.platform_replace_subscription\(\s*p_tenant_id uuid,\s*p_billing_option_id uuid,\s*p_notes text DEFAULT NULL::text\s*\)/);
  assert.match(sql, /'scheduled'::text/);
  assert.match(sql, /v_mode NOT IN \('immediate', 'scheduled'\)/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path TO 'pg_catalog', 'public'/);
  assert.match(sql, /public\.is_platform_admin\(\)/);
  assert.match(sql, /status = 'suspended'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.platform_replace_subscription\(uuid, uuid, text\)\s+FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.platform_replace_subscription\(uuid, uuid, text\)\s+TO authenticated;/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.platform_replace_subscription\(uuid, uuid, text, text\)\s+FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.platform_replace_subscription\(uuid, uuid, text, text\)\s+TO authenticated;/);
  assert.equal(/GRANT EXECUTE.*TO\s+service_role/i.test(sql), false);
});

test('SUB-08: UI de cambio de suscripción usa diálogo Kora, confirmación inmediata completa, prevención de doble envío y sin alert/confirm', () => {
  const formSrc = readFileSync(
    resolve(process.cwd(), 'src/app/platform/_components/SubscriptionReplaceForm.tsx'),
    'utf8'
  );
  const pageSrc = readFileSync(
    resolve(process.cwd(), 'src/app/platform/subscriptions/page.tsx'),
    'utf8'
  );

  for (const [name, src] of [
    ['SubscriptionReplaceForm.tsx', formSrc],
    ['subscriptions/page.tsx', pageSrc],
  ]) {
    assert.equal(
      /window\.(alert|confirm|prompt)\s*\(|Swal\./i.test(src),
      false,
      `${name} no debe usar alert, confirm ni SweetAlert2`
    );
    assert.equal(
      /\[var\(--/.test(src),
      false,
      `${name} debe usar sintaxis canónica Tailwind v4`
    );
    assert.equal(/text-\[10px\]/.test(src), false, `${name} no debe usar tipografía menor a 11px`);
  }

  // Prevención de doble envío y diálogo de confirmación explícito
  assert.match(formSrc, /submittingRef/);
  assert.match(formSrc, /confirmImmediateOpen/);
  assert.match(formSrc, /<Dialog/);
  assert.match(formSrc, /notify\.(success|error)/);

  // Elementos requeridos en confirmación inmediata
  assert.match(formSrc, />Negocio</);
  assert.match(formSrc, />Plan actual</);
  assert.match(formSrc, />Nuevo plan</);
  assert.match(formSrc, />Inicio inmediato</);
  assert.match(formSrc, />Duración y vencimiento estimado</);
  assert.match(formSrc, /tiempo restante/i);
  assert.match(formSrc, /Programar cambio/);
  assert.match(formSrc, /Aplicar ahora/);

  // Presentación correcta de estados en español
  assert.equal(formatSubscriptionStatusLabel('pending'), 'Programada');
  assert.match(pageSrc, /Cambio programado pendiente/);
});
