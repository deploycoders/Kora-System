'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { registerExchangeRate } from '@kora/db';
import { requireTenantMember } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';

export type CreateRateState = {
  success?: boolean;
  error?: string;
};

export async function createExchangeRateAction(
  _prevState: CreateRateState | null,
  formData: FormData
): Promise<CreateRateState> {
  const currencyCode = (formData.get('currency_code') as string)?.trim().toUpperCase();
  const rateValueRaw = formData.get('rate_value') as string;
  const sourceNote = (formData.get('source_note') as string)?.trim() || null;

  if (!currencyCode) {
    return { error: 'Debes seleccionar o especificar la moneda' };
  }

  const rateValue = parseFloat(rateValueRaw);
  if (!Number.isFinite(rateValue) || rateValue <= 0) {
    return { error: 'El valor de la tasa debe ser un número positivo mayor a 0' };
  }

  const cookieStore = await cookies();
  const tenantId = cookieStore.get('kora_tenant_id')?.value;
  if (!tenantId) {
    return { error: 'No se encontró una empresa activa seleccionada' };
  }

  const supabase = await createClient();
  let context;
  try {
    context = await requireTenantMember(supabase, tenantId);
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[rate-action] Could not validate tenant context', error);
    }
    return { error: backendError.message };
  }

  const { error: insertError } = await registerExchangeRate(
    supabase,
    context.tenant.id,
    currencyCode,
    rateValue,
    sourceNote ?? undefined
  );

  if (insertError) {
    console.error('[rate-action] Could not create exchange rate', insertError);
    return { error: 'No se pudo guardar la tasa. Intenta nuevamente.' };
  }

  revalidatePath('/tasas');
  revalidatePath('/', 'layout');

  return { success: true };
}
