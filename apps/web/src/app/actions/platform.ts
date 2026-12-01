'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  assignPlatformSubscription,
  createPlatformBillingOption,
  createPlatformPlan,
  createPlatformTenant,
  replacePlatformSubscription,
  setPlatformBillingOptionActive,
  setPlatformPlanActive,
  setPlatformSubscriptionStatus,
  updatePlatformBillingOption,
  updatePlatformPlan,
  type Json,
} from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { toBackendError } from '@/lib/errors/backend-error';

export type PlatformActionState = {
  success?: boolean;
  id?: string;
  error?: string;
};

const uuidSchema = z.string().uuid();
const billingPeriodSchema = z.enum(['monthly', 'quarterly', 'semiannual', 'annual']);
const billingCurrencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{3,10}$/);
const subscriptionStatusValueSchema = z.enum(['active', 'suspended', 'cancelled']);

const createPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(1).max(500),
  maxUsers: z.coerce.number().int().min(1).max(10000),
});

const updatePlanSchema = z.object({
  planId: uuidSchema,
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(1).max(500),
  maxUsers: z.coerce.number().int().min(1).max(10000),
});

const createBillingOptionSchema = z.object({
  planId: uuidSchema,
  billingPeriod: billingPeriodSchema,
  currencyCode: billingCurrencySchema,
  priceAmount: z.coerce.number().finite().nonnegative(),
});

const updateBillingOptionSchema = z.object({
  optionId: uuidSchema,
  currencyCode: billingCurrencySchema,
  priceAmount: z.coerce.number().finite().nonnegative(),
});

const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(160),
  ownerEmail: z.string().trim().email(),
  billingOptionId: uuidSchema,
  rif: z.string().trim().max(40).optional(),
  defaultIva: z.coerce.number().finite().min(0).max(100).optional(),
  startsAt: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional(),
});

const assignOrReplaceSubscriptionSchema = z.object({
  tenantId: uuidSchema,
  billingOptionId: uuidSchema,
  startsAt: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional(),
});

const setSubscriptionStatusSchema = z.object({
  tenantId: uuidSchema,
  newStatus: subscriptionStatusValueSchema,
  reason: z.string().trim().max(500).optional(),
});

function parseFeaturesJson(raw: FormDataEntryValue | null): { ok: true; value: Json } | { ok: false } {
  const text = String(raw ?? '').trim();
  if (!text) return { ok: true, value: {} };
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, value: parsed as Json };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

async function resolvePlatformAdminContext() {
  const supabase = await createClient();
  try {
    await requirePlatformAdmin(supabase);
    return { supabase };
  } catch (error) {
    const backendError = toBackendError(error);
    if (backendError.status >= 500) {
      console.error('[platform-action] Could not verify platform admin', error);
    }
    return { error: backendError.message };
  }
}

async function completePlatformRpc(
  result: PromiseLike<{ data: string | null; error: unknown }>,
  operation: string
): Promise<PlatformActionState> {
  const { data, error } = await result;
  if (error) {
    console.error(`[platform-action] ${operation} failed`, error);
    return { error: 'No se pudo completar la operación. Verifica los datos y vuelve a intentar.' };
  }
  revalidatePath('/platform');
  return { success: true, id: data ?? undefined };
}

/* -------------------------------------------------------------------------- */
/* Planes                                                                     */
/* -------------------------------------------------------------------------- */

export async function createPlatformPlanAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const parsed = createPlanSchema.safeParse({
    code: formData.get('code'),
    name: formData.get('name'),
    description: formData.get('description'),
    maxUsers: formData.get('max_users'),
  });
  if (!parsed.success) return { error: 'Los datos del plan no son válidos' };

  const features = parseFeaturesJson(formData.get('features'));
  if (!features.ok) return { error: 'El formato de funcionalidades (JSON) no es válido' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(
    createPlatformPlan(ctx.supabase, { ...parsed.data, features: features.value }),
    'create-plan'
  );
}

export async function updatePlatformPlanAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const parsed = updatePlanSchema.safeParse({
    planId: formData.get('plan_id'),
    name: formData.get('name'),
    description: formData.get('description'),
    maxUsers: formData.get('max_users'),
  });
  if (!parsed.success) return { error: 'Los datos para actualizar el plan no son válidos' };

  const features = parseFeaturesJson(formData.get('features'));
  if (!features.ok) return { error: 'El formato de funcionalidades (JSON) no es válido' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(
    updatePlatformPlan(ctx.supabase, { ...parsed.data, features: features.value }),
    'update-plan'
  );
}

