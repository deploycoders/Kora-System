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

const memberActions = await import('../src/app/actions/members.ts');
const activationActions = await import('../src/app/actions/activation.ts');
const profileActions = await import('../src/app/actions/profile.ts');
const {
  activateExistingUserWithCodeService,
  activateNewUserWithCodeService,
  inspectActivationCodeService,
  resetInFlightActivationLocks,
} = await import('../src/lib/invitations/activation-service.ts');
const {
  ACTIVATION_CODE_ALPHABET,
  ACTIVATION_CODE_BODY_LENGTH,
  ACTIVATION_CODE_ENTROPY_BITS,
  buildActivationPath,
  isValidActivationCodeFormat,
  normalizeActivationCode,
} = await import('../src/lib/invitations/activation-code.ts');
const { hashClientIpKey } = await import('../src/lib/security/rate-limit.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';
const INV_ID = '33333333-3333-4333-8333-333333333399';
const INV_ID_2 = '33333333-3333-4333-8333-333333333398';
const OWNER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@kora.test', user_metadata: {} };
const EXISTING_USER = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'empleado@kora.test', user_metadata: {} };
const OTHER_USER = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'otro@kora.test', user_metadata: {} };
const SAMPLE_CODE = 'KORA-7F3K-9M2P-4Q8W-6R5T-2N8V-3X9Y-5B7C-4D6H';
const SAMPLE_CODE_2 = 'KORA-8G4L-2N3Q-5R9X-7S6U-3P9W-4Y2Z-6C8D-5E7J';
const SAMPLE_NORMALIZED = normalizeActivationCode(SAMPLE_CODE);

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
      name: tenantId === TENANT_A ? 'Bodega Norte' : 'Bodega Sur',
      rif: 'J-00000000-1',
      default_iva: 16,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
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

function makeValidInspection(overrides = {}) {
  return {
    valid: true,
    invitation_id: INV_ID,
    tenant_id: TENANT_A,
    tenant_name: 'Bodega Norte',
    email: 'empleado@kora.test',
    role: 'cajero',
    delivery_channel: 'manual_code',
    expires_at: '2099-01-01T00:00:00Z',
    ...overrides,
  };
}

function form(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, String(v));
  return fd;
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

test.beforeEach(() => {
  resetInFlightActivationLocks();
  testState.headersMap = new Map([['x-forwarded-for', '198.51.100.10']]);
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });
});

/* -------------------------------------------------------------------------- */
/* 1. Entropía efectiva exacta (160 bits sin truncamiento) y alta válida      */
/* -------------------------------------------------------------------------- */
test('GAP-04 (1): alta de invitación válida y formato canónico exacto de 160 bits (Base32 sin ambigüedad)', async () => {
  assert.equal(ACTIVATION_CODE_ALPHABET.length, 32);
  assert.equal(ACTIVATION_CODE_BODY_LENGTH, 32);
  assert.equal(ACTIVATION_CODE_ENTROPY_BITS, 160);
  assert.equal(Math.log2(ACTIVATION_CODE_ALPHABET.length) * ACTIVATION_CODE_BODY_LENGTH, 160);
  assert.equal(isValidActivationCodeFormat(SAMPLE_CODE), true);
  // Rechaza símbolos ambiguos (0, O, 1, I) o longitud distinta de 32
  assert.equal(isValidActivationCodeFormat('KORA-0000-0000-0000-0000-0000-0000-0000-0000'), false);
  assert.equal(isValidActivationCodeFormat('KORA-IIII-OOOO-1111-0000-AAAA-BBBB-CCCC-DDDD'), false);
  assert.equal(isValidActivationCodeFormat('KORA-7F3K-9M2P'), false);

  const mock = createMockSupabase({
    user: OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      create_tenant_invitation: {
        data: {
          invitation_id: INV_ID,
          tenant_id: TENANT_A,
          email: 'empleado@kora.test',
          role: 'cajero',
          delivery_channel: 'manual_code',
          expires_at: '2026-12-08T00:00:00Z',
          activation_code: SAMPLE_CODE,
          invite_token: SAMPLE_CODE,
        },
        error: null,
      },
    },
  });
  testState.supabaseClient = mock;

  const res = await memberActions.createTenantInvitationAction(
    null,
    form({ email: ' Empleado@Kora.Test ', role: 'cajero', expires_in_days: '7' })
  );

  assert.equal(res.success, true);
  assert.equal(res.invitation.activation_code, SAMPLE_CODE);
  assert.equal(res.invitation.delivery_channel, 'manual_code');
});

