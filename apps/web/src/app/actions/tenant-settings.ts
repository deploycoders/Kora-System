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
  fieldErrors?: {
    name?: string;
    rif?: string;
    default_iva?: string;
  };
  updated?: {
    name: string;
    rif: string | null;
    defaultIva: number;
  };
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
  let currentTenant: { id: string; name: string; rif: string | null; default_iva: number };
  try {
    const context = await requireTenantRole(supabase, SETTINGS_ROLES, tenantId);
    currentTenant = {
      id: context.tenant.id,
      name: context.tenant.name,
      rif: context.tenant.rif,
      default_iva: Number(context.tenant.default_iva),
    };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[tenant-settings] Context validation failed', error);
    }
    return { error: backendError.message };
  }

  const hasName = formData.has('name');
  const hasRif = formData.has('rif');
  const hasIva = formData.has('default_iva');

  if (!hasName && !hasRif && !hasIva) {
    return { error: 'No se enviaron cambios para guardar.' };
  }

  const fieldErrors: NonNullable<TenantSettingsActionState['fieldErrors']> = {};

  let nextName = currentTenant.name;
  if (hasName) {
    const rawName = String(formData.get('name') ?? '').trim();
    if (!rawName) {
      fieldErrors.name = 'El nombre del negocio es obligatorio.';
    } else if (rawName.length > 120) {
      fieldErrors.name = 'El nombre del negocio no puede superar los 120 caracteres.';
    } else {
      nextName = rawName;
    }
  }

  let nextRif: string | null = currentTenant.rif;
  if (hasRif) {
    const rawRif = String(formData.get('rif') ?? '').trim();
    if (rawRif.length > 40) {
      fieldErrors.rif = 'El RIF no puede superar los 40 caracteres.';
    } else {
      nextRif = rawRif || null;
    }
  }

  let nextIva = currentTenant.default_iva;
  if (hasIva) {
    const rawIva = String(formData.get('default_iva') ?? '').trim().replace(',', '.');
    if (!rawIva || !STRICT_DECIMAL_RE.test(rawIva)) {
      fieldErrors.default_iva = 'El IVA por defecto debe ser un número válido entre 0 y 100.';
    } else {
      const parsedIva = Number(rawIva);
      if (!Number.isFinite(parsedIva) || parsedIva < 0 || parsedIva > 100) {
        fieldErrors.default_iva = 'El IVA por defecto debe estar entre 0 y 100.';
      } else {
        nextIva = Math.round(parsedIva * 100) / 100;
      }
    }
  }

  const firstFieldError =
    fieldErrors.name ?? fieldErrors.rif ?? fieldErrors.default_iva;
  if (firstFieldError) {
    return { error: firstFieldError, fieldErrors };
  }

  const { error } = await updateTenantSettings(supabase, currentTenant.id, {
    name: nextName,
    rif: nextRif,
    defaultIva: nextIva,
  });

  if (error) {
    console.error('[tenant-settings] Could not update tenant settings', error);
    const backendError = toBackendError(error);
    return { error: backendError.message };
  }

  revalidatePath('/configuracion');
  revalidatePath('/ventas');
  revalidatePath('/reportes');
  revalidatePath('/', 'layout');
  return { success: true };
}
