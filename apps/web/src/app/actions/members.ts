'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  acceptTenantInvitation,
  addTenantMember,
  createTenantInvitation,
  getTenantMembers,
  rejectTenantInvitation,
  revokeTenantInvitation,
  setTenantMemberActive,
  transferTenantOwnership,
  updateTenantMemberRole,
  type AppRole,
  type CreatedTenantInvitation,
  type InvitableTenantRole,
  type TenantMember,
} from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export type MembersActionState = {
  success?: boolean;
  error?: string;
  data?: TenantMember[];
  invitation?: CreatedTenantInvitation;
  tenantId?: string;
};

const MANAGERS = ['owner', 'admin'] as const;
const ROLES: readonly AppRole[] = ['owner', 'admin', 'cajero', 'almacen'];
const STAFF_ROLES: readonly AppRole[] = ['cajero', 'almacen'];
const INVITABLE_ROLES: readonly InvitableTenantRole[] = ['admin', 'cajero', 'almacen'];
const uuidSchema = z.string().uuid();
const emailSchema = z.string().trim().email().max(254);

async function resolveManagementContext() {
  const tenantId = (await cookies()).get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) return { error: 'No se encontró una empresa activa seleccionada' as const };

  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, MANAGERS, tenantId);
    return { supabase, tenantId: context.tenant.id, userId: context.user.id, role: context.role };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[members-action] Could not validate management context', error);
    }
    return { error: backendError.message };
  }
}

function parseRole(value: FormDataEntryValue | null): AppRole | null {
  const role = String(value ?? '');
  return ROLES.includes(role as AppRole) ? (role as AppRole) : null;
}

function parseInvitableRole(value: FormDataEntryValue | null): InvitableTenantRole | null {
  const role = String(value ?? '');
  return INVITABLE_ROLES.includes(role as InvitableTenantRole) ? (role as InvitableTenantRole) : null;
}

async function loadMembers(
  context: Exclude<Awaited<ReturnType<typeof resolveManagementContext>>, { error: string }>
) {
  const { data, error } = await getTenantMembers(context.supabase, context.tenantId);
  if (error) {
    console.error('[members-action] Could not load members', error);
    return { error: mapSupabaseError(error, 'No se pudo consultar el equipo del negocio').message } as const;
  }
  return { members: data ?? [] } as const;
}

async function completeWrite(
  result: PromiseLike<{ error: unknown }>,
  operation: string
): Promise<MembersActionState> {
  const { error } = await result;
  if (error) {
    console.error(`[members-action] ${operation} failed`, error);
    return {
      error: mapSupabaseError(
        error,
        'No se pudo completar la operación. Verifica los datos y vuelve a intentar.'
      ).message,
    };
  }
  revalidatePath('/equipo');
  return { success: true };
}

export async function getTenantMembersAction(): Promise<MembersActionState> {
  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };
  const result = await loadMembers(context);
  return 'error' in result ? { error: result.error } : { data: result.members };
}

export async function createTenantInvitationAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };

  const emailParsed = emailSchema.safeParse(formData.get('email'));
  const role = parseInvitableRole(formData.get('role'));
  const expiresRaw = String(formData.get('expires_in_days') ?? '7').trim();
  const expiresInDays = Number.parseInt(expiresRaw, 10);

  if (!emailParsed.success) {
    return { error: 'Debes indicar un correo electrónico válido' };
  }
  if (!role) {
    return { error: 'Debes seleccionar un rol válido (admin, cajero o almacen)' };
  }
  if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 30) {
    return { error: 'La vigencia de la invitación debe estar entre 1 y 30 días' };
  }
  if (context.role === 'admin' && !STAFF_ROLES.includes(role)) {
    return { error: 'Solo el propietario puede invitar administradores' };
  }

  const { data, error } = await createTenantInvitation(context.supabase, context.tenantId, {
    email: emailParsed.data.toLowerCase(),
    role,
    expiresInDays,
    deliveryChannel: 'manual_code',
  });

  if (error || !data) {
    console.error('[members-action] create-invitation failed', error);
    return {
      error: mapSupabaseError(error, 'No se pudo generar el código de activación. Verifica el correo y el cupo del plan.').message,
    };
  }

  revalidatePath('/equipo');
  return { success: true, invitation: data };
}

export async function revokeTenantInvitationAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };

  const invitationId = String(formData.get('invitation_id') ?? '').trim();
  if (!uuidSchema.safeParse(invitationId).success) {
    return { error: 'Identificador de invitación inválido' };
  }

  return completeWrite(
    revokeTenantInvitation(context.supabase, context.tenantId, invitationId),
    'revoke-invitation'
  );
}