/* -------------------------------------------------------------------------- */
/* 2-5. Código inválido, expirado, revocado y ya consumido                    */
/* -------------------------------------------------------------------------- */
test('GAP-04 (2-5): rechaza código inválido, expirado, revocado y consumido enviando huella de cliente al RPC distribuido', async () => {
  const cases = [
    { code: 'CORTO-123', reason: 'invalid', expected: /no es válido|no corresponde/i },
    { code: SAMPLE_CODE, reason: 'expired', expected: /expirado/i },
    { code: SAMPLE_CODE, reason: 'revoked', expected: /revocado/i },
    { code: SAMPLE_CODE, reason: 'consumed', expected: /ya fue utilizado/i },
  ];

  for (const [idx, c] of cases.entries()) {
    const mock = createMockSupabase({
      user: null,
      rpcResponses: {
        inspect_tenant_invitation: { data: { valid: false, reason: c.reason }, error: null },
      },
    });
    const res = await inspectActivationCodeService({
      supabase: mock,
      code: c.code,
      tenantId: TENANT_B,
      ipKey: `10.0.0.${idx + 1}`,
    });
    assert.equal(res.ok, false);
    assert.match(res.error, c.expected);
    assert.equal(mock.rpcCalls[0].fn, 'inspect_tenant_invitation');
    assert.equal(mock.rpcCalls[0].args.p_tenant_id, TENANT_B);
    assert.equal(mock.rpcCalls[0].args.p_client_key, hashClientIpKey(`10.0.0.${idx + 1}`));
  }
});

/* -------------------------------------------------------------------------- */
/* 6. Activación de usuario nuevo                                             */
/* -------------------------------------------------------------------------- */
test('GAP-04 (6): activación de usuario nuevo crea cuenta Auth confirmada, inicia sesión, vincula tenant y setea cookie', async () => {
  const createdCalls = [];
  const deletedCalls = [];
  const authAdmin = {
    async createConfirmedAuthUser(input) {
      createdCalls.push(input);
      return { ok: true, userId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', email: input.email };
    },
    async deleteAuthUserForCompensation(userId) {
      deletedCalls.push(userId);
      return { ok: true };
    },
  };

  const mock = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: { data: makeValidInspection(), error: null },
      accept_tenant_invitation: { data: TENANT_A, error: null },
    },
  });
  testState.supabaseClient = mock;
  testState.authAdminGateway = authAdmin;
  const cookieStore = createMemoryCookieStore();
  testState.cookieStore = cookieStore;

  const inspected = await activationActions.inspectActivationCodeAction(
    null,
    form({ code: SAMPLE_CODE, tenant_id: TENANT_A })
  );
  assert.equal(inspected.success, true);
  assert.equal(inspected.sessionEmail, null);
  assert.equal('hasExistingAccount' in inspected, false);

  const activated = await activationActions.activateNewUserAction(
    null,
    form({
      code: SAMPLE_CODE,
      tenant_id: TENANT_A,
      full_name: 'María González',
      password: 'Password123',
      confirm_password: 'Password123',
    })
  );

  assert.equal(activated.success, true);
  assert.equal(activated.tenantId, TENANT_A);
  assert.equal(activated.activationMode, 'new_account');
  assert.equal(createdCalls.length, 1);
  assert.equal(deletedCalls.length, 0);
  assert.equal(cookieStore.get('kora_tenant_id')?.value, TENANT_A);
});

