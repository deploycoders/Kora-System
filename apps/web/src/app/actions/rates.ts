'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  registerExchangeRate,
  SQL_EXCHANGE_RATE_CODES,
  type SqlExchangeRateCode,
} from '@kora/db';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';

export type CreateRateState = {
  success?: boolean;
  error?: string;
};

const RATE_WRITE_ROLES = ['owner', 'admin', 'cajero'] as const;

function isSqlExchangeRateCode(value: string): value is SqlExchangeRateCode {
  return (SQL_EXCHANGE_RATE_CODES as readonly string[]).includes(value);
}

export async function createExchangeRateAction(
  _prevState: CreateRateState | null,
  formData: FormData
): Promise<CreateRateState> {
  const currencyCode = String(formData.get('currency_code') ?? '').trim().toLowerCase();
  const rateValueRaw = String(formData.get('rate_value') ?? '');
  const sourceNote = String(formData.get('source_note') ?? '').trim() || null;

  if (!isSqlExchangeRateCode(currencyCode)) {
    return { error: 'Código de moneda no permitido. Usa bcv_usd, euro o usdt.' };
  }

  const rateValue = parseFloat(rateValueRaw);
  if (!Number.isFinite(rateValue) || rateValue <= 0) {
    return { error: 'El valor de la tasa debe ser un número positivo mayor a 0' };
  }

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
  revalidatePath('/', 'layout');

  return { success: true };
}
