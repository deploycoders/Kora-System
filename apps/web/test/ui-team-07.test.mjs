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
const teamHelpers = await import('../src/app/(dashboard)/equipo/_lib/team-helpers.ts');
const { computeTeamSeatQuota } = await import('../src/lib/team/seat-quota.ts');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ADMIN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADMIN_2_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbc';
const CAJERO_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ALMACEN_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const MEM_OWNER = '10000000-0000-4000-8000-000000000001';
const MEM_ADMIN = '10000000-0000-4000-8000-000000000002';
const MEM_ADMIN_2 = '10000000-0000-4000-8000-000000000003';
const MEM_CAJERO = '10000000-0000-4000-8000-000000000004';
const MEM_ALMACEN = '10000000-0000-4000-8000-000000000005';

const SAMPLE_MEMBERS = [
  {
    membership_id: MEM_OWNER,
    user_id: OWNER_ID,
    full_name: 'José Martínez',
    email: 'owner@kora.test',
    role: 'owner',
    is_active: true,
    joined_at: '2026-01-05T14:00:00Z',
  },
  {
    membership_id: MEM_ADMIN,
    user_id: ADMIN_ID,
    full_name: 'Ana Pérez',
    email: 'ana@kora.test',
    role: 'admin',
    is_active: true,
    joined_at: '2026-02-10T14:00:00Z',
  },
  {
    membership_id: MEM_ADMIN_2,
    user_id: ADMIN_2_ID,
    full_name: 'Carlos Gómez',
    email: 'carlos@kora.test',
    role: 'admin',
    is_active: true,
    joined_at: '2026-02-12T14:00:00Z',
  },
  {
    membership_id: MEM_CAJERO,
    user_id: CAJERO_ID,
    full_name: 'María López',
    email: 'maria@kora.test',
    role: 'cajero',
    is_active: true,
    joined_at: '2026-03-01T14:00:00Z',
  },
  {
    membership_id: MEM_ALMACEN,
    user_id: ALMACEN_ID,
    full_name: 'Luis Ramírez',
    email: 'luis@kora.test',
    role: 'almacen',
    is_active: false,
    joined_at: '2026-03-04T14:00:00Z',
  },
];

const NOW_MS = Date.parse('2026-05-01T12:00:00Z');
const SAMPLE_INVITATIONS = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    tenant_id: TENANT_A,
    email: 'nuevo.cajero@kora.test',
    role: 'cajero',
    status: 'pending',
    delivery_channel: 'manual_code',
    activation_mode: null,
    invited_by: OWNER_ID,
    accepted_by: null,
    expires_at: '2026-05-10T12:00:00Z',
    accepted_at: null,
    revoked_at: null,
    created_at: '2026-04-30T12:00:00Z',
    updated_at: '2026-04-30T12:00:00Z',
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    tenant_id: TENANT_A,
    email: 'admin.pendiente@kora.test',
    role: 'admin',
    status: 'pending',
    delivery_channel: 'manual_code',
    activation_mode: null,
    invited_by: OWNER_ID,
    accepted_by: null,
    expires_at: '2026-05-08T12:00:00Z',
    accepted_at: null,
    revoked_at: null,
    created_at: '2026-04-29T12:00:00Z',
    updated_at: '2026-04-29T12:00:00Z',
  },
  {
    id: '20000000-0000-4000-8000-000000000003',
    tenant_id: TENANT_A,
    email: 'expirado@kora.test',
    role: 'almacen',
    status: 'pending',
    delivery_channel: 'manual_code',
    activation_mode: null,
    invited_by: ADMIN_ID,
    accepted_by: null,
    expires_at: '2026-04-20T12:00:00Z',
    accepted_at: null,
    revoked_at: null,
    created_at: '2026-04-13T12:00:00Z',
    updated_at: '2026-04-13T12:00:00Z',
  },
];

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
      name: 'Comercial Kora',
      rif: 'J-12345678-9',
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
    max_users_snapshot: 6,
  };
}

function form(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, String(v));
  return fd;
}