/* -------------------------------------------------------------------------- */
/* 7. Fallo durante creación Auth y fallo durante inicio de sesión            */
/* -------------------------------------------------------------------------- */
test('GAP-04 (Fallo Auth / Fallo SignIn): fallo en createUser no toca BD; fallo en signIn compensa de forma segura', async () => {
  // 7a) Fallo en creación de usuario Auth
  let deletedOnCreateFail = false;
  const failCreateAdmin = {
    async createConfirmedAuthUser() {
      return { ok: false, alreadyExists: false, message: 'No se pudo crear la cuenta de acceso en este momento.' };
    },
    async deleteAuthUserForCompensation() {
      deletedOnCreateFail = true;
      return { ok: true };
    },
  };
  const createFailMock = createMockSupabase({
    user: null,
    rpcResponses: { inspect_tenant_invitation: { data: makeValidInspection(), error: null } },
  });
  const createFailRes = await activateNewUserWithCodeService({
    supabase: createFailMock,
    authAdmin: failCreateAdmin,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    fullName: 'Pedro Salas',
    password: 'Password123',
    confirmPassword: 'Password123',
    ipKey: '10.10.0.1',
  });
  assert.equal(createFailRes.ok, false);
  assert.equal(createFailRes.status, 500);
  assert.equal(deletedOnCreateFail, false);
  assert.equal(createFailMock.authCalls.length, 0);
  assert.equal(createFailMock.rpcCalls.some((c) => c.fn === 'accept_tenant_invitation'), false);

  // 7b) Fallo durante inicio de sesión tras crear Auth -> compensa eliminando el usuario recién creado
  const deletedOnSignInFail = [];
  const createdId = '99999999-9999-4999-8999-999999999911';
  const signInFailAdmin = {
    async createConfirmedAuthUser(input) {
      return { ok: true, userId: createdId, email: input.email };
    },
    async deleteAuthUserForCompensation(userId) {
      deletedOnSignInFail.push(userId);
      return { ok: true };
    },
  };
  const signInFailMock = createMockSupabase({
    user: null,
    signInResult: { data: { user: null, session: null }, error: { message: 'Temporary GoTrue failure' } },
    rpcResponses: { inspect_tenant_invitation: { data: makeValidInspection(), error: null } },
  });
  const signInFailRes = await activateNewUserWithCodeService({
    supabase: signInFailMock,
    authAdmin: signInFailAdmin,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    fullName: 'Pedro Salas',
    password: 'Password123',
    confirmPassword: 'Password123',
    ipKey: '10.10.0.2',
  });
  assert.equal(signInFailRes.ok, false);
  assert.equal(signInFailRes.compensated, true);
  assert.deepEqual(deletedOnSignInFail, [createdId]);
  assert.equal(signInFailMock.rpcCalls.some((c) => c.fn === 'accept_tenant_invitation'), false);
});

