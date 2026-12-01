'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { requireTenantRole } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getOpenCashRegister, openCashRegister, closeCashRegister } from '@kora/db';

export type CashRegisterActionState = { success?: boolean; sessionId?: string; error?: string };
const CASH_REGISTER_ROLES = ['owner', 'admin', 'cajero'] as const;
const uuidSchema = z.string().uuid();

async function cashContext(options: { allowInactiveSubscription?: boolean } = {}) {
  const tenantId = (await cookies()).get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) return { error: 'No se encontró una empresa activa seleccionada' as const };
  const supabase = await createClient();
  try {
    const context = await requireTenantRole(supabase, CASH_REGISTER_ROLES, tenantId, options);
    return { supabase, tenantId: context.tenant.id };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) console.error('[cash-register] Context validation failed', error);
    return { error: backendError.message };
  }
}

function parseFiniteNumber(raw: FormDataEntryValue | null, label: string, minimum: number) {
  const value = Number(String(raw ?? ''));
  if (!Number.isFinite(value) || value < minimum) return { error: `${label} no es válido` };
  return { value };
}

function parseCountedSummary(formData: FormData) {
  const fields = [
    ['cash_usd', 'Efectivo contado USD'],
    ['cash_bs', 'Efectivo contado Bs'],
    ['pago_movil_bs', 'Pago móvil contado Bs'],
    ['transfer_bs', 'Transferencias contadas Bs'],
    ['usdt', 'USDT contado'],
  ] as const;
  const summary: Record<(typeof fields)[number][0], number> = {
    cash_usd: 0,
    cash_bs: 0,
    pago_movil_bs: 0,
    transfer_bs: 0,
    usdt: 0,
  };

  for (const [field, label] of fields) {
    const parsed = parseFiniteNumber(formData.get(field), label, 0);
    if ('error' in parsed) return parsed;
    summary[field] = parsed.value;
  }
  return { value: summary };
}

export async function openCashRegisterAction(_previous: CashRegisterActionState | null, formData: FormData): Promise<CashRegisterActionState> {
  const openingCashBs = parseFiniteNumber(formData.get('opening_cash_bs'), 'El efectivo inicial en bolívares', 0);
  const openingCashUsd = parseFiniteNumber(formData.get('opening_cash_usd'), 'El efectivo inicial en dólares', 0);
  const openingRateBcvUsd = parseFiniteNumber(formData.get('opening_rate_bcv_usd'), 'La tasa BCV', Number.MIN_VALUE);
  if ('error' in openingCashBs) return { error: openingCashBs.error };
  if ('error' in openingCashUsd) return { error: openingCashUsd.error };
  if ('error' in openingRateBcvUsd) return { error: openingRateBcvUsd.error };

  const context = await cashContext();
  if ('error' in context) return { error: context.error };
  const { data: openSession, error: sessionError } = await getOpenCashRegister(context.supabase, context.tenantId);
  if (sessionError) {
    console.error('[cash-register] Could not check open session', sessionError);
    return { error: 'No se pudo verificar el estado de caja.' };
  }
  if (openSession) return { error: 'Ya existe una sesión de caja abierta.' };

  const { data, error } = await openCashRegister(context.supabase, context.tenantId, {
    openingCashBs: openingCashBs.value,
    openingCashUsd: openingCashUsd.value,
    openingRateBcvUsd: openingRateBcvUsd.value,
  });
  if (error) {
    console.error('[cash-register] Open RPC failed', error);
    return { error: 'No se pudo abrir la caja. Verifica si ya existe una sesión abierta.' };
  }
  if (!data) return { error: 'La operación no devolvió el identificador de la sesión.' };
  revalidatePath('/caja');
  return { success: true, sessionId: data };
}

export async function closeCashRegisterAction(_previous: CashRegisterActionState | null, formData: FormData): Promise<CashRegisterActionState> {
  const sessionId = String(formData.get('session_id') ?? '').trim();
  if (!uuidSchema.safeParse(sessionId).success) return { error: 'Identificador de sesión de caja inválido' };
  const countedSummary = parseCountedSummary(formData);
  if ('error' in countedSummary) return { error: countedSummary.error };
  const closingRate = parseFiniteNumber(formData.get('closing_rate_bcv_usd'), 'La tasa de cierre BCV', Number.MIN_VALUE);
  if ('error' in closingRate) return { error: closingRate.error };
  const notes = String(formData.get('notes') ?? '').trim();

  // El cierre de una caja abierta se permite aunque la suscripción esté vencida
  // o suspendida, siempre que el tenant esté activo (coherente con close_cash_register).
  const context = await cashContext({ allowInactiveSubscription: true });
  if ('error' in context) return { error: context.error };
  const { data, error } = await closeCashRegister(context.supabase, context.tenantId, {
    sessionId,
    countedSummary: countedSummary.value,
    closingRateBcvUsd: closingRate.value,
    notes: notes || undefined,
  });
  if (error) {
    console.error('[cash-register] Close RPC failed', error);
    return { error: 'No se pudo cerrar la caja. Verifica la sesión y vuelve a intentar.' };
  }
  if (!data) return { error: 'La operación no devolvió el identificador del cierre.' };
  revalidatePath('/caja');
  return { success: true, sessionId: data };
}
