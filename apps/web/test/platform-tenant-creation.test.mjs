import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockSupabase, installWebTestHooks, testState } from './_harness.mjs';

installWebTestHooks();

const platformActions = await import('../src/app/actions/platform.ts');
const tenantsRoute = await import('../src/app/api/platform/tenants/route.ts');
const {
  provisionPlatformTenantService,
  resolveProvisioningIdempotencyKey,
} = await import('../src/lib/platform/tenant-provisioning-service.ts');
const {
  activateExistingUserWithCodeService,
  activateNewUserWithCodeService,
  inspectActivationCodeService,
  resetInFlightActivationLocks,
} = await import('../src/lib/invitations/activation-service.ts');
const { createAuthAdminGatewayWithClient } = await import(
  '../src/lib/supabase/auth-admin.ts'
);

const ADMIN_USER = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'platform-admin@kora.test',
  user_metadata: {},
};

const PLAN_ACTIVE_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_INACTIVE_ID = '22222222-2222-4222-8222-222222222222';
const OPTION_ACTIVE_ID = '33333333-3333-4333-8333-333333333333';
const OPTION_INACTIVE_ID = '44444444-4444-4444-8444-444444444444';
const OPTION_INACTIVE_PLAN_ID = '55555555-5555-4555-8555-555555555555';
const TENANT_EXISTING_ID = '66666666-6666-4666-8666-666666666666';
const TENANT_NEW_ID = '77777777-7777-4777-8777-777777777777';
const OWNER_EXISTING_ID = '88888888-8888-4888-8888-888888888888';
const OWNER_NEW_ID = '99999999-9999-4999-8999-999999999999';
const OWNER_CODE = 'KORA-ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-6789';