/* -------------------------------------------------------------------------- */
/* 8. Error de red post-commit y estado indeterminado (NO borrar usuario!)    */
/* -------------------------------------------------------------------------- */
test('GAP-04 (Recuperación post-commit): error de red tras confirmar membresía recupera sin eliminar al usuario; estado indeterminado tampoco elimina', async () => {
  const deletedUserIds = [];
  const createdId = '99999999-9999-4999-8999-999999999922';
  const authAdmin = {
    async createConfirmedAuthUser(input) {
      return { ok: true, userId: createdId, email: input.email };
    },
    async deleteAuthUserForCompensation(userId) {
      deletedUserIds.push(userId);
      return { ok: true };
    },
  };

  // Caso A: accept_tenant_invitation confirmó en PostgreSQL, pero la respuesta se perdió por error de red.
  // get_my_invitation_activation_status confirma has_membership = true -> RECUPERA y NO borra al usuario.
  const committedThenDropMock = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: { data: makeValidInspection(), error: null },
      accept_tenant_invitation: {
        data: null,
        error: { message: 'FetchError: socket hang up' },
      },
      get_my_invitation_activation_status: {
        data: {
          found: true,
          invitation_id: INV_ID,
          invitation_status: 'accepted',
          accepted_by_me: true,
          has_membership: true,
          tenant_id: TENANT_A,
          tenant_name: 'Bodega Norte',
          role: 'cajero',
        },
        error: null,
      },
    },
  });

  const recovered = await activateNewUserWithCodeService({
    supabase: committedThenDropMock,
    authAdmin,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    fullName: 'Elena Vargas',
    password: 'Password123',
    confirmPassword: 'Password123',
    ipKey: '10.11.0.1',
  });

  assert.equal(recovered.ok, true);
  assert.equal(recovered.recoveredAfterNetworkError, true);
  assert.equal(recovered.tenantId, TENANT_A);
  assert.equal(deletedUserIds.length, 0);

  // Caso B: caída total (también falla get_my_invitation_activation_status) -> estado indeterminado: NO borra al usuario.
  const totalOutageMock = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: { data: makeValidInspection(), error: null },
      accept_tenant_invitation: { data: null, error: { message: 'ECONNRESET' } },
      get_my_invitation_activation_status: { data: null, error: { message: 'ECONNRESET' } },
    },
  });

  const uncertain = await activateNewUserWithCodeService({
    supabase: totalOutageMock,
    authAdmin,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    fullName: 'Elena Vargas',
    password: 'Password123',
    confirmPassword: 'Password123',
    ipKey: '10.11.0.2',
  });

  assert.equal(uncertain.ok, false);
  assert.equal(uncertain.status, 503);
  assert.equal(uncertain.uncertainState, true);
  assert.equal(uncertain.compensated, false);
  assert.equal(deletedUserIds.length, 0);
});

/* -------------------------------------------------------------------------- */
/* 9. Reintento idempotente después de una aceptación exitosa                 */
/* -------------------------------------------------------------------------- */
test('GAP-04 (Idempotencia): reintento del mismo usuario autenticado tras aceptación exitosa devuelve éxito; otro usuario es rechazado', async () => {
  const retrySameUserMock = createMockSupabase({
    user: EXISTING_USER,
    rpcResponses: {
      inspect_tenant_invitation: { data: { valid: false, reason: 'consumed' }, error: null },
      get_my_invitation_activation_status: {
        data: {
          found: true,
          invitation_id: INV_ID,
          invitation_status: 'accepted',
          accepted_by_me: true,
          has_membership: true,
          tenant_id: TENANT_A,
          tenant_name: 'Bodega Norte',
          role: 'cajero',
        },
        error: null,
      },
    },
  });

  const idempotentRes = await activateExistingUserWithCodeService({
    supabase: retrySameUserMock,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    ipKey: '10.12.0.1',
  });
  assert.equal(idempotentRes.ok, true);
  assert.equal(idempotentRes.idempotentRetry, true);
  assert.equal(idempotentRes.tenantId, TENANT_A);

  // Otro usuario intentando reutilizar el mismo código consumido -> rechazado
  const otherUserMock = createMockSupabase({
    user: OTHER_USER,
    rpcResponses: {
      inspect_tenant_invitation: { data: { valid: false, reason: 'consumed' }, error: null },
      get_my_invitation_activation_status: { data: { found: false }, error: null },
    },
  });
  const reuseRes = await activateExistingUserWithCodeService({
    supabase: otherUserMock,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    ipKey: '10.12.0.2',
  });
  assert.equal(reuseRes.ok, false);
  assert.match(reuseRes.error, /ya fue utilizado/i);
});