test('TEAM07-01: matriz de permisos por rol refleja exactamente las reglas de owner y admin', () => {
  const [owner, admin, admin2, cajero, inactiveAlmacen] = SAMPLE_MEMBERS;

  // Owner sobre sí mismo: bloqueado
  const ownerSelf = teamHelpers.getMemberActionPermissions({
    actorRole: 'owner',
    actorUserId: OWNER_ID,
    target: owner,
    canManage: true,
  });
  assert.equal(ownerSelf.isSelf, true);
  assert.equal(ownerSelf.canEditRole, false);
  assert.equal(ownerSelf.canToggleActive, false);
  assert.equal(ownerSelf.canTransferOwnership, false);

  // Owner sobre admin activo: puede editar rol (admin/cajero/almacen), desactivar y transferir propiedad
  const ownerOnAdmin = teamHelpers.getMemberActionPermissions({
    actorRole: 'owner',
    actorUserId: OWNER_ID,
    target: admin,
    canManage: true,
  });
  assert.equal(ownerOnAdmin.canEditRole, true);
  assert.deepEqual(ownerOnAdmin.editableRoles, ['admin', 'cajero', 'almacen']);
  assert.equal(ownerOnAdmin.canToggleActive, true);
  assert.equal(ownerOnAdmin.canTransferOwnership, true);

  // Owner sobre miembro inactivo: NO puede transferir propiedad a inactivo
  const ownerOnInactive = teamHelpers.getMemberActionPermissions({
    actorRole: 'owner',
    actorUserId: OWNER_ID,
    target: inactiveAlmacen,
    canManage: true,
  });
  assert.equal(ownerOnInactive.canEditRole, true);
  assert.equal(ownerOnInactive.canToggleActive, true);
  assert.equal(ownerOnInactive.canTransferOwnership, false);

  // Admin sobre owner: prohibido
  const adminOnOwner = teamHelpers.getMemberActionPermissions({
    actorRole: 'admin',
    actorUserId: ADMIN_ID,
    target: owner,
    canManage: true,
  });
  assert.equal(adminOnOwner.canEditRole, false);
  assert.equal(adminOnOwner.canToggleActive, false);
  assert.equal(adminOnOwner.canTransferOwnership, false);

  // Admin sobre otro admin: prohibido
  const adminOnOtherAdmin = teamHelpers.getMemberActionPermissions({
    actorRole: 'admin',
    actorUserId: ADMIN_ID,
    target: admin2,
    canManage: true,
  });
  assert.equal(adminOnOtherAdmin.canEditRole, false);
  assert.equal(adminOnOtherAdmin.canToggleActive, false);

  // Admin sobre cajero: permitido solo entre cajero y almacen, sin transferencia
  const adminOnCajero = teamHelpers.getMemberActionPermissions({
    actorRole: 'admin',
    actorUserId: ADMIN_ID,
    target: cajero,
    canManage: true,
  });
  assert.equal(adminOnCajero.canEditRole, true);
  assert.deepEqual(adminOnCajero.editableRoles, ['cajero', 'almacen']);
  assert.equal(adminOnCajero.canToggleActive, true);
  assert.equal(adminOnCajero.canTransferOwnership, false);

  // Suscripción inactiva: bloquea mutaciones
  const ownerReadOnly = teamHelpers.getMemberActionPermissions({
    actorRole: 'owner',
    actorUserId: OWNER_ID,
    target: cajero,
    canManage: false,
  });
  assert.equal(ownerReadOnly.canEditRole, false);
  assert.equal(ownerReadOnly.canToggleActive, false);
  assert.equal(ownerReadOnly.canTransferOwnership, false);

  // Revocación de invitaciones: admin no puede revocar invitación de rol admin
  assert.equal(
    teamHelpers.canRevokeInvitation({
      actorRole: 'admin',
      canManage: true,
      invitation: SAMPLE_INVITATIONS[1],
      nowMs: NOW_MS,
    }),
    false
  );
  assert.equal(
    teamHelpers.canRevokeInvitation({
      actorRole: 'owner',
      canManage: true,
      invitation: SAMPLE_INVITATIONS[1],
      nowMs: NOW_MS,
    }),
    true
  );
  // Invitación expirada no es revocable
  assert.equal(
    teamHelpers.canRevokeInvitation({
      actorRole: 'owner',
      canManage: true,
      invitation: SAMPLE_INVITATIONS[2],
      nowMs: NOW_MS,
    }),
    false
  );
});