export async function setPlatformPlanActiveAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const planId = uuidSchema.safeParse(formData.get('plan_id'));
  const activeRaw = String(formData.get('is_active') ?? '');
  if (!planId.success || !['true', 'false'].includes(activeRaw)) {
    return { error: 'Plan y estado válido requeridos' };
  }

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(
    setPlatformPlanActive(ctx.supabase, planId.data, activeRaw === 'true'),
    'set-plan-active'
  );
}

/* -------------------------------------------------------------------------- */
/* Opciones de facturación                                                    */
/* -------------------------------------------------------------------------- */

export async function createBillingOptionAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const parsed = createBillingOptionSchema.safeParse({
    planId: formData.get('plan_id'),
    billingPeriod: formData.get('billing_period'),
    currencyCode: formData.get('currency_code'),
    priceAmount: formData.get('price_amount'),
  });
  if (!parsed.success) return { error: 'Los datos de la opción de facturación no son válidos' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(createPlatformBillingOption(ctx.supabase, parsed.data), 'create-billing-option');
}

export async function updateBillingOptionAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const parsed = updateBillingOptionSchema.safeParse({
    optionId: formData.get('option_id'),
    currencyCode: formData.get('currency_code'),
    priceAmount: formData.get('price_amount'),
  });
  if (!parsed.success) return { error: 'Los datos para actualizar la opción de facturación no son válidos' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(updatePlatformBillingOption(ctx.supabase, parsed.data), 'update-billing-option');
}

export async function setBillingOptionActiveAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const optionId = uuidSchema.safeParse(formData.get('option_id'));
  const activeRaw = String(formData.get('is_active') ?? '');
  if (!optionId.success || !['true', 'false'].includes(activeRaw)) {
    return { error: 'Opción de facturación y estado válido requeridos' };
  }

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(
    setPlatformBillingOptionActive(ctx.supabase, optionId.data, activeRaw === 'true'),
    'set-billing-option-active'
  );
}

/* -------------------------------------------------------------------------- */
/* Negocios (Tenants) y Suscripciones                                         */
/* -------------------------------------------------------------------------- */

export async function createPlatformTenantAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const rawIva = formData.get('default_iva');
  const parsed = createTenantSchema.safeParse({
    name: formData.get('name'),
    ownerEmail: formData.get('owner_email'),
    billingOptionId: formData.get('billing_option_id'),
    rif: String(formData.get('rif') ?? '').trim() || undefined,
    defaultIva: rawIva !== null && String(rawIva).trim() !== '' ? rawIva : undefined,
    startsAt: String(formData.get('starts_at') ?? '').trim() || undefined,
    notes: String(formData.get('notes') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Los datos del negocio o propietario no son válidos' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(createPlatformTenant(ctx.supabase, parsed.data), 'create-platform-tenant');
}

export async function assignSubscriptionAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const parsed = assignOrReplaceSubscriptionSchema.safeParse({
    tenantId: formData.get('tenant_id'),
    billingOptionId: formData.get('billing_option_id'),
    startsAt: String(formData.get('starts_at') ?? '').trim() || undefined,
    notes: String(formData.get('notes') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Los datos de asignación de suscripción no son válidos' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(assignPlatformSubscription(ctx.supabase, parsed.data), 'assign-subscription');
}

export async function replaceSubscriptionAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const parsed = assignOrReplaceSubscriptionSchema.safeParse({
    tenantId: formData.get('tenant_id'),
    billingOptionId: formData.get('billing_option_id'),
    notes: String(formData.get('notes') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Los datos para sustituir la suscripción no son válidos' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(replacePlatformSubscription(ctx.supabase, parsed.data), 'replace-subscription');
}

export async function setSubscriptionStatusAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const parsed = setSubscriptionStatusSchema.safeParse({
    tenantId: formData.get('tenant_id'),
    newStatus: formData.get('new_status'),
    reason: String(formData.get('reason') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Los datos para cambiar el estado de suscripción no son válidos' };

  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  return completePlatformRpc(setPlatformSubscriptionStatus(ctx.supabase, parsed.data), 'set-subscription-status');
}