/* -------------------------------------------------------------------------- */
/* 10. Cuenta existente (vinculación sin duplicar) y correo diferente         */
/* -------------------------------------------------------------------------- */
test('GAP-04 (Cuenta existente / correo distinto): vincula sin alterar contraseña y bloquea correo diferente', async () => {
  const mismatchMock = createMockSupabase({
    user: OTHER_USER,
    rpcResponses: {
      inspect_tenant_invitation: { data: makeValidInspection({ email: 'empleado@kora.test' }), error: null },
    },
  });
  const mismatchRes = await activateExistingUserWithCodeService({
    supabase: mismatchMock,
    code: SAMPLE_CODE,
    ipKey: '10.13.0.1',
  });
  assert.equal(mismatchRes.ok, false);
  assert.equal(mismatchRes.status, 403);
  assert.equal(mismatchMock.rpcCalls.some((c) => c.fn === 'accept_tenant_invitation'), false);

  // Existente intentando pestaña de nuevo usuario -> no borra cuenta existente
  let deletedExisting = false;
  const dupAdmin = {
    async createConfirmedAuthUser() {
      return { ok: false, alreadyExists: true, message: 'already_exists' };
    },
    async deleteAuthUserForCompensation() {
      deletedExisting = true;
      return { ok: true };
    },
  };
  const dupMock = createMockSupabase({
    user: null,
    rpcResponses: { inspect_tenant_invitation: { data: makeValidInspection(), error: null } },
  });
  const dupRes = await activateNewUserWithCodeService({
    supabase: dupMock,
    authAdmin: dupAdmin,
    code: SAMPLE_CODE,
    fullName: 'Existente',
    password: 'Password123',
    confirmPassword: 'Password123',
    ipKey: '10.13.0.2',
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.suggestExistingAccountLogin, true);
  assert.equal(deletedExisting, false);
});

/* -------------------------------------------------------------------------- */
/* 11. Concurrencia: misma invitación + dos activaciones para 1 plaza libre   */
/* -------------------------------------------------------------------------- */
test('GAP-04 (Concurrencia): serializa misma invitación y garantiza límite max_users ante dos activaciones concurrentes por la última plaza', async () => {
  // 11a) Dos intentos concurrentes sobre la MISMA invitación
  let releaseFirst;
  const gate = new Promise((r) => { releaseFirst = r; });
  let sameCodeCreates = 0;
  const sameCodeAdmin = {
    async createConfirmedAuthUser(input) {
      sameCodeCreates += 1;
      await gate;
      return { ok: true, userId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', email: input.email };
    },
    async deleteAuthUserForCompensation() { return { ok: true }; },
  };
  const sameCodeMock = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: { data: makeValidInspection(), error: null },
      accept_tenant_invitation: { data: TENANT_A, error: null },
    },
  });

  const p1 = activateNewUserWithCodeService({
    supabase: sameCodeMock,
    authAdmin: sameCodeAdmin,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    fullName: 'Uno',
    password: 'Password123',
    confirmPassword: 'Password123',
    ipKey: '10.14.0.1',
  });
  await new Promise((r) => setTimeout(r, 10));
  const p2 = activateNewUserWithCodeService({
    supabase: sameCodeMock,
    authAdmin: sameCodeAdmin,
    code: SAMPLE_CODE,
    tenantId: TENANT_A,
    fullName: 'Dos',
    password: 'Password123',
    confirmPassword: 'Password123',
    ipKey: '10.14.0.2',
  });
  const res2 = await p2;
  assert.equal(res2.ok, false);
  assert.equal(res2.status, 409);
  releaseFirst();
  assert.equal((await p1).ok, true);
  assert.equal(sameCodeCreates, 1);

  // 11b) Dos activaciones concurrentes de DOS códigos distintos cuando queda 1 sola plaza (max_users)
  let remainingSeats = 1;
  const compensatedUsers = [];
  let seq = 0;
  const seatAdmin = {
    async createConfirmedAuthUser(input) {
      seq += 1;
      return { ok: true, userId: `99999999-9999-4999-8999-00000000000${seq}`, email: input.email };
    },
    async deleteAuthUserForCompensation(userId) {
      compensatedUsers.push(userId);
      return { ok: true };
    },
  };

  function makeSeatSupabase(invId, email) {
    return createMockSupabase({
      user: null,
      rpcResponses: {
        inspect_tenant_invitation: {
          data: makeValidInspection({ invitation_id: invId, email }),
          error: null,
        },
        accept_tenant_invitation: async () => {
          if (remainingSeats <= 0) {
            return {
              data: null,
              error: { code: '23514', message: 'El plan permite hasta 2 usuarios activos. Actualmente hay 2.' },
            };
          }
          remainingSeats -= 1;
          return { data: TENANT_A, error: null };
        },
        get_my_invitation_activation_status: {
          data: {
            found: true,
            invitation_id: invId,
            invitation_status: 'pending',
            accepted_by_me: false,
            has_membership: false,
            tenant_id: TENANT_A,
            tenant_name: 'Bodega Norte',
            role: 'cajero',
          },
          error: null,
        },
      },
    });
  }

  const [seatA, seatB] = await Promise.all([
    activateNewUserWithCodeService({
      supabase: makeSeatSupabase(INV_ID, 'uno@kora.test'),
      authAdmin: seatAdmin,
      code: SAMPLE_CODE,
      tenantId: TENANT_A,
      fullName: 'Empleado Uno',
      password: 'Password123',
      confirmPassword: 'Password123',
      ipKey: '10.14.0.3',
    }),
    activateNewUserWithCodeService({
      supabase: makeSeatSupabase(INV_ID_2, 'dos@kora.test'),
      authAdmin: seatAdmin,
      code: SAMPLE_CODE_2,
      tenantId: TENANT_A,
      fullName: 'Empleado Dos',
      password: 'Password123',
      confirmPassword: 'Password123',
      ipKey: '10.14.0.4',
    }),
  ]);

  const outcomes = [seatA, seatB];
  assert.equal(outcomes.filter((r) => r.ok).length, 1);
  const failed = outcomes.find((r) => !r.ok);
  assert.equal(failed.status, 409);
  assert.equal(failed.compensated, true);
  assert.equal(compensatedUsers.length, 1);
});

