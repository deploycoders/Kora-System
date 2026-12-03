'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { updateTenantSettings } from '@kora/db';

export type TenantSettingsActionState = {
  success?: boolean;
  error?: string;
};

const SETTINGS_ROLES = ['owner', 'admin'] as const;
const STRICT_DECIMAL_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

export async function updateTenantSettingsAction(
  _prevState: TenantSettingsActionState | null,
  formData: FormData
): Promise<TenantSettingsActionState> {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return { error: 'No se encontró una empresa activa seleccionada.' };
  }

  const supabase = await createClient();
  let resolvedTenantId: string;
  try {
    const context = await requireTenantRole(supabase, SETTINGS_ROLES, tenantId);
    resolvedTenantId = context.tenant.id;
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[tenant-settings] Context validation failed', error);
    }
    return { error: backendError.message };
  }

  const name = String(formData.get('name') ?? '').trim();
  const rifRaw = String(formData.get('rif') ?? '').trim();
  const ivaRaw = String(formData.get('default_iva') ?? '').trim();

  if (!name) {
    return { error: 'El nombre del negocio es obligatorio.' };
  }
  if (name.length > 120) {
    return { error: 'El nombre del negocio no puede superar los 120 caracteres.' };
  }
  if (rifRaw.length > 40) {
    return { error: 'El RIF no puede superar los 40 caracteres.' };
  }
  if (!ivaRaw || !STRICT_DECIMAL_RE.test(ivaRaw)) {
    return { error: 'El IVA por defecto debe ser un número válido entre 0 y 100.' };
  }
  const defaultIva = Number(ivaRaw);
  if (!Number.isFinite(defaultIva) || defaultIva < 0 || defaultIva > 100) {
    return { error: 'El IVA por defecto debe estar entre 0 y 100.' };
  }

  const { error } = await updateTenantSettings(supabase, resolvedTenantId, {
    name,
    rif: rifRaw || null,
    defaultIva,
  });

  if (error) {
    console.error('[tenant-settings] Could not update tenant settings', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/configuracion');
  revalidatePath('/ventas');
  revalidatePath('/', 'layout');
  return { success: true };
}
