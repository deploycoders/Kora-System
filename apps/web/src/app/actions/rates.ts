'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { registerExchangeRate } from '@kora/db';
import {
  normalizeExchangeRateCode,
  parsePositiveRateDecimal,
  rateDecimalToNumber,
} from '@kora/domain';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export type CreateRateState = {
  success?: boolean;
  error?: string;
};

const RATE_WRITE_ROLES = ['owner', 'admin', 'cajero'] as const;

export async function createExchangeRateAction(
  _prevState: CreateRateState | null,
  formData: FormData
): Promise<CreateRateState> {
  const rawCode = String(formData.get('currency_code') ?? '').trim();
  const currencyCode = normalizeExchangeRateCode(rawCode);
  const rateValueRaw = String(formData.get('rate_value') ?? '').trim();
  const sourceNote = String(formData.get('source_note') ?? '').trim() || null;

  if (!currencyCode) {
    return { error: 'Código de moneda no permitido. Usa bcv_usd, euro o usdt.' };
  }

  const normalizedDecimal = parsePositiveRateDecimal(rateValueRaw, 6);
  if (!normalizedDecimal) {
    return { error: 'El valor de la tasa debe ser un número positivo mayor a 0' };
  }
  const rateValue = rateDecimalToNumber(normalizedDecimal);

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return { error: 'No se encontró una empresa activa seleccionada' };
  }

  const supabase = await createClient();
  let context;
  try {
    context = await requireTenantRole(supabase, RATE_WRITE_ROLES, tenantId);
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
    return {
      error: mapSupabaseError(insertError, 'No se pudo guardar la tasa. Intenta nuevamente.').message,
    };
  }

  revalidatePath('/tasas');
  revalidatePath('/ventas');
  revalidatePath('/caja');
  revalidatePath('/', 'layout');

  return { success: true };
}