/* -------------------------------------------------------------------------- */
/* 12. Admin intentando otorgar rol admin                                     */
/* -------------------------------------------------------------------------- */
test('GAP-04 (RBAC): admin no puede otorgar rol admin ni nadie puede otorgar owner', async () => {
  const adminMock = createMockSupabase({
    user: OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER.id, 'admin') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
  });
  testState.supabaseClient = adminMock;

  const adminToAdmin = await memberActions.createTenantInvitationAction(
    null,
    form({ email: 'otro-admin@kora.test', role: 'admin' })
  );
  assert.ok(adminToAdmin.error);
  assert.equal(adminMock.rpcCalls.length, 0);

  const ownerMock = createMockSupabase({
    user: OWNER,
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER.id, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
  });
  testState.supabaseClient = ownerMock;
  const ownerToOwner = await memberActions.createTenantInvitationAction(
    null,
    form({ email: 'otro-owner@kora.test', role: 'owner' })
  );
  assert.ok(ownerToOwner.error);
  assert.equal(ownerMock.rpcCalls.length, 0);
});

/* -------------------------------------------------------------------------- */
/* 13. Rate limiting distribuido entre instancias sin bloquear terceros       */
/* -------------------------------------------------------------------------- */
test('GAP-04 (Rate limit distribuido): límite compartido en PostgreSQL bloquea entre instancias sin afectar a terceros', async () => {
  // Simular estado compartido en PostgreSQL `activation_rate_limits` accedido por 2 instancias independientes
  const sharedPgBuckets = new Map();
  const MAX_CLIENT_ATTEMPTS = 15;

  function createInstanceClient() {
    return createMockSupabase({
      user: null,
      rpcResponses: {
        inspect_tenant_invitation: (args) => {
          const key = `inspect_client:${args.p_client_key}`;
          const nextCount = (sharedPgBuckets.get(key) ?? 0) + 1;
          sharedPgBuckets.set(key, nextCount);
          if (nextCount > MAX_CLIENT_ATTEMPTS) {
            return { data: { valid: false, reason: 'rate_limited' }, error: null };
          }
          return { data: { valid: false, reason: 'invalid' }, error: null };
        },
      },
    });
  }

  const instanceA = createInstanceClient();
  const instanceB = createInstanceClient();

  // 8 intentos en instancia A + 7 intentos en instancia B = 15 (permitidos)
  for (let i = 0; i < 8; i += 1) {
    const res = await inspectActivationCodeService({
      supabase: instanceA,
      code: SAMPLE_CODE,
      ipKey: '203.0.113.99',
    });
    assert.equal(res.status, 400);
  }
  for (let i = 0; i < 7; i += 1) {
    const res = await inspectActivationCodeService({
      supabase: instanceB,
      code: SAMPLE_CODE,
      ipKey: '203.0.113.99',
    });
    assert.equal(res.status, 400);
  }

  // Intento #16 en instancia A -> 429 distribuido
  const blocked = await inspectActivationCodeService({
    supabase: instanceA,
    code: SAMPLE_CODE,
    ipKey: '203.0.113.99',
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 429);

  // Un tercero legítimo (otra IP) NO resulta bloqueado por el atacante
  const thirdPartyClient = createMockSupabase({
    user: null,
    rpcResponses: {
      inspect_tenant_invitation: (args) => {
        const key = `inspect_client:${args.p_client_key}`;
        const nextCount = (sharedPgBuckets.get(key) ?? 0) + 1;
        sharedPgBuckets.set(key, nextCount);
        assert.ok(nextCount <= MAX_CLIENT_ATTEMPTS);
        return { data: makeValidInspection(), error: null };
      },
    },
  });
  const thirdPartyRes = await inspectActivationCodeService({
    supabase: thirdPartyClient,
    code: SAMPLE_CODE,
    ipKey: '198.51.100.77',
  });
  assert.equal(thirdPartyRes.ok, true);
});

/* -------------------------------------------------------------------------- */
/* 14. Ausencia del secreto en URL, ausencia de service role en cliente,      */
/*     perfil seguro y auditoría estática SQL de 00014 y 00015                */
/* -------------------------------------------------------------------------- */
test('GAP-04 (Auditoría estática): sin secreto en URL, sin service role en cliente, perfil seguro y 00014/00015 endurecidas', async () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const webSrc = path.join(repoRoot, 'apps/web/src');

  // 1) buildActivationPath nunca incluye query string ni secretos
  assert.equal(buildActivationPath(), '/activar-acceso');
  assert.doesNotMatch(buildActivationPath(), /[?#]|code=|token=|tenant=/i);

  // 2) Ningún archivo de UI/activación construye enlaces con `?code=` o `?token=`
  for (const rel of [
    'apps/web/src/app/(dashboard)/equipo/_components/TeamManagementPanel.tsx',
    'apps/web/src/app/activar-acceso/page.tsx',
    'apps/web/src/app/invitations/accept/page.tsx',
    'apps/web/src/lib/invitations/activation-code.ts',
  ]) {
    const content = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.doesNotMatch(content, /\/activar-acceso\?/, `${rel} no debe poner parámetros en /activar-acceso`);
    assert.doesNotMatch(content, /\/invitations\/accept\?/, `${rel} no debe poner parámetros en /invitations/accept`);
  }

  // 3) Ningún componente cliente ('use client') importa auth-admin, activation-service ni SUPABASE_SERVICE_ROLE_KEY
  for (const file of walkFiles(webSrc)) {
    if (!/\.(ts|tsx|js|mjs)$/.test(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    const isClientComponent = /^\s*['"]use client['"]/.test(content);
    if (isClientComponent) {
      assert.doesNotMatch(content, /SUPABASE_SERVICE_ROLE_KEY/, `Client file ${file} no puede mencionar SUPABASE_SERVICE_ROLE_KEY`);
      assert.doesNotMatch(content, /auth-admin/, `Client file ${file} no puede importar auth-admin`);
      assert.doesNotMatch(content, /activation-service/, `Client file ${file} no puede importar activation-service`);
    }
    assert.doesNotMatch(content, /NEXT_PUBLIC_.*SERVICE_ROLE/, `${file} no puede exponer service role en NEXT_PUBLIC_*`);
  }

  // 4) auth-admin.ts tiene límite de compilación servidor (`next/headers`) + guard de ejecución
  const authAdminSrc = fs.readFileSync(path.join(repoRoot, 'apps/web/src/lib/supabase/auth-admin.ts'), 'utf8');
  assert.match(authAdminSrc, /import ['"]next\/headers['"]/);
  assert.match(authAdminSrc, /assertServerOnly\(\)/);

  // 5) Perfil: actualiza nombre y exige contraseña actual al cambiar contraseña
  const profileMock = createMockSupabase({
    user: EXISTING_USER,
    rpcResponses: { update_my_profile: { data: 'Nombre Nuevo', error: null } },
  });
  testState.supabaseClient = profileMock;
  const nameRes = await profileActions.updateMyProfileAction(null, form({ full_name: 'Nombre Nuevo' }));
  assert.equal(nameRes.success, true);
  assert.deepEqual(profileMock.rpcCalls[0], { fn: 'update_my_profile', args: { p_full_name: 'Nombre Nuevo' } });

  const badCurrentMock = createMockSupabase({
    user: EXISTING_USER,
    signInResult: { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } },
  });
  testState.supabaseClient = badCurrentMock;
  const badPwd = await profileActions.changeMyPasswordAction(
    null,
    form({ current_password: 'Wrong123', new_password: 'NewPassword2', confirm_password: 'NewPassword2' })
  );
  assert.ok(badPwd.error);
  assert.equal(badCurrentMock.authCalls.some((c) => c.method === 'updateUser'), false);

  // 6) Migración 00014: 20 bytes exactos (160 bits íntegros), rate limiting distribuido deny-all,
  //    inspect sin auth.users, get_my_invitation_activation_status solo authenticated, idempotencia.
  const m14 = fs.readFileSync(path.join(repoRoot, 'supabase/migrations/00014_add_tenant_invitations.sql'), 'utf8');
  const m14Code = m14.replace(/--.*$/gm, '');
  assert.match(m14Code, /extensions\.gen_random_bytes\(20\)/);
  assert.doesNotMatch(m14Code, /extensions\.gen_random_bytes\(32\)/);
  assert.match(m14Code, /CREATE TABLE IF NOT EXISTS public\.activation_rate_limits/);
  assert.match(m14Code, /REVOKE ALL ON TABLE public\.activation_rate_limits FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(m14Code, /REVOKE ALL ON FUNCTION public\._consume_activation_rate_limit\([^)]*\)[\s\S]*?FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(m14Code, /GRANT EXECUTE ON FUNCTION public\.get_my_invitation_activation_status\(text, uuid\)[\s\S]*?TO authenticated;/);

  const inspectBody = m14Code.match(
    /CREATE OR REPLACE FUNCTION public\.inspect_tenant_invitation[\s\S]*?END;\s*\$function\$;/
  );
  assert.ok(inspectBody);
  assert.doesNotMatch(inspectBody[0], /auth\.users/i, 'inspect_tenant_invitation NUNCA debe consultar auth.users');

  // 7) Migración 00015: update_my_profile sin p_user_id, search_path fijo, solo authenticated
  const m15 = fs.readFileSync(path.join(repoRoot, 'supabase/migrations/00015_add_update_my_profile_rpc.sql'), 'utf8');
  const m15Code = m15.replace(/--.*$/gm, '');
  assert.match(m15Code, /CREATE OR REPLACE FUNCTION public\.update_my_profile\(p_full_name text\)/);
  assert.doesNotMatch(m15Code, /p_user_id/i);
  assert.match(m15Code, /SET search_path TO 'pg_catalog', 'public'/);
  assert.match(m15Code, /GRANT EXECUTE ON FUNCTION public\.update_my_profile\(text\)[\s\S]*?TO authenticated;/);
});
