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

const settingsActions = await import('../src/app/actions/tenant-settings.ts');
const settingsHelpers = await import(
  '../src/app/(dashboard)/configuracion/_lib/settings-helpers.ts'
);

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const USER_A = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@kora.test', user_metadata: {} };

function makeMembership(tenantId, userId, role) {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    tenant_id: tenantId,
    user_id: userId,
    role,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    tenants: {
      id: tenantId,
      name: 'Bodega Original',
      rif: 'J-30111222-3',
      default_iva: 16,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-02-01T00:00:00Z',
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
    max_users_snapshot: 5,
  };
}

function form(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, String(v));
  return fd;
}

test('SET09-01: validaciones de formularios de Negocio y Ventas y cálculo de campos modificados', () => {
  const badBusiness = settingsHelpers.validateBusinessForm({
    name: '   ',
    rif: 'J-123',
  });
  assert.equal(badBusiness.ok, false);
  assert.ok(badBusiness.errors.name);

  const okBusiness = settingsHelpers.validateBusinessForm({
    name: '  Comercial Centro ',
    rif: ' j-12345678-9 ',
  });
  assert.equal(okBusiness.ok, true);
  assert.deepEqual(okBusiness.normalized, {
    name: 'Comercial Centro',
    rif: 'J-12345678-9',
  });

  // Diff payload solo incluye los campos efectivamente cambiados
  const diffOnlyName = settingsHelpers.buildBusinessDiffPayload(
    { name: 'Bodega Original', rif: 'J-30111222-3' },
    { name: 'Bodega Nueva', rif: 'J-30111222-3' }
  );
  assert.deepEqual(diffOnlyName, { name: 'Bodega Nueva' });
  assert.equal('rif' in diffOnlyName, false);

  const diffNone = settingsHelpers.buildBusinessDiffPayload(
    { name: 'Bodega Original', rif: 'J-30111222-3' },
    { name: 'Bodega Original', rif: 'J-30111222-3' }
  );
  assert.deepEqual(diffNone, {});
  assert.equal(
    settingsHelpers.isBusinessFormDirty(
      { name: 'Bodega Original', rif: 'J-30111222-3' },
      { name: 'Bodega Original', rif: 'J-30111222-3' }
    ),
    false
  );

  // IVA válido e inválido
  assert.deepEqual(settingsHelpers.validateDefaultIvaInput('16'), { ok: true, value: 16 });
  assert.deepEqual(settingsHelpers.validateDefaultIvaInput('8,5'), { ok: true, value: 8.5 });
  assert.equal(settingsHelpers.validateDefaultIvaInput('-1').ok, false);
  assert.equal(settingsHelpers.validateDefaultIvaInput('101').ok, false);
  assert.equal(settingsHelpers.validateDefaultIvaInput('abc').ok, false);
  assert.equal(settingsHelpers.isSalesFormDirty(16, '16'), false);
  assert.equal(settingsHelpers.isSalesFormDirty(16, '8'), true);

  assert.equal(settingsHelpers.getBusinessMonogram('Comercial La Central'), 'CL');
  assert.equal(settingsHelpers.getBusinessMonogram('Kora'), 'KO');
});

test('SET09-02: guardia de cambios sin guardar impide cambiar de categoría sin confirmación', () => {
  assert.deepEqual(
    settingsHelpers.resolveSectionNavigationDecision({
      currentSection: 'business',
      targetSection: 'business',
      hasUnsavedChanges: true,
    }),
    { action: 'noop' }
  );

  assert.deepEqual(
    settingsHelpers.resolveSectionNavigationDecision({
      currentSection: 'business',
      targetSection: 'sales',
      hasUnsavedChanges: true,
    }),
    { action: 'confirm_discard', target: 'sales' }
  );

  assert.deepEqual(
    settingsHelpers.resolveSectionNavigationDecision({
      currentSection: 'business',
      targetSection: 'appearance',
      hasUnsavedChanges: false,
    }),
    { action: 'switch', target: 'appearance' }
  );

  assert.equal(settingsHelpers.resolveInitialSettingsSection('sales'), 'sales');
  assert.equal(settingsHelpers.resolveInitialSettingsSection('inexistente'), 'business');
});