test('TEAM07-02: métricas reales de Equipo y cupo de usuarios excluyen invitaciones expiradas', () => {
  const metrics = teamHelpers.computeTeamMetrics(SAMPLE_MEMBERS, SAMPLE_INVITATIONS, NOW_MS);
  assert.equal(metrics.totalMembers, 5);
  assert.equal(metrics.activeMembers, 4);
  assert.equal(metrics.inactiveMembers, 1);
  assert.equal(metrics.pendingInvitations, 2);
  assert.deepEqual(metrics.byRole, {
    owner: 1,
    admin: 2,
    cajero: 1,
    almacen: 1,
  });

  const quota = computeTeamSeatQuota({
    members: SAMPLE_MEMBERS,
    invitations: SAMPLE_INVITATIONS,
    subscription: { max_users_snapshot: 6, plan_name_snapshot: 'Pro' },
    nowMs: NOW_MS,
  });
  assert.equal(quota.occupiedSeats, 6);
  assert.equal(quota.availableSeats, 0);
  assert.equal(quota.isAtLimit, true);
});

test('TEAM07-03: búsqueda insensible a acentos, filtros combinables y ordenación coherente', () => {
  // Búsqueda sin acento encuentra "José Martínez"
  const byName = teamHelpers.filterAndSortMembers(SAMPLE_MEMBERS, {
    query: 'jose martinez',
    role: 'all',
    status: 'all',
  });
  assert.equal(byName.length, 1);
  assert.equal(byName[0].user_id, OWNER_ID);

  // Búsqueda por correo encuentra "ana@kora.test"
  const byEmail = teamHelpers.filterAndSortMembers(SAMPLE_MEMBERS, {
    query: 'ana@kora',
    role: 'all',
    status: 'all',
  });
  assert.equal(byEmail.length, 1);
  assert.equal(byEmail[0].user_id, ADMIN_ID);

  // Filtro por rol + estado inactivo
  const inactiveAlmacen = teamHelpers.filterAndSortMembers(SAMPLE_MEMBERS, {
    query: '',
    role: 'almacen',
    status: 'inactive',
  });
  assert.equal(inactiveAlmacen.length, 1);
  assert.equal(inactiveAlmacen[0].user_id, ALMACEN_ID);

  // Ordenación: activos primero, owner primero, inactivos al final
  const allSorted = teamHelpers.filterAndSortMembers(SAMPLE_MEMBERS, {
    query: '',
    role: 'all',
    status: 'all',
  });
  assert.equal(allSorted[0].role, 'owner');
  assert.equal(allSorted[allSorted.length - 1].is_active, false);

  // Filtro de invitaciones expiradas detecta pending vencidas
  const expiredInvs = teamHelpers.filterInvitations(
    SAMPLE_INVITATIONS,
    { query: '', role: 'all', status: 'expired' },
    NOW_MS
  );
  assert.equal(expiredInvs.length, 1);
  assert.equal(expiredInvs[0].email, 'expirado@kora.test');

  assert.equal(teamHelpers.getMemberInitials('José Martínez', 'owner@kora.test'), 'JM');
  assert.equal(teamHelpers.getMemberInitials(null, 'maria@kora.test'), 'MA');
});