function createInMemoryAuthAdmin(initialUsers = []) {
  const users = initialUsers.map((u) => ({
    passwordHash: u.passwordHash ?? 'existing-secret-hash-v1',
    ...u,
  }));
  const calls = [];
  let seq = 1;

  return {
    users,
    calls,
    async findAuthUsersByEmail(email) {
      calls.push({ op: 'findAuthUsersByEmail', email });
      const normalized = email.trim().toLowerCase();
      return {
        ok: true,
        users: users
          .filter((u) => u.email.trim().toLowerCase() === normalized)
          .map((u) => ({
            id: u.id,
            email: u.email,
            emailConfirmed: u.emailConfirmed,
            pendingOwnerActivation: u.pendingOwnerActivation,
          })),
      };
    },
    async createConfirmedAuthUser({ email, password, fullName }) {
      calls.push({ op: 'createConfirmedAuthUser', email, fullName });
      const normalized = email.trim().toLowerCase();
      if (users.some((u) => u.email === normalized)) {
        return { ok: false, alreadyExists: true, message: 'already_exists' };
      }
      const userId = `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
      users.push({
        id: userId,
        email: normalized,
        emailConfirmed: true,
        pendingOwnerActivation: false,
        passwordHash: `hash:${password}`,
        fullName,
      });
      return { ok: true, userId, email: normalized };
    },
    async createProvisionedOwnerAuthUser({ email }) {
      calls.push({ op: 'createProvisionedOwnerAuthUser', email });
      const normalized = email.trim().toLowerCase();
      if (users.some((u) => u.email === normalized)) {
        return { ok: false, alreadyExists: true, message: 'already_exists' };
      }
      const userId = OWNER_NEW_ID;
      users.push({
        id: userId,
        email: normalized,
        emailConfirmed: true,
        pendingOwnerActivation: true,
        passwordHash: 'unshared-bootstrap-hash',
        fullName: '',
      });
      return { ok: true, userId, email: normalized };
    },
    async completePendingOwnerActivation({ email, password, fullName }) {
      calls.push({ op: 'completePendingOwnerActivation', email, fullName });
      const normalized = email.trim().toLowerCase();
      const matches = users.filter((u) => u.email === normalized);
      if (matches.length === 0) {
        return { ok: false, reason: 'not_found', message: 'No encontrada' };
      }
      if (matches.length > 1) {
        return { ok: false, reason: 'ambiguous', message: 'Ambigua' };
      }
      const target = matches[0];
      if (!target.pendingOwnerActivation) {
        return {
          ok: false,
          reason: 'not_pending_owner',
          message:
            'Esta cuenta ya tiene credenciales activas. Inicia sesión con tu contraseña actual de Kora.',
        };
      }
      target.passwordHash = `hash:${password}`;
      target.fullName = fullName;
      target.pendingOwnerActivation = false;
      return { ok: true, userId: target.id, email: target.email };
    },
    async revertPendingOwnerActivation(userId) {
      calls.push({ op: 'revertPendingOwnerActivation', userId });
      const target = users.find((u) => u.id === userId);
      if (target) {
        target.pendingOwnerActivation = true;
        target.passwordHash = 'unshared-bootstrap-hash-reverted';
      }
      return { ok: true };
    },
    async deleteAuthUserForCompensation(userId) {
      calls.push({ op: 'deleteAuthUserForCompensation', userId });
      const idx = users.findIndex((u) => u.id === userId);
      if (idx >= 0) users.splice(idx, 1);
      return { ok: true };
    },
  };
}

function baseCatalogMocks() {
  return {
    plansById: {
      [PLAN_ACTIVE_ID]: {
        id: PLAN_ACTIVE_ID,
        code: 'basico',
        name: 'Plan Básico',
        max_users: 1,
        is_active: true,
      },
      [PLAN_INACTIVE_ID]: {
        id: PLAN_INACTIVE_ID,
        code: 'legacy',
        name: 'Plan Inactivo',
        max_users: 5,
        is_active: false,
      },
    },
    billingOptions: [
      {
        id: OPTION_ACTIVE_ID,
        plan_id: PLAN_ACTIVE_ID,
        billing_period: 'monthly',
        duration_months: 1,
        currency_code: 'USDT',
        price_amount: 30,
        is_active: true,
      },
      {
        id: OPTION_INACTIVE_ID,
        plan_id: PLAN_ACTIVE_ID,
        billing_period: 'annual',
        duration_months: 12,
        currency_code: 'USD',
        price_amount: 300,
        is_active: false,
      },
      {
        id: OPTION_INACTIVE_PLAN_ID,
        plan_id: PLAN_INACTIVE_ID,
        billing_period: 'monthly',
        duration_months: 1,
        currency_code: 'USD',
        price_amount: 20,
        is_active: true,
      },
    ],
  };
}

test.beforeEach(() => {
  resetInFlightActivationLocks();
});

test('1) Propietario con correo nuevo: crea Auth sin SMTP, crea negocio+owner+suscripción, emite código GAP-04 y completa activación en /activar-acceso', async () => {
  const authAdmin = createInMemoryAuthAdmin([]);
  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    rpcResponses: {
      platform_create_tenant: { data: TENANT_NEW_ID, error: null },
      create_tenant_invitation: {
        data: {
          invitation_id: 'inv-owner-1',
          tenant_id: TENANT_NEW_ID,
          email: 'dueno.nuevo@tienda.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          activation_code: OWNER_CODE,
          invite_token: OWNER_CODE,
        },
        error: null,
      },
    },
  });

  testState.supabaseClient = mockSupabase;
  testState.authAdminGateway = authAdmin;

  const fd = new FormData();
  fd.append('name', 'Bodegón El Sol');
  fd.append('owner_email', 'Dueno.Nuevo@Tienda.Test');
  fd.append('billing_option_id', OPTION_ACTIVE_ID);
  fd.append('rif', 'J-50000123-4');
  fd.append('default_iva', '16');

  const actionRes = await platformActions.createPlatformTenantAction(null, fd);
  assert.equal(actionRes.success, true);
  assert.equal(actionRes.id, TENANT_NEW_ID);
  assert.equal(actionRes.ownerMode, 'provisioned_new_account');
  assert.equal(actionRes.activation?.role, 'owner');
  assert.equal(actionRes.activation?.activation_code, OWNER_CODE);

  // Verificamos secuencia: lookup -> createProvisionedOwnerAuthUser -> platform_create_tenant -> create_tenant_invitation(role='owner')
  assert.deepEqual(
    authAdmin.calls.map((c) => c.op),
    ['findAuthUsersByEmail', 'createProvisionedOwnerAuthUser']
  );
  assert.deepEqual(
    mockSupabase.rpcCalls.map((c) => c.fn),
    ['is_platform_admin', 'platform_create_tenant', 'create_tenant_invitation']
  );
  assert.equal(
    mockSupabase.rpcCalls.find((c) => c.fn === 'create_tenant_invitation')?.args?.p_role,
    'owner'
  );

  // Ahora el propietario activa su cuenta con el código GAP-04 y establece su nombre y contraseña
  const ownerSupabase = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: {
        data: {
          valid: true,
          invitation_id: 'inv-owner-1',
          tenant_id: TENANT_NEW_ID,
          tenant_name: 'Bodegón El Sol',
          email: 'dueno.nuevo@tienda.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
        },
        error: null,
      },
      accept_tenant_invitation: { data: TENANT_NEW_ID, error: null },
    },
  });

  const inspected = await inspectActivationCodeService({
    supabase: ownerSupabase,
    code: OWNER_CODE,
    ipKey: '127.0.0.1',
  });
  assert.equal(inspected.ok, true);
  if (inspected.ok) {
    assert.equal(inspected.invitation.role, 'owner');
  }

  const activated = await activateNewUserWithCodeService({
    supabase: ownerSupabase,
    authAdmin,
    code: OWNER_CODE,
    tenantId: TENANT_NEW_ID,
    fullName: 'Carlos Méndez',
    password: 'MiClaveSegura2026',
    confirmPassword: 'MiClaveSegura2026',
    ipKey: '127.0.0.1',
  });
  assert.equal(activated.ok, true);
  if (activated.ok) {
    assert.equal(activated.role, 'owner');
    assert.equal(activated.tenantId, TENANT_NEW_ID);
    assert.equal(activated.signedIn, true);
  }
  assert.equal(authAdmin.users[0].pendingOwnerActivation, false);
  assert.equal(authAdmin.users[0].fullName, 'Carlos Méndez');
  assert.equal(authAdmin.users[0].passwordHash, 'hash:MiClaveSegura2026');
});

test('2) Propietario con cuenta Auth existente: reutiliza identidad sin crear cuenta ni modificar credenciales', async () => {
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: OWNER_EXISTING_ID,
      email: 'existente@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
      passwordHash: 'original-password-hash-untouched',
      fullName: 'Ana Torres',
    },
  ]);

  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    rpcResponses: {
      platform_create_tenant: { data: TENANT_NEW_ID, error: null },
    },
  });

  const res = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Farmacia Central',
      ownerEmail: 'existente@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.tenantId, TENANT_NEW_ID);
    assert.equal(res.ownerMode, 'existing_account');
    assert.equal(res.activation, null);
  }

  // Nunca crea otro usuario ni llama a create_tenant_invitation ni toca contraseña
  assert.deepEqual(
    authAdmin.calls.map((c) => c.op),
    ['findAuthUsersByEmail']
  );
  assert.equal(authAdmin.users.length, 1);
  assert.equal(authAdmin.users[0].passwordHash, 'original-password-hash-untouched');
  assert.deepEqual(
    mockSupabase.rpcCalls.map((c) => c.fn),
    ['platform_create_tenant']
  );
});

test('3) Propietario existente que ya pertenece a otro negocio: conserva sus demás negocios y membresías intactas al crear el nuevo', async () => {
  const existingMemberships = [
    { tenant_id: TENANT_EXISTING_ID, user_id: OWNER_EXISTING_ID, role: 'owner', is_active: true },
  ];
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: OWNER_EXISTING_ID,
      email: 'multi.owner@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
      passwordHash: 'multi-owner-hash',
    },
  ]);

  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    tenants: [
      {
        id: TENANT_EXISTING_ID,
        name: 'Sucursal Norte',
        rif: 'J-11111111-1',
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ],
    platformAuditLogs: [
      {
        id: 'log-1',
        tenant_id: TENANT_EXISTING_ID,
        entity_id: TENANT_EXISTING_ID,
        action: 'tenant.created',
        created_at: new Date().toISOString(),
        metadata: {
          owner_user_id: OWNER_EXISTING_ID,
          billing_option_id: OPTION_ACTIVE_ID,
        },
      },
    ],
    rpcResponses: {
      platform_create_tenant: () => {
        existingMemberships.push({
          tenant_id: TENANT_NEW_ID,
          user_id: OWNER_EXISTING_ID,
          role: 'owner',
          is_active: true,
        });
        return { data: TENANT_NEW_ID, error: null };
      },
    },
  });

  const res = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Sucursal Sur',
      rif: 'J-22222222-2',
      ownerEmail: 'multi.owner@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.tenantId, TENANT_NEW_ID);
    assert.equal(res.ownerMode, 'existing_account');
  }
  assert.equal(existingMemberships.length, 2);
  assert.equal(existingMemberships[0].tenant_id, TENANT_EXISTING_ID);
  assert.equal(existingMemberships[1].tenant_id, TENANT_NEW_ID);
  assert.equal(authAdmin.users[0].passwordHash, 'multi-owner-hash');
});

test('4) Correo con coincidencias ambiguas: rechaza de forma segura sin elegir arbitrariamente ni crear negocio', async () => {
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: 'aaaa1111-1111-4111-8111-111111111111',
      email: 'duplicado@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
    },
    {
      id: 'bbbb2222-2222-4222-8222-222222222222',
      email: 'duplicado@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
    },
  ]);

  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
  });
  testState.supabaseClient = mockSupabase;
  testState.authAdminGateway = authAdmin;

  const apiRes = await tenantsRoute.POST(
    new Request('http://localhost:3000/api/platform/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Comercio Ambiguo',
        ownerEmail: 'duplicado@kora.test',
        billingOptionId: OPTION_ACTIVE_ID,
      }),
    })
  );

  assert.equal(apiRes.status, 409);
  const body = await apiRes.json();
  assert.equal(body.error.code, 'AMBIGUOUS_OWNER_EMAIL');
  assert.match(body.error.message, /coincidencias ambiguas/i);
  // No debe filtrar UUIDs ni correos internos
  assert.equal(body.error.message.includes('aaaa1111'), false);
  // Nunca llamó a platform_create_tenant ni creó otro usuario Auth
  assert.deepEqual(
    mockSupabase.rpcCalls.map((c) => c.fn),
    ['is_platform_admin']
  );
  assert.equal(authAdmin.users.length, 2);
});

test('5) Opción de facturación inválida o inactiva (o plan inactivo): rechaza antes de tocar Auth Admin', async () => {
  const authAdmin = createInMemoryAuthAdmin([]);
  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
  });

  // 5a. Opción inactiva
  const inactiveOptionRes = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Tienda Opción Inactiva',
      ownerEmail: 'nuevo@tienda.test',
      billingOptionId: OPTION_INACTIVE_ID,
    },
  });
  assert.equal(inactiveOptionRes.ok, false);
  if (!inactiveOptionRes.ok) {
    assert.equal(inactiveOptionRes.code, 'BILLING_OPTION_INVALID');
    assert.match(inactiveOptionRes.error, /opción de facturación.*inactiva/i);
  }

  // 5b. Plan inactivo
  const inactivePlanRes = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Tienda Plan Inactivo',
      ownerEmail: 'nuevo@tienda.test',
      billingOptionId: OPTION_INACTIVE_PLAN_ID,
    },
  });
  assert.equal(inactivePlanRes.ok, false);
  if (!inactivePlanRes.ok) {
    assert.equal(inactivePlanRes.code, 'PLAN_INACTIVE');
    assert.match(inactivePlanRes.error, /plan.*inactivo/i);
  }

  // 5c. Opción inexistente
  const missingOptionRes = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Tienda Opción Inexistente',
      ownerEmail: 'nuevo@tienda.test',
      billingOptionId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    },
  });
  assert.equal(missingOptionRes.ok, false);
  if (!missingOptionRes.ok) {
    assert.equal(missingOptionRes.code, 'BILLING_OPTION_INVALID');
  }

  // CERO llamadas a Auth Admin y CERO cuentas huérfanas creadas
  assert.equal(authAdmin.calls.length, 0);
  assert.equal(authAdmin.users.length, 0);
});

test('6) Error durante la creación del negocio: compensa cuenta recién creada solo si se confirmó rollback; ante estado indeterminado NO elimina', async () => {
  // 6a. Error determinista al insertar negocio (rollback confirmado en PostgreSQL) -> compensa Auth nuevo
  const authAdminRollback = createInMemoryAuthAdmin([]);
  const mockRollback = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    rpcResponses: {
      platform_create_tenant: {
        data: null,
        error: { code: '23514', message: 'tenants_default_iva_check violation' },
      },
    },
  });

  const rollbackRes = await provisionPlatformTenantService({
    supabase: mockRollback,
    authAdmin: authAdminRollback,
    input: {
      name: 'Negocio Fallido',
      ownerEmail: 'fallo.negocio@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(rollbackRes.ok, false);
  if (!rollbackRes.ok) {
    assert.equal(rollbackRes.compensated, true);
  }
  assert.equal(authAdminRollback.users.length, 0);

  // 6b. Error con BD inalcanzable al verificar estado (incertidumbre post-commit) -> NO elimina cuenta Auth
  const authAdminUncertain = createInMemoryAuthAdmin([]);
  const mockUncertain = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    membershipsError: { code: '08006', message: 'connection lost' },
    rpcResponses: {
      platform_create_tenant: {
        data: null,
        error: { code: '08006', message: 'connection reset' },
      },
    },
  });

  const uncertainRes = await provisionPlatformTenantService({
    supabase: mockUncertain,
    authAdmin: authAdminUncertain,
    input: {
      name: 'Negocio Timeout',
      ownerEmail: 'timeout.negocio@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(uncertainRes.ok, false);
  if (!uncertainRes.ok) {
    assert.equal(uncertainRes.uncertainState, true);
    assert.equal(uncertainRes.compensated, false);
  }
  assert.equal(authAdminUncertain.users.length, 1);
  assert.equal(
    authAdminUncertain.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );
});

test('7) Error durante la asignación de membresía: rollback atómico confirmado compensa usuario nuevo y preserva usuario existente', async () => {
  // 7a. Nuevo propietario -> falla membresía (transacción PostgreSQL revierte) -> compensa Auth nuevo
  const authAdminNew = createInMemoryAuthAdmin([]);
  const mockNew = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    rpcResponses: {
      platform_create_tenant: {
        data: null,
        error: {
          code: '23505',
          message: 'duplicate key value violates unique constraint "tenant_memberships_one_owner_per_tenant_idx"',
        },
      },
    },
  });

  const resNew = await provisionPlatformTenantService({
    supabase: mockNew,
    authAdmin: authAdminNew,
    input: {
      name: 'Negocio Fallo Membresía',
      ownerEmail: 'fallo.membresia@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(resNew.ok, false);
  if (!resNew.ok) {
    assert.equal(resNew.compensated, true);
  }
  assert.equal(authAdminNew.users.length, 0);

  // 7b. Propietario existente -> falla membresía -> NUNCA elimina cuenta existente
  const authAdminExisting = createInMemoryAuthAdmin([
    {
      id: OWNER_EXISTING_ID,
      email: 'existente.membresia@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
      passwordHash: 'keep-me-safe',
    },
  ]);
  const resExisting = await provisionPlatformTenantService({
    supabase: mockNew,
    authAdmin: authAdminExisting,
    input: {
      name: 'Negocio Fallo Membresía 2',
      ownerEmail: 'existente.membresia@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(resExisting.ok, false);
  assert.equal(authAdminExisting.users.length, 1);
  assert.equal(authAdminExisting.users[0].passwordHash, 'keep-me-safe');
  assert.equal(
    authAdminExisting.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );
});

test('8) Error durante la creación de suscripción: rollback atómico confirmado compensa usuario nuevo y preserva usuario existente', async () => {
  const authAdminNew = createInMemoryAuthAdmin([]);
  const mockSubError = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    rpcResponses: {
      platform_create_tenant: {
        data: null,
        error: {
          code: 'P0001',
          message: 'El período contratado ya habría vencido.',
        },
      },
    },
  });

  const resNew = await provisionPlatformTenantService({
    supabase: mockSubError,
    authAdmin: authAdminNew,
    input: {
      name: 'Negocio Fallo Suscripción',
      ownerEmail: 'fallo.suscripcion@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(resNew.ok, false);
  if (!resNew.ok) {
    assert.equal(resNew.compensated, true);
    assert.match(resNew.error, /ya habría vencido/i);
  }
  assert.equal(authAdminNew.users.length, 0);

  const authAdminExisting = createInMemoryAuthAdmin([
    {
      id: OWNER_EXISTING_ID,
      email: 'existente.suscripcion@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
      passwordHash: 'untouched-hash-sub',
    },
  ]);

  const resExisting = await provisionPlatformTenantService({
    supabase: mockSubError,
    authAdmin: authAdminExisting,
    input: {
      name: 'Negocio Fallo Suscripción 2',
      ownerEmail: 'existente.suscripcion@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(resExisting.ok, false);
  assert.equal(authAdminExisting.users.length, 1);
  assert.equal(authAdminExisting.users[0].passwordHash, 'untouched-hash-sub');
});

test('9) Reintento después de una operación parcialmente completada: recupera sin duplicar negocio, usuario, membresía ni suscripción', async () => {
  const authAdmin = createInMemoryAuthAdmin([]);
  const createdTenants = [];
  const createdMemberships = [];
  const auditLogs = [];
  let invitationAttempts = 0;

  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    tenants: createdTenants,
    memberships: createdMemberships,
    platformAuditLogs: auditLogs,
    rpcResponses: {
      platform_create_tenant: (args) => {
        createdTenants.push({
          id: TENANT_NEW_ID,
          name: args.p_name,
          rif: args.p_rif ?? null,
          is_active: true,
          created_at: new Date().toISOString(),
          provisioning_idempotency_key: args.p_idempotency_key ?? null,
        });
        createdMemberships.push({
          id: 'mem-new-1',
          tenant_id: TENANT_NEW_ID,
          user_id: OWNER_NEW_ID,
          role: 'owner',
          is_active: true,
        });
        auditLogs.push({
          id: 'audit-new-1',
          tenant_id: TENANT_NEW_ID,
          entity_id: TENANT_NEW_ID,
          action: 'tenant.created',
          created_at: new Date().toISOString(),
          metadata: {
            owner_user_id: OWNER_NEW_ID,
            billing_option_id: args.p_billing_option_id,
            idempotency_key: args.p_idempotency_key ?? null,
          },
        });
        return { data: TENANT_NEW_ID, error: null };
      },
      create_tenant_invitation: () => {
        invitationAttempts += 1;
        if (invitationAttempts === 1) {
          // Simula fallo transitorio al emitir el código de activación tras commit del negocio
          return { data: null, error: { code: '08006', message: 'temporary timeout' } };
        }
        return {
          data: {
            invitation_id: 'inv-owner-retry',
            tenant_id: TENANT_NEW_ID,
            email: 'reintento@tienda.test',
            role: 'owner',
            delivery_channel: 'manual_code',
            expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
            activation_code: OWNER_CODE,
            invite_token: OWNER_CODE,
          },
          error: null,
        };
      },
    },
  });

  // Intento 1: crea Auth + negocio (con coma en nombre comercial) + membresía + suscripción,
  // pero falla al emitir código
  const attempt1 = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Distribuidora Café Reintento, C.A.',
      rif: 'J-99999999-9',
      ownerEmail: 'reintento@tienda.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });

  assert.equal(attempt1.ok, true);
  if (attempt1.ok) {
    assert.equal(attempt1.tenantId, TENANT_NEW_ID);
    assert.equal(attempt1.partialActivationPending, true);
    assert.equal(attempt1.activation, null);
    assert.match(attempt1.warning ?? '', /reintenta con los mismos datos/i);
  }
  assert.equal(authAdmin.users.length, 1);
  assert.equal(createdTenants.length, 1);

  // Intento 2 (Reintento): NO crea otro usuario Auth ni invoca platform_create_tenant de nuevo;
  // recupera el negocio existente (incluso con coma en el nombre) y emite el código de activación GAP-04.
  const attempt2 = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Distribuidora Café Reintento, C.A.',
      rif: 'J-99999999-9',
      ownerEmail: 'reintento@tienda.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });

  assert.equal(attempt2.ok, true);
  if (attempt2.ok) {
    assert.equal(attempt2.tenantId, TENANT_NEW_ID);
    assert.equal(attempt2.recoveredRetry, true);
    assert.equal(attempt2.partialActivationPending, undefined);
    assert.equal(attempt2.activation?.activation_code, OWNER_CODE);
  }
  // Exactamente 1 usuario Auth, 1 negocio creado y 1 sola llamada a platform_create_tenant
  assert.equal(authAdmin.users.length, 1);
  assert.equal(createdTenants.length, 1);
  assert.equal(
    mockSupabase.rpcCalls.filter((c) => c.fn === 'platform_create_tenant').length,
    1
  );
});

test('10) Una identidad existente nunca pierde ni modifica sus credenciales ni siquiera ante intento forzado de activación owner', async () => {
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: OWNER_EXISTING_ID,
      email: 'protegido@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
      passwordHash: 'immutable-existing-password-hash',
      fullName: 'Usuario Existente',
    },
  ]);

  // 10a. Alta normal con cuenta existente -> cero modificaciones
  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    rpcResponses: { platform_create_tenant: { data: TENANT_NEW_ID, error: null } },
  });
  const res = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Comercio Protegido',
      ownerEmail: 'protegido@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(res.ok, true);
  assert.equal(authAdmin.users[0].passwordHash, 'immutable-existing-password-hash');
  assert.equal(authAdmin.users[0].fullName, 'Usuario Existente');

  // 10b. Incluso si se intenta invocar activateNewUserWithCodeService con role='owner' sobre
  //      una cuenta preexistente (pendingOwnerActivation === false), se rechaza sin alterar nada.
  const attackSupabase = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: {
        data: {
          valid: true,
          invitation_id: 'inv-forced',
          tenant_id: TENANT_NEW_ID,
          tenant_name: 'Comercio Protegido',
          email: 'protegido@kora.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
        },
        error: null,
      },
    },
  });

  const forcedActivation = await activateNewUserWithCodeService({
    supabase: attackSupabase,
    authAdmin,
    code: OWNER_CODE,
    tenantId: TENANT_NEW_ID,
    fullName: 'Atacante',
    password: 'NuevaClaveAtacante2026',
    confirmPassword: 'NuevaClaveAtacante2026',
    ipKey: '127.0.0.1',
  });

  assert.equal(forcedActivation.ok, false);
  if (!forcedActivation.ok) {
    assert.equal(forcedActivation.status, 409);
    assert.equal(forcedActivation.suggestExistingAccountLogin, true);
  }
  assert.equal(authAdmin.users[0].passwordHash, 'immutable-existing-password-hash');
  assert.equal(authAdmin.users[0].fullName, 'Usuario Existente');
  assert.equal(
    authAdmin.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );
});

test('Seguridad estática migración 00016: idempotencia distribuida, RLS membresías, privilegios mínimos, cero INSERT en auth.users y guard kora_owner_activation_pending', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const sql = fs.readFileSync(
    path.join(repoRoot, 'supabase/migrations/00016_platform_tenant_owner_onboarding.sql'),
    'utf8'
  );
  const codeOnly = sql.replace(/--.*$/gm, '');

  assert.match(codeOnly, /SECURITY DEFINER/);
  assert.match(codeOnly, /SET search_path TO 'pg_catalog', 'public'/);
  assert.doesNotMatch(codeOnly, /GRANT[^;]*\bTO\s+(PUBLIC|service_role)\b/i);
  assert.doesNotMatch(codeOnly, /INSERT\s+INTO\s+auth\.users/i);
  assert.doesNotMatch(codeOnly, /CREATE\s+TABLE/i);
  assert.match(codeOnly, /is_platform_admin\(\)/);
  assert.match(codeOnly, /kora_owner_activation_pending/);
  assert.match(codeOnly, /uq_tenants_provisioning_idempotency_key/);
  assert.match(codeOnly, /pg_advisory_xact_lock\s*\(\s*hashtextextended/i);
  assert.match(codeOnly, /memberships_select_platform_admin/);
  assert.match(
    codeOnly,
    /DROP FUNCTION IF EXISTS public\.platform_create_tenant\s*\(\s*text\s*,\s*text\s*,\s*uuid\s*,\s*text\s*,\s*numeric\s*,\s*(?:timestamptz|timestamp\s+with\s+time\s+zone)\s*,\s*text\s*\)/i
  );

  // Solo inspect_tenant_invitation conserva el grant existente para anon
  const anonGrants = [...codeOnly.matchAll(/GRANT[^;]*\bTO\s+[^;]*\banon\b[^;]*;/gi)].map(
    (m) => m[0]
  );
  assert.equal(anonGrants.length, 1);
  assert.match(anonGrants[0], /inspect_tenant_invitation\(text, uuid, text\)/);

  // inspect_tenant_invitation NUNCA consulta auth.users
  const inspectBodyMatch = codeOnly.match(
    /CREATE OR REPLACE FUNCTION public\.inspect_tenant_invitation([\s\S]*?)CREATE OR REPLACE FUNCTION public\.accept_tenant_invitation/
  );
  assert.ok(inspectBodyMatch);
  assert.doesNotMatch(inspectBodyMatch[1], /auth\.users/i);
});

test('11) Fallo de Auth Admin (lookup/createUser fallido o excepción lanzada): devuelve error controlado sin tocar RPC ni crashear', async () => {
  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
  });

  // 11a. findAuthUsersByEmail devuelve ok: false
  const failingLookupAuth = {
    ...createInMemoryAuthAdmin([]),
    async findAuthUsersByEmail() {
      return { ok: false, message: 'No se pudo consultar las cuentas de acceso en este momento.' };
    },
  };
  const res1 = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin: failingLookupAuth,
    input: {
      name: 'Tienda Auth Down',
      ownerEmail: 'down@tienda.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(res1.ok, false);
  if (!res1.ok) {
    assert.equal(res1.status, 503);
    assert.equal(res1.code, 'AUTH_ADMIN_ERROR');
  }

  // 11b. findAuthUsersByEmail lanza excepción de red -> capturada de forma segura
  const throwingLookupAuth = {
    ...createInMemoryAuthAdmin([]),
    async findAuthUsersByEmail() {
      throw new Error('fetch failed: ECONNREFUSED');
    },
  };
  const res2 = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin: throwingLookupAuth,
    input: {
      name: 'Tienda Auth Throw',
      ownerEmail: 'throw@tienda.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(res2.ok, false);
  if (!res2.ok) {
    assert.equal(res2.status, 503);
    assert.equal(res2.code, 'AUTH_ADMIN_ERROR');
    assert.equal(res2.error.includes('ECONNREFUSED'), false);
  }

  // 11c. createProvisionedOwnerAuthUser falla -> no invoca platform_create_tenant
  const failingCreateAuth = {
    ...createInMemoryAuthAdmin([]),
    async createProvisionedOwnerAuthUser() {
      return {
        ok: false,
        alreadyExists: false,
        message: 'No se pudo crear la cuenta del propietario en este momento.',
      };
    },
  };
  const res3 = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin: failingCreateAuth,
    input: {
      name: 'Tienda Create Fail',
      ownerEmail: 'createfail@tienda.test',
      billingOptionId: OPTION_ACTIVE_ID,
    },
  });
  assert.equal(res3.ok, false);
  if (!res3.ok) {
    assert.equal(res3.code, 'AUTH_ADMIN_ERROR');
  }
  assert.equal(
    mockSupabase.rpcCalls.some((c) => c.fn === 'platform_create_tenant'),
    false
  );
});

test('12) Autorización exclusiva de platform_admin: anónimo y owner de negocio no pueden crear negocios ni tocar Auth Admin', async () => {
  const authAdmin = createInMemoryAuthAdmin([]);
  testState.authAdminGateway = authAdmin;

  const payload = {
    name: 'Negocio No Autorizado',
    ownerEmail: 'intruder@kora.test',
    billingOptionId: OPTION_ACTIVE_ID,
  };

  // 12a. Anónimo en API -> 401
  testState.supabaseClient = createMockSupabase({ user: null, isPlatformAdmin: false });
  const anonApiRes = await tenantsRoute.POST(
    new Request('http://localhost:3000/api/platform/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  assert.equal(anonApiRes.status, 401);

  // 12b. Usuario autenticado que NO es platform_admin en API -> 403
  const regularUserMock = createMockSupabase({
    user: { id: OWNER_EXISTING_ID, email: 'owner@negocio.test', user_metadata: {} },
    isPlatformAdmin: false,
    ...baseCatalogMocks(),
  });
  testState.supabaseClient = regularUserMock;
  const nonAdminApiRes = await tenantsRoute.POST(
    new Request('http://localhost:3000/api/platform/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
  assert.equal(nonAdminApiRes.status, 403);

  // 12c. Server Action createPlatformTenantAction rechaza usuario no platform_admin
  const fd = new FormData();
  fd.append('name', payload.name);
  fd.append('owner_email', payload.ownerEmail);
  fd.append('billing_option_id', payload.billingOptionId);
  const actionRes = await platformActions.createPlatformTenantAction(null, fd);
  assert.equal(actionRes.success, undefined);
  assert.match(actionRes.error ?? '', /permisos/i);

  // Auth Admin jamás fue invocado y platform_create_tenant jamás fue ejecutado
  assert.equal(authAdmin.calls.length, 0);
  assert.equal(
    regularUserMock.rpcCalls.some((c) => c.fn === 'platform_create_tenant'),
    false
  );
});

test('13) Fallo durante activación owner antes de consumir código: revierte bandera pendiente SIN eliminar la cuenta Auth del propietario', async () => {
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: OWNER_NEW_ID,
      email: 'owner.revert@tienda.test',
      emailConfirmed: true,
      pendingOwnerActivation: true,
      passwordHash: 'unshared-bootstrap-hash',
      fullName: '',
    },
  ]);

  const ownerSupabase = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: {
        data: {
          valid: true,
          invitation_id: 'inv-owner-revert',
          tenant_id: TENANT_NEW_ID,
          tenant_name: 'Comercio Revert',
          email: 'owner.revert@tienda.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
        },
        error: null,
      },
      accept_tenant_invitation: {
        data: null,
        error: { code: 'P0001', message: 'El código de activación ha expirado' },
      },
      get_my_invitation_activation_status: {
        data: {
          found: true,
          invitation_id: 'inv-owner-revert',
          invitation_status: 'expired',
          accepted_by_me: false,
          has_membership: true,
          tenant_id: TENANT_NEW_ID,
          tenant_name: 'Comercio Revert',
          role: 'owner',
        },
        error: null,
      },
    },
  });

  const failedActivation = await activateNewUserWithCodeService({
    supabase: ownerSupabase,
    authAdmin,
    code: OWNER_CODE,
    tenantId: TENANT_NEW_ID,
    fullName: 'Laura Pérez',
    password: 'ClaveTemporal2026',
    confirmPassword: 'ClaveTemporal2026',
    ipKey: '127.0.0.1',
  });

  assert.equal(failedActivation.ok, false);
  if (!failedActivation.ok) {
    assert.equal(failedActivation.compensated, true);
  }
  // NUNCA elimina el usuario Auth del propietario; solo restaura pendingOwnerActivation = true
  assert.equal(authAdmin.users.length, 1);
  assert.equal(authAdmin.users[0].pendingOwnerActivation, true);
  assert.equal(
    authAdmin.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );
  assert.equal(
    authAdmin.calls.some((c) => c.op === 'revertPendingOwnerActivation'),
    true
  );
});


test('14) Dos solicitudes simultáneas de la misma operación (idempotencia distribuida en PostgreSQL): crean exactamente un negocio, un usuario, una membresía y una suscripción', async () => {
  const authAdmin = createInMemoryAuthAdmin([]);
  const tenants = [];
  const memberships = [];
  const subscriptions = [];
  const auditLogs = [];

  // Simula la serialización distribuida en PostgreSQL de platform_create_tenant:
  // pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0)) +
  // índice único parcial uq_tenants_provisioning_idempotency_key
  const keyLocks = new Map();
  let tenantSeq = 0;

  async function simulatedPgCreateTenant(args) {
    const key = args.p_idempotency_key ?? null;
    const prev = key ? keyLocks.get(key) ?? Promise.resolve() : Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    if (key) keyLocks.set(key, prev.then(() => current));

    await prev;
    try {
      // Pequeña latencia simulada para forzar solapamiento entre las dos promesas
      await new Promise((r) => setTimeout(r, 15));

      if (key) {
        const existing = tenants.find((t) => t.provisioning_idempotency_key === key);
        if (existing) {
          return { data: existing.id, error: null };
        }
      }

      tenantSeq += 1;
      const newTenantId = `77777777-7777-4777-8777-${String(tenantSeq).padStart(12, '0')}`;
      tenants.push({
        id: newTenantId,
        name: args.p_name,
        rif: args.p_rif ?? null,
        is_active: true,
        created_at: new Date().toISOString(),
        provisioning_idempotency_key: key,
      });
      memberships.push({
        id: `mem-${tenantSeq}`,
        tenant_id: newTenantId,
        user_id: OWNER_NEW_ID,
        role: 'owner',
        is_active: true,
      });
      subscriptions.push({
        id: `sub-${tenantSeq}`,
        tenant_id: newTenantId,
        billing_option_id: args.p_billing_option_id,
      });
      auditLogs.push({
        id: `audit-${tenantSeq}`,
        tenant_id: newTenantId,
        entity_id: newTenantId,
        action: 'tenant.created',
        created_at: new Date().toISOString(),
        metadata: {
          owner_user_id: OWNER_NEW_ID,
          billing_option_id: args.p_billing_option_id,
          idempotency_key: key,
        },
      });
      return { data: newTenantId, error: null };
    } finally {
      release();
    }
  }

  const sharedMockConfig = {
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    tenants,
    memberships,
    platformAuditLogs: auditLogs,
    rpcResponses: {
      platform_create_tenant: simulatedPgCreateTenant,
      create_tenant_invitation: (args) => ({
        data: {
          invitation_id: 'inv-concurrent-1',
          tenant_id: args.p_tenant_id,
          email: args.p_email,
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          activation_code: OWNER_CODE,
          invite_token: OWNER_CODE,
        },
        error: null,
      }),
    },
  };

  const opKey = '11111111-2222-4333-8444-555555555555';
  const payload = {
    name: 'Supermercado Concurrente',
    rif: 'J-77777777-7',
    ownerEmail: 'concurrente@tienda.test',
    billingOptionId: OPTION_ACTIVE_ID,
    idempotencyKey: opKey,
  };

  const [r1, r2] = await Promise.all([
    provisionPlatformTenantService({
      supabase: createMockSupabase(sharedMockConfig),
      authAdmin,
      input: payload,
    }),
    provisionPlatformTenantService({
      supabase: createMockSupabase(sharedMockConfig),
      authAdmin,
      input: payload,
    }),
  ]);

  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  if (r1.ok && r2.ok) {
    assert.equal(r1.tenantId, r2.tenantId);
    assert.equal(r1.idempotencyKey, `op:${opKey}`);
    assert.equal(r2.idempotencyKey, `op:${opKey}`);
  }
  assert.equal(authAdmin.users.length, 1);
  assert.equal(tenants.length, 1);
  assert.equal(memberships.length, 1);
  assert.equal(subscriptions.length, 1);
});

test('15) Dos altas intencionales distintas para un mismo propietario: ambas se crean sin bloqueo global por propietario', async () => {
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: OWNER_EXISTING_ID,
      email: 'cadena@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: false,
      passwordHash: 'cadena-secret-hash',
    },
  ]);

  const tenants = [];
  const memberships = [];
  let seq = 0;

  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    tenants,
    memberships,
    rpcResponses: {
      platform_create_tenant: (args) => {
        seq += 1;
        const tenantId = `77777777-7777-4777-8777-${String(100 + seq).padStart(12, '0')}`;
        tenants.push({
          id: tenantId,
          name: args.p_name,
          rif: args.p_rif ?? null,
          is_active: true,
          created_at: new Date().toISOString(),
          provisioning_idempotency_key: args.p_idempotency_key ?? null,
        });
        memberships.push({
          id: `mem-multi-${seq}`,
          tenant_id: tenantId,
          user_id: OWNER_EXISTING_ID,
          role: 'owner',
          is_active: true,
        });
        return { data: tenantId, error: null };
      },
    },
  });

  // Dos altas distintas (incluso en paralelo) con claves de operación diferentes
  const [resA, resB] = await Promise.all([
    provisionPlatformTenantService({
      supabase: mockSupabase,
      authAdmin,
      input: {
        name: 'Sucursal Este',
        rif: 'J-30000001-1',
        ownerEmail: 'cadena@kora.test',
        billingOptionId: OPTION_ACTIVE_ID,
        idempotencyKey: 'aaaaaaaa-1111-4111-8111-111111111111',
      },
    }),
    provisionPlatformTenantService({
      supabase: mockSupabase,
      authAdmin,
      input: {
        name: 'Sucursal Oeste',
        rif: 'J-30000002-2',
        ownerEmail: 'cadena@kora.test',
        billingOptionId: OPTION_ACTIVE_ID,
        idempotencyKey: 'bbbbbbbb-2222-4222-8222-222222222222',
      },
    }),
  ]);

  assert.equal(resA.ok, true);
  assert.equal(resB.ok, true);
  if (resA.ok && resB.ok) {
    assert.notEqual(resA.tenantId, resB.tenantId);
  }
  assert.equal(tenants.length, 2);
  assert.equal(memberships.length, 2);
  assert.equal(authAdmin.users.length, 1);
  assert.equal(authAdmin.users[0].passwordHash, 'cadena-secret-hash');
});

test('16) Más de 100 registros de auditoría: verificación directa por tenant_memberships nunca pierde negocios existentes ni elimina cuenta por error', async () => {
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: OWNER_NEW_ID,
      email: 'owner.antiguo@kora.test',
      emailConfirmed: true,
      pendingOwnerActivation: true,
      passwordHash: 'unshared-bootstrap-hash',
    },
  ]);

  // 150 eventos de auditoría más recientes de otros negocios (empujan cualquier log viejo fuera de LIMIT 100)
  const floodAuditLogs = Array.from({ length: 150 }, (_, idx) => ({
    id: `flood-log-${idx}`,
    tenant_id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
    entity_id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
    action: 'tenant.created',
    created_at: new Date(Date.now() - idx * 1000).toISOString(),
    metadata: {
      owner_user_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      billing_option_id: OPTION_ACTIVE_ID,
    },
  }));

  const targetKey = resolveProvisioningIdempotencyKey({
    name: 'Abasto Con Historia',
    ownerEmail: 'owner.antiguo@kora.test',
    billingOptionId: OPTION_ACTIVE_ID,
    idempotencyKey: 'cccccccc-3333-4333-8333-333333333333',
  });
  assert.equal(targetKey.ok, true);

  // El log real del negocio de este propietario está en la posición 151 (fuera de los últimos 100 globales)
  floodAuditLogs.push({
    id: 'owner-old-log',
    tenant_id: TENANT_NEW_ID,
    entity_id: TENANT_NEW_ID,
    action: 'tenant.created',
    created_at: new Date().toISOString(),
    metadata: {
      owner_user_id: OWNER_NEW_ID,
      billing_option_id: OPTION_ACTIVE_ID,
      idempotency_key: targetKey.ok ? targetKey.key : null,
    },
  });

  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    tenants: [
      {
        id: TENANT_NEW_ID,
        name: 'Abasto Con Historia',
        rif: null,
        is_active: true,
        created_at: new Date().toISOString(),
        provisioning_idempotency_key: targetKey.ok ? targetKey.key : null,
      },
    ],
    memberships: [
      {
        id: 'mem-owner-history',
        tenant_id: TENANT_NEW_ID,
        user_id: OWNER_NEW_ID,
        role: 'owner',
        is_active: true,
      },
    ],
    platformAuditLogs: floodAuditLogs,
    rpcResponses: {
      create_tenant_invitation: {
        data: {
          invitation_id: 'inv-after-150-logs',
          tenant_id: TENANT_NEW_ID,
          email: 'owner.antiguo@kora.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          activation_code: OWNER_CODE,
          invite_token: OWNER_CODE,
        },
        error: null,
      },
    },
  });

  // 16a. Recupera exactamente el negocio existente pese a los 150 logs posteriores
  const recovered = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Abasto Con Historia',
      ownerEmail: 'owner.antiguo@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
      idempotencyKey: 'cccccccc-3333-4333-8333-333333333333',
    },
  });

  assert.equal(recovered.ok, true);
  if (recovered.ok) {
    assert.equal(recovered.tenantId, TENANT_NEW_ID);
    assert.equal(recovered.recoveredRetry, true);
    assert.equal(recovered.activation?.activation_code, OWNER_CODE);
  }
  assert.equal(
    mockSupabase.rpcCalls.some((c) => c.fn === 'platform_create_tenant'),
    false
  );
  assert.equal(
    authAdmin.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );
});

test('17) Error al consultar membresías: produce UNCERTAIN_STATE (503) y jamás elimina la cuenta Auth', async () => {
  const authAdmin = createInMemoryAuthAdmin([]);
  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    membershipsError: { code: '42501', message: 'permission denied or transient failure' },
    rpcResponses: {
      platform_create_tenant: {
        data: null,
        error: { code: '57014', message: 'statement timeout' },
      },
    },
  });

  const res = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Negocio Error Membresias',
      ownerEmail: 'error.membresias@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
      idempotencyKey: 'dddddddd-4444-4444-8444-444444444444',
    },
  });

  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 503);
    assert.equal(res.code, 'UNCERTAIN_STATE');
    assert.equal(res.uncertainState, true);
    assert.equal(res.compensated, false);
  }
  assert.equal(authAdmin.users.length, 1);
  assert.equal(
    authAdmin.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );
});

test('18) Error en getUserById y protección de user_metadata en auth-admin.ts: aborta sin llamar updateUserById y preserva metadatos previos', async () => {
  const TARGET_USER_ID = '99999999-1111-4111-8111-999999999999';
  const TARGET_EMAIL = 'meta.owner@kora.test';

  // 18a. getUserById devuelve error -> completePendingOwnerActivation y revertPendingOwnerActivation abortan sin llamar updateUserById
  let getUserCallsOnError = 0;
  let updateCallsOnError = 0;
  const gatewayOnGetError = createAuthAdminGatewayWithClient(() => ({
    ok: true,
    client: {
      auth: {
        admin: {
          async listUsers() {
            return {
              data: {
                users: [
                  {
                    id: TARGET_USER_ID,
                    email: TARGET_EMAIL,
                    email_confirmed_at: '2026-12-01T00:00:00Z',
                    user_metadata: {
                      kora_owner_activation_pending: true,
                      locale: 'es-VE',
                    },
                  },
                ],
              },
              error: null,
            };
          },
          async getUserById() {
            getUserCallsOnError += 1;
            return {
              data: { user: null },
              error: { status: 500, message: 'Auth service unavailable' },
            };
          },
          async createUser() {
            throw new Error('not expected');
          },
          async updateUserById() {
            updateCallsOnError += 1;
            return { data: { user: null }, error: null };
          },
          async deleteUser() {
            return { error: null };
          },
        },
      },
    },
  }));

  const completeErr = await gatewayOnGetError.completePendingOwnerActivation({
    email: TARGET_EMAIL,
    password: 'ClaveSegura2026',
    fullName: 'María López',
  });
  assert.equal(completeErr.ok, false);
  if (!completeErr.ok) {
    assert.equal(completeErr.reason, 'error');
  }

  const revertErr = await gatewayOnGetError.revertPendingOwnerActivation(TARGET_USER_ID);
  assert.equal(revertErr.ok, false);
  assert.equal(getUserCallsOnError, 2);
  assert.equal(updateCallsOnError, 0);

  // 18b. getUserById devuelve { user: null, error: null } -> también aborta sin updateUserById
  let getUserCallsOnNull = 0;
  let updateCallsOnNull = 0;
  const gatewayOnNullUser = createAuthAdminGatewayWithClient(() => ({
    ok: true,
    client: {
      auth: {
        admin: {
          async listUsers() {
            return {
              data: {
                users: [
                  {
                    id: TARGET_USER_ID,
                    email: TARGET_EMAIL,
                    email_confirmed_at: '2026-12-01T00:00:00Z',
                    user_metadata: { kora_owner_activation_pending: true },
                  },
                ],
              },
              error: null,
            };
          },
          async getUserById() {
            getUserCallsOnNull += 1;
            return { data: { user: null }, error: null };
          },
          async createUser() {
            throw new Error('not expected');
          },
          async updateUserById() {
            updateCallsOnNull += 1;
            return { data: { user: null }, error: null };
          },
          async deleteUser() {
            return { error: null };
          },
        },
      },
    },
  }));

  const completeNull = await gatewayOnNullUser.completePendingOwnerActivation({
    email: TARGET_EMAIL,
    password: 'ClaveSegura2026',
    fullName: 'María López',
  });
  assert.equal(completeNull.ok, false);
  if (!completeNull.ok) {
    assert.equal(completeNull.reason, 'error');
  }
  const revertNull = await gatewayOnNullUser.revertPendingOwnerActivation(TARGET_USER_ID);
  assert.equal(revertNull.ok, false);
  assert.equal(getUserCallsOnNull, 2);
  assert.equal(updateCallsOnNull, 0);

  // 18c. Re-verificación fresca de kora_owner_activation_pending === true en getUserById:
  // si listUsers mostró pending=true pero el estado fresco de getUserById ya tiene pending=false,
  // rechaza con not_pending_owner y NO llama a updateUserById.
  let getUserCallsOnRace = 0;
  let updateCallsOnRace = 0;
  const gatewayOnStaleFlag = createAuthAdminGatewayWithClient(() => ({
    ok: true,
    client: {
      auth: {
        admin: {
          async listUsers() {
            return {
              data: {
                users: [
                  {
                    id: TARGET_USER_ID,
                    email: TARGET_EMAIL,
                    email_confirmed_at: '2026-12-01T00:00:00Z',
                    user_metadata: { kora_owner_activation_pending: true },
                  },
                ],
              },
              error: null,
            };
          },
          async getUserById() {
            getUserCallsOnRace += 1;
            return {
              data: {
                user: {
                  id: TARGET_USER_ID,
                  email: TARGET_EMAIL,
                  user_metadata: {
                    kora_owner_activation_pending: false,
                    locale: 'es-VE',
                  },
                },
              },
              error: null,
            };
          },
          async createUser() {
            throw new Error('not expected');
          },
          async updateUserById() {
            updateCallsOnRace += 1;
            return { data: { user: null }, error: null };
          },
          async deleteUser() {
            return { error: null };
          },
        },
      },
    },
  }));

  const completeRace = await gatewayOnStaleFlag.completePendingOwnerActivation({
    email: TARGET_EMAIL,
    password: 'ClaveSegura2026',
    fullName: 'María López',
  });
  assert.equal(completeRace.ok, false);
  if (!completeRace.ok) {
    assert.equal(completeRace.reason, 'not_pending_owner');
  }
  assert.equal(getUserCallsOnRace, 1);
  assert.equal(updateCallsOnRace, 0);

  // 18d. Camino feliz: preserva todos los metadatos existentes en complete y revert
  const capturedUpdates = [];
  let storedMeta = {
    kora_owner_activation_pending: true,
    locale: 'es-VE',
    custom_tag: 'preserve-me',
  };
  const gatewayHealthy = createAuthAdminGatewayWithClient(() => ({
    ok: true,
    client: {
      auth: {
        admin: {
          async listUsers() {
            return {
              data: {
                users: [
                  {
                    id: TARGET_USER_ID,
                    email: TARGET_EMAIL,
                    email_confirmed_at: '2026-12-01T00:00:00Z',
                    user_metadata: { ...storedMeta },
                  },
                ],
              },
              error: null,
            };
          },
          async getUserById() {
            return {
              data: {
                user: {
                  id: TARGET_USER_ID,
                  email: TARGET_EMAIL,
                  user_metadata: { ...storedMeta },
                },
              },
              error: null,
            };
          },
          async createUser() {
            throw new Error('not expected');
          },
          async updateUserById(_id, attrs) {
            capturedUpdates.push(attrs);
            storedMeta = { ...(attrs.user_metadata ?? {}) };
            return { data: { user: { id: TARGET_USER_ID, email: TARGET_EMAIL } }, error: null };
          },
          async deleteUser() {
            return { error: null };
          },
        },
      },
    },
  }));

  const okComplete = await gatewayHealthy.completePendingOwnerActivation({
    email: TARGET_EMAIL,
    password: 'ClaveSegura2026',
    fullName: 'María López',
  });
  assert.equal(okComplete.ok, true);
  assert.equal(capturedUpdates[0].user_metadata.locale, 'es-VE');
  assert.equal(capturedUpdates[0].user_metadata.custom_tag, 'preserve-me');
  assert.equal(capturedUpdates[0].user_metadata.full_name, 'María López');
  assert.equal(capturedUpdates[0].user_metadata.kora_owner_activation_pending, false);

  const okRevert = await gatewayHealthy.revertPendingOwnerActivation(TARGET_USER_ID);
  assert.equal(okRevert.ok, true);
  assert.equal(capturedUpdates[1].user_metadata.locale, 'es-VE');
  assert.equal(capturedUpdates[1].user_metadata.custom_tag, 'preserve-me');
  assert.equal(capturedUpdates[1].user_metadata.kora_owner_activation_pending, true);
});

test('19) Fallo entre actualización de contraseña y aceptación de invitación: no atrapa al propietario y permite recuperación limpia vía "Ya tengo cuenta"', async () => {
  const authAdmin = createInMemoryAuthAdmin([
    {
      id: OWNER_NEW_ID,
      email: 'owner.drop@tienda.test',
      emailConfirmed: true,
      pendingOwnerActivation: true,
      passwordHash: 'unshared-bootstrap-hash',
      fullName: '',
    },
  ]);

  let invitationConsumed = false;

  // Paso 1: el propietario actualiza contraseña, inicia sesión, pero se pierde la conexión
  // justo durante accept_tenant_invitation y get_my_invitation_activation_status falla por red.
  const dropSupabase = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: {
        data: {
          valid: true,
          invitation_id: 'inv-owner-drop',
          tenant_id: TENANT_NEW_ID,
          tenant_name: 'Comercio Red Inestable',
          email: 'owner.drop@tienda.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
        },
        error: null,
      },
      accept_tenant_invitation: {
        data: null,
        error: { code: '08006', message: 'connection dropped' },
      },
      get_my_invitation_activation_status: {
        data: null,
        error: { code: '08006', message: 'still offline' },
      },
    },
  });

  const firstAttempt = await activateNewUserWithCodeService({
    supabase: dropSupabase,
    authAdmin,
    code: OWNER_CODE,
    tenantId: TENANT_NEW_ID,
    fullName: 'Ricardo Gómez',
    password: 'MiPasswordElegida2026',
    confirmPassword: 'MiPasswordElegida2026',
    ipKey: '127.0.0.1',
  });

  assert.equal(firstAttempt.ok, false);
  if (!firstAttempt.ok) {
    assert.equal(firstAttempt.status, 503);
    assert.equal(firstAttempt.uncertainState, true);
    assert.equal(firstAttempt.suggestExistingAccountLogin, true);
    assert.equal(firstAttempt.compensated, false);
  }
  // Su contraseña elegida y su nombre quedaron guardados, la cuenta NO fue eliminada
  assert.equal(authAdmin.users.length, 1);
  assert.equal(authAdmin.users[0].pendingOwnerActivation, false);
  assert.equal(authAdmin.users[0].passwordHash, 'hash:MiPasswordElegida2026');
  assert.equal(authAdmin.users[0].fullName, 'Ricardo Gómez');

  // Paso 2: cuando vuelve la conexión, el propietario entra por "Ya tengo cuenta" con la contraseña
  // que acaba de elegir y consume la invitación pendiente limpiamente sin quedar atrapado.
  const recoverySupabase = createMockSupabase({
    user: null,
    signInResult: async (creds) => {
      const target = authAdmin.users[0];
      if (
        creds.email === target.email &&
        `hash:${creds.password}` === target.passwordHash
      ) {
        return {
          data: {
            user: {
              id: target.id,
              email: target.email,
              user_metadata: { full_name: target.fullName },
            },
            session: { user: { id: target.id, email: target.email } },
          },
          error: null,
        };
      }
      return { data: { user: null, session: null }, error: { message: 'Invalid credentials' } };
    },
    rpcResponses: {
      inspect_tenant_invitation: {
        data: {
          valid: true,
          invitation_id: 'inv-owner-drop',
          tenant_id: TENANT_NEW_ID,
          tenant_name: 'Comercio Red Inestable',
          email: 'owner.drop@tienda.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 86400 * 1000).toISOString(),
        },
        error: null,
      },
      accept_tenant_invitation: () => {
        invitationConsumed = true;
        return { data: TENANT_NEW_ID, error: null };
      },
    },
  });

  const recovered = await activateExistingUserWithCodeService({
    supabase: recoverySupabase,
    code: OWNER_CODE,
    tenantId: TENANT_NEW_ID,
    password: 'MiPasswordElegida2026',
    ipKey: '127.0.0.1',
  });

  assert.equal(recovered.ok, true);
  if (recovered.ok) {
    assert.equal(recovered.tenantId, TENANT_NEW_ID);
    assert.equal(recovered.role, 'owner');
    assert.equal(recovered.signedIn, true);
  }
  assert.equal(invitationConsumed, true);
});

test('20) Recuperación tras timeout en platform_create_tenant: detecta commit ya efectuado por clave de idempotencia sin duplicar ni borrar Auth', async () => {
  const authAdmin = createInMemoryAuthAdmin([]);
  const tenants = [];
  const memberships = [];
  const auditLogs = [];

  const mockSupabase = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    tenants,
    memberships,
    platformAuditLogs: auditLogs,
    rpcResponses: {
      platform_create_tenant: (args) => {
        // Simula que PostgreSQL SÍ confirmó la transacción, pero la respuesta se perdió por timeout de red
        tenants.push({
          id: TENANT_NEW_ID,
          name: args.p_name,
          rif: args.p_rif ?? null,
          is_active: true,
          created_at: new Date().toISOString(),
          provisioning_idempotency_key: args.p_idempotency_key ?? null,
        });
        memberships.push({
          id: 'mem-timeout-1',
          tenant_id: TENANT_NEW_ID,
          user_id: OWNER_NEW_ID,
          role: 'owner',
          is_active: true,
        });
        auditLogs.push({
          id: 'audit-timeout-1',
          tenant_id: TENANT_NEW_ID,
          entity_id: TENANT_NEW_ID,
          action: 'tenant.created',
          created_at: new Date().toISOString(),
          metadata: {
            owner_user_id: OWNER_NEW_ID,
            billing_option_id: args.p_billing_option_id,
            idempotency_key: args.p_idempotency_key ?? null,
          },
        });
        return {
          data: null,
          error: { code: '08006', message: 'gateway timeout after commit' },
        };
      },
      create_tenant_invitation: {
        data: {
          invitation_id: 'inv-timeout-recovered',
          tenant_id: TENANT_NEW_ID,
          email: 'timeout.ok@tienda.test',
          role: 'owner',
          delivery_channel: 'manual_code',
          expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          activation_code: OWNER_CODE,
          invite_token: OWNER_CODE,
        },
        error: null,
      },
    },
  });

  const res = await provisionPlatformTenantService({
    supabase: mockSupabase,
    authAdmin,
    input: {
      name: 'Farmacia Timeout Recuperable',
      rif: 'J-44444444-4',
      ownerEmail: 'timeout.ok@tienda.test',
      billingOptionId: OPTION_ACTIVE_ID,
      idempotencyKey: 'eeeeeeee-5555-4555-8555-555555555555',
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.tenantId, TENANT_NEW_ID);
    assert.equal(res.recoveredAfterNetworkError, true);
    assert.equal(res.activation?.activation_code, OWNER_CODE);
  }
  assert.equal(authAdmin.users.length, 1);
  assert.equal(
    authAdmin.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );
});

test('21) Compensación segura: solo elimina Auth recién creado cuando tenant_memberships confirma 0 membresías; nunca si existe alguna membresía asociada', async () => {
  // 21a. Usuario recién creado pero al verificar memberships aparece 1 negocio asociado -> JAMÁS elimina Auth
  const authAdminWithMembership = createInMemoryAuthAdmin([]);
  const mockWithExistingMembership = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    memberships: [
      {
        id: 'mem-other-business',
        tenant_id: TENANT_EXISTING_ID,
        user_id: OWNER_NEW_ID,
        role: 'owner',
        is_active: true,
      },
    ],
    tenants: [
      {
        id: TENANT_EXISTING_ID,
        name: 'Otro Negocio Asociado',
        rif: null,
        is_active: true,
        created_at: new Date().toISOString(),
        provisioning_idempotency_key: 'op:otra-operacion-distinta',
      },
    ],
    rpcResponses: {
      platform_create_tenant: {
        data: null,
        error: { code: '23514', message: 'constraint failure' },
      },
    },
  });

  const resProtected = await provisionPlatformTenantService({
    supabase: mockWithExistingMembership,
    authAdmin: authAdminWithMembership,
    input: {
      name: 'Negocio Segundo Fallido',
      ownerEmail: 'con.membresia@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
      idempotencyKey: 'ffffffff-6666-4666-8666-666666666666',
    },
  });

  assert.equal(resProtected.ok, false);
  if (!resProtected.ok) {
    assert.equal(resProtected.compensated, false);
  }
  assert.equal(authAdminWithMembership.users.length, 1);
  assert.equal(
    authAdminWithMembership.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    false
  );

  // 21b. Usuario recién creado y tenant_memberships confirma exactamente 0 filas -> compensa limpiamente
  const authAdminClean = createInMemoryAuthAdmin([]);
  const mockZeroMemberships = createMockSupabase({
    user: ADMIN_USER,
    isPlatformAdmin: true,
    ...baseCatalogMocks(),
    memberships: [],
    rpcResponses: {
      platform_create_tenant: {
        data: null,
        error: { code: '23514', message: 'constraint failure' },
      },
    },
  });

  const resCompensated = await provisionPlatformTenantService({
    supabase: mockZeroMemberships,
    authAdmin: authAdminClean,
    input: {
      name: 'Negocio Rollback Limpio',
      ownerEmail: 'sin.membresia@kora.test',
      billingOptionId: OPTION_ACTIVE_ID,
      idempotencyKey: '12345678-6666-4666-8666-666666666666',
    },
  });

  assert.equal(resCompensated.ok, false);
  if (!resCompensated.ok) {
    assert.equal(resCompensated.compensated, true);
  }
  assert.equal(authAdminClean.users.length, 0);
  assert.equal(
    authAdminClean.calls.some((c) => c.op === 'deleteAuthUserForCompensation'),
    true
  );
});