export async function acceptTenantInvitationAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const supabase = await createClient();
  try {
    await requireAuthenticatedUser(supabase);
  } catch (error) {
    return { error: toBackendError(error).message };
  }

  const token = String(formData.get('token') ?? '').trim();
  const tenantIdRaw = String(formData.get('tenant_id') ?? '').trim();
  if (token.replace(/[\s-]+/g, '').length < 32) {
    return { error: 'El código de activación no es válido' };
  }
  if (tenantIdRaw && !uuidSchema.safeParse(tenantIdRaw).success) {
    return { error: 'El identificador de negocio no es válido' };
  }

  const { data, error } = await acceptTenantInvitation(
    supabase,
    token,
    tenantIdRaw
      ? { tenantId: tenantIdRaw, activationMode: 'existing_account' }
      : undefined
  );
  if (error || !data) {
    console.error('[members-action] accept-invitation failed', error);
    return {
      error: mapSupabaseError(error, 'No se pudo aceptar la invitación.').message,
    };
  }

  revalidatePath('/select-tenant');
  revalidatePath('/equipo');
  return { success: true, tenantId: data };
}

export async function rejectTenantInvitationAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const supabase = await createClient();
  try {
    await requireAuthenticatedUser(supabase);
  } catch (error) {
    return { error: toBackendError(error).message };
  }

  const invitationId = String(formData.get('invitation_id') ?? '').trim();
  if (!uuidSchema.safeParse(invitationId).success) {
    return { error: 'Identificador de invitación inválido' };
  }

  const { error } = await rejectTenantInvitation(supabase, invitationId);
  if (error) {
    console.error('[members-action] reject-invitation failed', error);
    return {
      error: mapSupabaseError(error, 'No se pudo rechazar la invitación.').message,
    };
  }

  revalidatePath('/invitations/accept');
  return { success: true };
}

export async function addTenantMemberAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };

  const userId = String(formData.get('user_id') ?? '').trim();
  const role = parseRole(formData.get('role'));
  if (!uuidSchema.safeParse(userId).success || !role || role === 'owner') {
    return { error: 'Usuario existente y rol válido requeridos' };
  }
  if (context.role === 'admin' && !STAFF_ROLES.includes(role)) {
    return { error: 'No tienes permisos para asignar ese rol' };
  }
  return completeWrite(addTenantMember(context.supabase, context.tenantId, userId, role), 'add-member');
}

export async function updateTenantMemberRoleAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };

  const membershipId = String(formData.get('membership_id') ?? '').trim();
  const newRole = parseRole(formData.get('role'));
  if (!uuidSchema.safeParse(membershipId).success || !newRole || newRole === 'owner') {
    return { error: 'Membresía y rol válido requeridos' };
  }

  const result = await loadMembers(context);
  if ('error' in result) return { error: result.error };
  const target = result.members.find((member) => member.membership_id === membershipId);
  if (!target || target.role === 'owner' || target.user_id === context.userId) {
    return { error: 'No se puede modificar esa membresía' };
  }
  if (context.role === 'admin' && (target.role === 'admin' || !STAFF_ROLES.includes(newRole))) {
    return { error: 'No tienes permisos para modificar ese miembro' };
  }
  return completeWrite(
    updateTenantMemberRole(context.supabase, context.tenantId, membershipId, newRole),
    'update-member-role'
  );
}

export async function setTenantMemberActiveAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };

  const membershipId = String(formData.get('membership_id') ?? '').trim();
  const activeValue = String(formData.get('is_active') ?? '');
  if (!uuidSchema.safeParse(membershipId).success || !['true', 'false'].includes(activeValue)) {
    return { error: 'Membresía y estado válido requeridos' };
  }

  const result = await loadMembers(context);
  if ('error' in result) return { error: result.error };
  const target = result.members.find((member) => member.membership_id === membershipId);
  if (!target || target.role === 'owner' || target.user_id === context.userId) {
    return { error: 'No puedes desactivar al propietario ni tu propia membresía' };
  }
  if (context.role === 'admin' && target.role === 'admin') {
    return { error: 'No tienes permisos para modificar ese miembro' };
  }
  return completeWrite(
    setTenantMemberActive(context.supabase, context.tenantId, membershipId, activeValue === 'true'),
    'set-member-active'
  );
}

export async function transferTenantOwnershipAction(
  _previous: MembersActionState | null,
  formData: FormData
): Promise<MembersActionState> {
  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };

  if (context.role !== 'owner') {
    return { error: 'Solo el propietario puede transferir la propiedad' };
  }

  const newOwnerUserId = String(formData.get('user_id') ?? '').trim();
  if (!uuidSchema.safeParse(newOwnerUserId).success) {
    return { error: 'Debes seleccionar un miembro como nuevo propietario' };
  }

  const result = await loadMembers(context);
  if ('error' in result) return { error: result.error };
  if (
    newOwnerUserId === context.userId ||
    !result.members.some((member) => member.user_id === newOwnerUserId && member.is_active)
  ) {
    return { error: 'El nuevo propietario debe ser otro miembro activo del negocio' };
  }
  return completeWrite(
    transferTenantOwnership(context.supabase, context.tenantId, newOwnerUserId),
    'transfer-ownership'
  );
}