test('TEAM07-04: Server Actions aplican RBAC real en cambio de rol, activación y transferencia', async () => {
  testState.cookieStore = createMemoryCookieStore({ kora_tenant_id: TENANT_A });

  // Admin intentando promover cajero a admin -> bloqueado sin tocar RPC de escritura
  const adminMock = createMockSupabase({
    user: { id: ADMIN_ID, email: 'ana@kora.test', user_metadata: {} },
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, ADMIN_ID, 'admin') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      get_tenant_members: { data: SAMPLE_MEMBERS, error: null },
      update_tenant_member_role: { data: MEM_CAJERO, error: null },
      set_tenant_member_active: { data: MEM_CAJERO, error: null },
    },
  });
  testState.supabaseClient = adminMock;

  const promoteBlocked = await memberActions.updateTenantMemberRoleAction(
    null,
    form({ membership_id: MEM_CAJERO, role: 'admin' })
  );
  assert.ok(promoteBlocked.error);
  assert.equal(
    adminMock.rpcCalls.some((c) => c.fn === 'update_tenant_member_role'),
    false
  );

  // Admin cambiando cajero -> almacen -> permitido
  const staffRoleChange = await memberActions.updateTenantMemberRoleAction(
    null,
    form({ membership_id: MEM_CAJERO, role: 'almacen' })
  );
  assert.equal(staffRoleChange.success, true);
  assert.equal(
    adminMock.rpcCalls.some((c) => c.fn === 'update_tenant_member_role'),
    true
  );

  // Admin intentando transferir propiedad -> bloqueado
  const transferBlocked = await memberActions.transferTenantOwnershipAction(
    null,
    form({ user_id: CAJERO_ID })
  );
  assert.ok(transferBlocked.error);

  // Owner transfiriendo propiedad a miembro activo -> permitido
  const ownerMock = createMockSupabase({
    user: { id: OWNER_ID, email: 'owner@kora.test', user_metadata: {} },
    membershipByTenant: { [TENANT_A]: makeMembership(TENANT_A, OWNER_ID, 'owner') },
    subscriptionByTenant: { [TENANT_A]: makeSub(TENANT_A) },
    rpcResponses: {
      get_tenant_members: { data: SAMPLE_MEMBERS, error: null },
      transfer_tenant_ownership: { data: MEM_ADMIN, error: null },
    },
  });
  testState.supabaseClient = ownerMock;

  const transferInactiveBlocked = await memberActions.transferTenantOwnershipAction(
    null,
    form({ user_id: ALMACEN_ID })
  );
  assert.ok(transferInactiveBlocked.error);

  const transferOk = await memberActions.transferTenantOwnershipAction(
    null,
    form({ user_id: ADMIN_ID })
  );
  assert.equal(transferOk.success, true);
  assert.equal(
    ownerMock.rpcCalls.some((c) => c.fn === 'transfer_tenant_ownership'),
    true
  );
});

test('TEAM07-05: auditoría de seguridad y sistema de diseño del módulo Equipo', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const equipoDir = path.join(repoRoot, 'apps/web/src/app/(dashboard)/equipo');

  assert.equal(fs.existsSync(path.join(equipoDir, 'page.tsx')), true);
  assert.equal(fs.existsSync(path.join(equipoDir, 'loading.tsx')), true);
  assert.equal(fs.existsSync(path.join(equipoDir, 'error.tsx')), true);
  assert.equal(
    fs.existsSync(path.join(equipoDir, '_components/TeamManagementPanel.tsx')),
    true
  );

  const panelSrc = fs.readFileSync(
    path.join(equipoDir, '_components/TeamManagementPanel.tsx'),
    'utf8'
  );
  const inviteSrc = fs.readFileSync(
    path.join(equipoDir, '_components/InviteMemberDialog.tsx'),
    'utf8'
  );
  const passwordInfoSrc = fs.readFileSync(
    path.join(equipoDir, '_components/PasswordRecoveryInfoDialog.tsx'),
    'utf8'
  );

  // Portal DropdownMenu para evitar recorte por overflow + vistas desktop y móvil separadas
  assert.match(panelSrc, /DropdownMenu/);
  assert.match(panelSrc, /hidden overflow-hidden md:block/);
  assert.match(panelSrc, /md:hidden/);
  assert.match(panelSrc, /ConfirmDialog/);

  // Sin query strings ni secretos en /activar-acceso
  assert.doesNotMatch(panelSrc, /\/activar-acceso\?/);
  assert.doesNotMatch(inviteSrc, /\/activar-acceso\?/);

  // Política segura de contraseñas: jamás permitir escribir contraseña de otro usuario
  assert.equal(teamHelpers.PASSWORD_RECOVERY_POLICY.automatedEmailResetAvailable, false);
  assert.doesNotMatch(passwordInfoSrc, /type="password"/);
  assert.doesNotMatch(passwordInfoSrc, /resetPasswordForEmail/);
  assert.doesNotMatch(passwordInfoSrc, /updateUserById/);
});
