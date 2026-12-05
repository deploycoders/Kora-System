'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  closeCashRegister,
  getCashRegisterSession,
  getOpenCashRegister,
  openCashRegister,
} from '@kora/db';

export type CashRegisterActionState = {
  success?: boolean;
  sessionId?: string;
  closureId?: string;
  error?: string;
};

const CASH_REGISTER_ROLES = ['owner', 'admin', 'cajero'] as const;
const uuidSchema = z.string().uuid();

async function cashContext(
  options: { allowInactiveSubscription?: boolean; featureKey?: string } = {}
) {
  const tenantId = (await cookies()).get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) return { error: 'No se encontró una empresa activa seleccionada' as const };
  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, CASH_REGISTER_ROLES, tenantId, options);
    return {
      supabase,
      tenantId: context.tenant.id,
      userId: context.user.id,
      role: context.role,
    };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[cash-register] Context validation failed', error);
    }
    return { error: backendError.message };
  }
}

function parseFiniteNumber(
  raw: FormDataEntryValue | null,
  label: string,
  options: { minimum: number; strictlyGreater?: boolean }
) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '') {
    return { error: `${label} es obligatorio.` };
  }
  const value = Number(trimmed);
  const invalidMin = options.strictlyGreater
    ? value <= options.minimum
    : value < options.minimum;
  if (!Number.isFinite(value) || invalidMin) {
    return { error: `${label} no es válido.` };
  }
  return { value };
}

function parseCountedSummary(formData: FormData) {
  const fields = [
    ['cash_usd', 'Efectivo contado USD'],
    ['cash_bs', 'Efectivo contado Bs'],
    ['pago_movil_bs', 'Pago móvil contado Bs'],
    ['transfer_bs', 'Transferencias contadas Bs'],
    ['card_usd', 'Tarjeta USD'],
    ['card_bs', 'Tarjeta Bs'],
    ['usdt', 'USDT contado'],
  ] as const;

  const summary: Record<(typeof fields)[number][0], number> = {
    cash_usd: 0,
    cash_bs: 0,
    pago_movil_bs: 0,
    transfer_bs: 0,
    card_usd: 0,
    card_bs: 0,
    usdt: 0,
  };

  for (const [field, label] of fields) {
    const parsed = parseFiniteNumber(formData.get(field), label, { minimum: 0 });
    if ('error' in parsed) return parsed;
    summary[field] = parsed.value;
  }
  return { value: summary };
}

export async function openCashRegisterAction(
  _previous: CashRegisterActionState | null,
  formData: FormData
): Promise<CashRegisterActionState> {
  const openingCashUsd = parseFiniteNumber(
    formData.get('opening_cash_usd'),
    'El efectivo inicial en dólares',
    { minimum: 0 }
  );
  const openingCashBs = parseFiniteNumber(
    formData.get('opening_cash_bs'),
    'El efectivo inicial en bolívares',
    { minimum: 0 }
  );
  const openingRateBcvUsd = parseFiniteNumber(
    formData.get('opening_rate_bcv_usd'),
    'La tasa BCV',
    { minimum: 0, strictlyGreater: true }
  );

  if ('error' in openingCashUsd) return { error: openingCashUsd.error };
  if ('error' in openingCashBs) return { error: openingCashBs.error };
  if ('error' in openingRateBcvUsd) return { error: openingRateBcvUsd.error };

  const context = await cashContext({ featureKey: 'cash_register' });
  if ('error' in context) return { error: context.error };

  const { data: openSession, error: sessionError } = await getOpenCashRegister(
    context.supabase,
    context.tenantId
  );
  if (sessionError) {
    console.error('[cash-register] Could not check open session', sessionError);
    return { error: 'No se pudo verificar el estado de caja.' };
  }
  if (openSession) {
    return { error: 'Ya existe una sesión de caja abierta para este negocio.' };
  }

  const { data, error } = await openCashRegister(context.supabase, context.tenantId, {
    openingCashBs: openingCashBs.value,
    openingCashUsd: openingCashUsd.value,
    openingRateBcvUsd: openingRateBcvUsd.value,
  });

  if (error) {
    console.error('[cash-register] Open RPC failed', error);
    return {
      error: mapSupabaseError(
        error,
        'No se pudo abrir la caja. Verifica si ya existe una sesión abierta.'
      ).message,
    };
  }
  if (!data) {
    return { error: 'La operación no devolvió el identificador de la sesión.' };
  }

  revalidatePath('/caja');
  revalidatePath('/ventas');
  revalidatePath('/');
  return { success: true, sessionId: data };
}

export async function closeCashRegisterAction(
  _previous: CashRegisterActionState | null,
  formData: FormData
): Promise<CashRegisterActionState> {
  const sessionId = String(formData.get('session_id') ?? '').trim();
  if (!uuidSchema.safeParse(sessionId).success) {
    return { error: 'Identificador de sesión de caja inválido.' };
  }

  const countedSummary = parseCountedSummary(formData);
  if ('error' in countedSummary) return { error: countedSummary.error };

  const closingRate = parseFiniteNumber(
    formData.get('closing_rate_bcv_usd'),
    'La tasa de cierre BCV',
    { minimum: 0, strictlyGreater: true }
  );
  if ('error' in closingRate) return { error: closingRate.error };

  const notes = String(formData.get('notes') ?? '').trim();
  if (notes.length > 500) {
    return { error: 'Las notas de cierre no pueden superar los 500 caracteres.' };
  }

  // El cierre de una caja abierta se permite aunque la suscripción esté vencida
  // o suspendida, siempre que el tenant esté activo (coherente con close_cash_register).
  const context = await cashContext({ allowInactiveSubscription: true });
  if ('error' in context) return { error: context.error };

  const { data: session, error: sessionError } = await getCashRegisterSession(
    context.supabase,
    context.tenantId,
    sessionId
  );
  if (sessionError) {
    console.error('[cash-register] Could not fetch session before close', sessionError);
    return { error: 'No se pudo consultar la sesión de caja.' };
  }
  if (!session) {
    return { error: 'La sesión de caja no existe para este negocio.' };
  }
  if (session.status !== 'open' || session.closed_at !== null) {
    return { error: 'Esta sesión de caja ya está cerrada.' };
  }
  if (session.opened_by !== context.userId && context.role === 'cajero') {
    return {
      error: 'Solo quien abrió la sesión, un propietario o un administrador puede cerrarla.',
    };
  }

  const { data, error } = await closeCashRegister(context.supabase, context.tenantId, {
    sessionId,
    countedSummary: countedSummary.value,
    closingRateBcvUsd: closingRate.value,
    notes: notes || undefined,
  });

  if (error) {
    console.error('[cash-register] Close RPC failed', error);
    return {
      error: mapSupabaseError(
        error,
        'No se pudo cerrar la caja. Verifica la sesión y vuelve a intentar.'
      ).message,
    };
  }
  if (!data) {
    return { error: 'La operación no devolvió el identificador del cierre.' };
  }

  revalidatePath('/caja');
  revalidatePath('/ventas');
  revalidatePath('/');
  return { success: true, sessionId, closureId: data };
}