test('SET09-03: updateTenantSettingsAction soporta guardado parcial por sección y refuerza RBAC/suscripción', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // 1) Guardar únicamente IVA desde sección Ventas preserva nombre y RIF actuales del negocio
  const ownerMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
  });
  testState.supabaseClient = ownerMock;

  const ivaOnlyRes = await settingsActions.updateTenantSettingsAction(
    null,
    form({ default_iva: '8' })
  );
  assert.deepEqual(ivaOnlyRes, { success: true });
  assert.deepEqual(ownerMock.rpcCalls[0], {
    fn: 'update_tenant_settings',
    args: {
      p_tenant_id: TENANT_A,
      p_name: 'Bodega Original',
      p_rif: 'J-30111222-3',
      p_default_iva: 8,
    },
  });

  // 2) Guardar únicamente nombre desde sección Mi negocio preserva RIF e IVA actuales
  const nameOnlyRes = await settingsActions.updateTenantSettingsAction(
    null,
    form({ name: 'Bodega Renombrada', tenant_id: TENANT_B })
  );
  assert.deepEqual(nameOnlyRes, { success: true });
  assert.deepEqual(ownerMock.rpcCalls[1], {
    fn: 'update_tenant_settings',
    args: {
      p_tenant_id: TENANT_A,
      p_name: 'Bodega Renombrada',
      p_rif: 'J-30111222-3',
      p_default_iva: 16,
    },
  });

  // 3) Sin campos enviados -> error sin llamar RPC
  const emptyRes = await settingsActions.updateTenantSettingsAction(null, new FormData());
  assert.ok(emptyRes.error);
  assert.equal(ownerMock.rpcCalls.length, 2);

  // 4) Admin permitido
  const adminMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'admin') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
  });
  testState.supabaseClient = adminMock;
  const adminRes = await settingsActions.updateTenantSettingsAction(
    null,
    form({ rif: 'J-99999999-0' })
  );
  assert.deepEqual(adminRes, { success: true });
  assert.equal(adminMock.rpcCalls.length, 1);

  // 5) Cajero y Almacén bloqueados en servidor
  for (const role of ['cajero', 'almacen']) {
    const blockedMock = createMockSupabase({
      user: USER_A,
      membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, role) },
      subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    });
    testState.supabaseClient = blockedMock;
    const res = await settingsActions.updateTenantSettingsAction(
      null,
      form({ default_iva: '0' })
    );
    assert.ok(res.error);
    assert.equal(blockedMock.rpcCalls.length, 0);
  }

  // 6) Suscripción inactiva bloqueada en servidor
  const inactiveSubMock = createMockSupabase({
    user: USER_A,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, USER_A.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A, 'suspended') },
  });
  testState.supabaseClient = inactiveSubMock;
  const subBlocked = await settingsActions.updateTenantSettingsAction(
    null,
    form({ name: 'Intento' })
  );
  assert.ok(subBlocked.error);
  assert.equal(inactiveSubMock.rpcCalls.length, 0);
});

test('SET09-04: auditoría de arquitectura, seguridad y Design System del módulo Configuración', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const configDir = path.join(repoRoot, 'apps/web/src/app/(dashboard)/configuracion');

  assert.equal(fs.existsSync(path.join(configDir, 'page.tsx')), true);
  assert.equal(fs.existsSync(path.join(configDir, 'loading.tsx')), true);
  assert.equal(fs.existsSync(path.join(configDir, 'error.tsx')), true);
  assert.equal(settingsHelpers.LOGO_CAPABILITY_STATUS.uploadSupported, false);

  for (const rel of [
    'page.tsx',
    '_components/SettingsWorkspace.tsx',
    '_components/BusinessSettingsSection.tsx',
    '_components/SalesSettingsSection.tsx',
    '_components/ReadOnlySettingsSections.tsx',
  ]) {
    const src = fs.readFileSync(path.join(configDir, rel), 'utf8');
    // Prohibido selector de archivo falso para logotipo sin persistencia real
    assert.doesNotMatch(src, /type="file"/, `${rel} no debe mostrar selector de imagen sin persistencia`);
    // Prohibido confirm/alert nativos del navegador
    assert.doesNotMatch(src, /\bwindow\.(confirm|alert)\b/, `${rel} debe usar ConfirmDialog y notify`);
    // Prohibido hardcodear bg-white o border-slate-* (rompe Dark Mode)
    assert.doesNotMatch(src, /\bbg-white\b|\bborder-slate-/, `${rel} debe usar tokens semánticos Kora`);
  }

  const workspaceSrc = fs.readFileSync(
    path.join(configDir, '_components/SettingsWorkspace.tsx'),
    'utf8'
  );
  assert.match(workspaceSrc, /ConfirmDialog/);
  assert.match(workspaceSrc, /beforeunload/);
});
