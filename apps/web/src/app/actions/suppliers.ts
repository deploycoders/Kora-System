'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { createSupplier, setSupplierActive, updateSupplier, type SupplierInput } from '@kora/db';

export type SupplierActionState = { success?: boolean; error?: string };
const SUPPLIER_WRITE_ROLES = ['owner', 'admin', 'almacen'] as const;

async function supplierWriteContext() {
  const tenantId = (await cookies()).get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) return { error: 'No se encontró una empresa activa seleccionada' as const };
  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, SUPPLIER_WRITE_ROLES, tenantId);
    return { supabase, tenantId: context.tenant.id };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) console.error('[supplier-action] Tenant validation failed', error);
    return { error: backendError.message };
  }
}

function supplierInput(formData: FormData): SupplierInput {
  return {
    name: String(formData.get('name') ?? '').trim(),
    rifOrId: String(formData.get('rif_or_id') ?? '').trim() || null,
    phone: String(formData.get('phone') ?? '').trim() || null,
    notes: String(formData.get('notes') ?? '').trim() || null,
  };
}

async function finishSupplierWrite(result: Promise<{ error: unknown }>, operation: string): Promise<SupplierActionState> {
  const { error } = await result;
  if (error) {
    console.error(`[supplier-action] ${operation} failed`, error);
    return {
      error: mapSupabaseError(error, 'No se pudo guardar el proveedor. Intenta nuevamente.').message,
    };
  }
  revalidatePath('/proveedores');
  revalidatePath('/inventario');
  return { success: true };
}

export async function createSupplierAction(_previous: SupplierActionState | null, formData: FormData): Promise<SupplierActionState> {
  const input = supplierInput(formData);
  if (!input.name) return { error: 'El nombre del proveedor es obligatorio' };
  const context = await supplierWriteContext();
  if ('error' in context) return { error: context.error };
  return finishSupplierWrite(createSupplier(context.supabase, context.tenantId, input), 'create');
}

export async function updateSupplierAction(_previous: SupplierActionState | null, formData: FormData): Promise<SupplierActionState> {
  const supplierId = String(formData.get('supplier_id') ?? '').trim();
  const input = supplierInput(formData);
  if (!supplierId || !input.name) return { error: 'Identificador y nombre del proveedor son obligatorios' };
  const context = await supplierWriteContext();
  if ('error' in context) return { error: context.error };
  return finishSupplierWrite(updateSupplier(context.supabase, context.tenantId, { ...input, supplierId }), 'update');
}

export async function setSupplierActiveAction(_previous: SupplierActionState | null, formData: FormData): Promise<SupplierActionState> {
  const supplierId = String(formData.get('supplier_id') ?? '').trim();
  const activeValue = String(formData.get('is_active') ?? '');
  if (!supplierId || !['true', 'false'].includes(activeValue)) return { error: 'Datos de activación inválidos' };
  const context = await supplierWriteContext();
  if ('error' in context) return { error: context.error };
  return finishSupplierWrite(setSupplierActive(context.supabase, context.tenantId, supplierId, activeValue === 'true'), 'set-active');
}
