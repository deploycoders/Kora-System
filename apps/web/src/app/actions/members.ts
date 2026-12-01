'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  addTenantMember,
  getTenantMembers,
  setTenantMemberActive,
  transferTenantOwnership,
  updateTenantMemberRole,
  type AppRole,
  type TenantMember,
} from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export type MembersActionState = { success?: boolean; error?: string; data?: TenantMember[] };
const MANAGERS = ['owner', 'admin'] as const;
const ROLES: readonly AppRole[] = ['owner', 'admin', 'cajero', 'almacen'];
const STAFF_ROLES: readonly AppRole[] = ['cajero', 'almacen'];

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
  return ROLES.includes(role as AppRole) ? role as AppRole : null;
}

async function loadMembers(context: Exclude<Awaited<ReturnType<typeof resolveManagementContext>>, { error: string }>) {
  const { data, error } = await getTenantMembers(context.supabase, context.tenantId);
  if (error) {
    console.error('[members-action] Could not load members', error);
    return { error: 'No se pudo consultar el equipo del negocio' } as const;
  }
  return { members: data ?? [] } as const;
}

async function completeWrite(result: PromiseLike<{ error: unknown }>, operation: string): Promise<MembersActionState> {
  const { error } = await result;
  if (error) {
    console.error(`[members-action] ${operation} failed`, error);
    return { error: 'No se pudo completar la operación. Verifica los datos y vuelve a intentar.' };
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

export async function addTenantMemberAction(_previous: MembersActionState | null, formData: FormData): Promise<MembersActionState> {
  const userId = String(formData.get('user_id') ?? '').trim();
  const role = parseRole(formData.get('role'));
  if (!userId || !role || role === 'owner') return { error: 'Usuario existente y rol válido requeridos' };

  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };
  if (context.role === 'admin' && !STAFF_ROLES.includes(role)) return { error: 'No tienes permisos para asignar ese rol' };
  return completeWrite(addTenantMember(context.supabase, context.tenantId, userId, role), 'add-member');
}

export async function updateTenantMemberRoleAction(_previous: MembersActionState | null, formData: FormData): Promise<MembersActionState> {
  const membershipId = String(formData.get('membership_id') ?? '').trim();
  const newRole = parseRole(formData.get('role'));
  if (!membershipId || !newRole || newRole === 'owner') return { error: 'Membresía y rol válido requeridos' };

  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };
  const result = await loadMembers(context);
  if ('error' in result) return { error: result.error };
  const target = result.members.find((member) => member.membership_id === membershipId);
  if (!target || target.role === 'owner' || target.user_id === context.userId) {
    return { error: 'No se puede modificar esa membresía' };
  }
  if (context.role === 'admin' && (target.role === 'admin' || !STAFF_ROLES.includes(newRole))) {
    return { error: 'No tienes permisos para modificar ese miembro' };
  }
  return completeWrite(updateTenantMemberRole(context.supabase, context.tenantId, membershipId, newRole), 'update-member-role');
}

export async function setTenantMemberActiveAction(_previous: MembersActionState | null, formData: FormData): Promise<MembersActionState> {
  const membershipId = String(formData.get('membership_id') ?? '').trim();
  const activeValue = String(formData.get('is_active') ?? '');
  if (!membershipId || !['true', 'false'].includes(activeValue)) return { error: 'Membresía y estado válido requeridos' };

  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };
  const result = await loadMembers(context);
  if ('error' in result) return { error: result.error };
  const target = result.members.find((member) => member.membership_id === membershipId);
  if (!target || target.role === 'owner' || target.user_id === context.userId) {
    return { error: 'No puedes desactivar al propietario ni tu propia membresía' };
  }
  if (context.role === 'admin' && target.role === 'admin') return { error: 'No tienes permisos para modificar ese miembro' };
  return completeWrite(setTenantMemberActive(context.supabase, context.tenantId, membershipId, activeValue === 'true'), 'set-member-active');
}

export async function transferTenantOwnershipAction(_previous: MembersActionState | null, formData: FormData): Promise<MembersActionState> {
  const newOwnerUserId = String(formData.get('user_id') ?? '').trim();
  if (!newOwnerUserId) return { error: 'Debes seleccionar un miembro como nuevo propietario' };

  const context = await resolveManagementContext();
  if ('error' in context) return { error: context.error };
  if (context.role !== 'owner') return { error: 'Solo el propietario puede transferir la propiedad' };
  const result = await loadMembers(context);
  if ('error' in result) return { error: result.error };
  if (newOwnerUserId === context.userId || !result.members.some((member) => member.user_id === newOwnerUserId && member.is_active)) {
    return { error: 'El nuevo propietario debe ser otro miembro activo del negocio' };
  }
  return completeWrite(transferTenantOwnership(context.supabase, context.tenantId, newOwnerUserId), 'transfer-ownership');
}
