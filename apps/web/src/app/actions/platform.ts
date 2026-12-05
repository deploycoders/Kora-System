'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  assignPlatformSubscription,
  createPlatformBillingOption,
  createPlatformPlan,
  getPlatformBillingOptions,
  getPlatformPlanById,
  replacePlatformSubscription,
  setPlatformBillingOptionActive,
  setPlatformPlanActive,
  setPlatformSubscriptionStatus,
  setPlatformTenantActive,
  updatePlatformBillingOption,
  updatePlatformPlan,
  type CreatedTenantInvitation,
  type Json,
} from '@kora/db';
import {
  mergeCanonicalPlanFeatures,
  parsePlanFeaturesFromFormEntries,
  parseSubscriptionReplacementMode,
  validateCreateBillingOptionInput,
  validateCreatePlanMetadata,
  validateUpdateBillingOptionInput,
  validateUpdatePlanMetadata,
} from '@kora/domain';
import { createClient } from '@/lib/supabase/server';
import { requirePlatformAdmin } from '@/lib/permissions/authorize';
import { mapSupabaseError, toBackendError } from '@/lib/errors/backend-error';
import {
  provisionPlatformTenantService,
  type OwnerProvisioningMode,
} from '@/lib/platform/tenant-provisioning-service';

export type PlatformActionState = {
  success?: boolean;
  id?: string;
  error?: string;
  warning?: string;
  ownerMode?: OwnerProvisioningMode;
  activation?: CreatedTenantInvitation | null;
  recoveredRetry?: boolean;
  partialActivationPending?: boolean;
};

const uuidSchema = z.string().uuid();
const subscriptionStatusValueSchema = z.enum(['active', 'suspended', 'cancelled']);

const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(160),
  ownerEmail: z.string().trim().email(),
  billingOptionId: uuidSchema,
  rif: z.string().trim().max(40).optional(),
  defaultIva: z.coerce.number().finite().min(0).max(100).optional(),
  startsAt: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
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

function revalidatePlatformViews() {
  revalidatePath('/platform', 'layout');
  revalidatePath('/platform/plans');
  revalidatePath('/platform/tenants');
  revalidatePath('/platform/subscriptions');
}

async function completePlatformRpc(
  result: PromiseLike<{ data: string | null; error: unknown }>,
  operation: string,
  fallbackMessage = 'No se pudo completar la operación. Verifica los datos y vuelve a intentar.'
): Promise<PlatformActionState> {
  const { data, error } = await result;
  if (error) {
    console.error(`[platform-action] ${operation} failed`, error);
    return { error: mapSupabaseError(error, fallbackMessage).message };
  }
  revalidatePlatformViews();
  return { success: true, id: data ?? undefined };
}

/* -------------------------------------------------------------------------- */
/* Planes                                                                     */
/* -------------------------------------------------------------------------- */

export async function createPlatformPlanAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const meta = validateCreatePlanMetadata({
    code: formData.get('code'),
    name: formData.get('name'),
    description: formData.get('description'),
    maxUsers: formData.get('max_users'),
  });
  if (!meta.ok) return { error: meta.error };

  const featuresResult = parsePlanFeaturesFromFormEntries(formData.entries());
  if (!featuresResult.ok) return { error: featuresResult.error };

  return completePlatformRpc(
    createPlatformPlan(ctx.supabase, {
      ...meta.data,
      features: featuresResult.data as Json,
    }),
    'create-plan',
    'No se pudo crear el plan comercial.'
  );
}

export async function updatePlatformPlanAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const meta = validateUpdatePlanMetadata({
    planId: formData.get('plan_id'),
    name: formData.get('name'),
    description: formData.get('description'),
    maxUsers: formData.get('max_users'),
  });
  if (!meta.ok) return { error: meta.error };

  const featuresResult = parsePlanFeaturesFromFormEntries(formData.entries());
  if (!featuresResult.ok) return { error: featuresResult.error };

  const { data: existingPlan, error: fetchError } = await getPlatformPlanById(
    ctx.supabase,
    meta.data.planId
  );
  if (fetchError) {
    console.error('[platform-action] get-plan-by-id failed', fetchError);
    return { error: mapSupabaseError(fetchError, 'No se pudo consultar el plan actual.').message };
  }
  if (!existingPlan) {
    return { error: 'El plan seleccionado no existe.' };
  }

  const mergedFeatures = mergeCanonicalPlanFeatures(
    existingPlan.features,
    featuresResult.data
  ) as Json;

  return completePlatformRpc(
    updatePlatformPlan(ctx.supabase, {
      ...meta.data,
      features: mergedFeatures,
    }),
    'update-plan',
    'No se pudo actualizar el plan comercial.'
  );
}

export async function setPlatformPlanActiveAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const planId = uuidSchema.safeParse(formData.get('plan_id'));
  const activeRaw = String(formData.get('is_active') ?? '');
  if (!planId.success || !['true', 'false'].includes(activeRaw)) {
    return { error: 'Debes indicar un plan y un estado válidos.' };
  }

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
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const validated = validateCreateBillingOptionInput({
    planId: formData.get('plan_id'),
    billingPeriod: formData.get('billing_period'),
    currencyCode: formData.get('currency_code'),
    priceAmount: formData.get('price_amount'),
  });
  if (!validated.ok) return { error: validated.error };

  const [{ data: plan, error: planError }, { data: existingOptions, error: optionsError }] =
    await Promise.all([
      getPlatformPlanById(ctx.supabase, validated.data.planId),
      getPlatformBillingOptions(ctx.supabase, validated.data.planId),
    ]);

  if (planError || optionsError) {
    const dbErr = planError ?? optionsError;
    console.error('[platform-action] precheck-billing-option failed', dbErr);
    return {
      error: mapSupabaseError(dbErr, 'No se pudo verificar el estado del plan seleccionado.').message,
    };
  }

  if (!plan) {
    return { error: 'El plan seleccionado no existe.' };
  }

  if (!plan.is_active) {
    return {
      error: 'El plan seleccionado está inactivo. Actívalo antes de añadir opciones de facturación.',
    };
  }

  const periodAlreadyExists = (existingOptions ?? []).some(
    (opt) => opt.billing_period.trim().toLowerCase() === validated.data.billingPeriod
  );
  if (periodAlreadyExists) {
    return {
      error: 'Ya existe una opción de facturación registrada para ese plan y periodo.',
    };
  }

  return completePlatformRpc(
    createPlatformBillingOption(ctx.supabase, validated.data),
    'create-billing-option',
    'No se pudo crear la opción de facturación.'
  );
}

export async function updateBillingOptionAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const validated = validateUpdateBillingOptionInput({
    optionId: formData.get('option_id'),
    currencyCode: formData.get('currency_code'),
    priceAmount: formData.get('price_amount'),
  });
  if (!validated.ok) return { error: validated.error };

  return completePlatformRpc(
    updateBillingOptionActionRpc(ctx.supabase, validated.data),
    'update-billing-option',
    'No se pudo actualizar la opción de facturación.'
  );
}

function updateBillingOptionActionRpc(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: { optionId: string; currencyCode: string; priceAmount: number }
) {
  return updatePlatformBillingOption(supabase, input);
}

export async function setBillingOptionActiveAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const optionId = uuidSchema.safeParse(formData.get('option_id'));
  const activeRaw = String(formData.get('is_active') ?? '');
  if (!optionId.success || !['true', 'false'].includes(activeRaw)) {
    return { error: 'Opción de facturación y estado válido requeridos.' };
  }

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
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const rawIva = formData.get('default_iva');
  const parsed = createTenantSchema.safeParse({
    name: formData.get('name'),
    ownerEmail: formData.get('owner_email'),
    billingOptionId: formData.get('billing_option_id'),
    rif: String(formData.get('rif') ?? '').trim() || undefined,
    defaultIva: rawIva !== null && String(rawIva).trim() !== '' ? rawIva : undefined,
    startsAt: String(formData.get('starts_at') ?? '').trim() || undefined,
    notes: String(formData.get('notes') ?? '').trim() || undefined,
    idempotencyKey: String(formData.get('idempotency_key') ?? '').trim() || undefined,
  });
  if (!parsed.success) {
    return {
      error:
        'Verifica los datos del negocio: nombre (mínimo 2 caracteres), correo válido del propietario, opción de facturación e IVA entre 0 y 100.',
    };
  }

  const result = await provisionPlatformTenantService({
    supabase: ctx.supabase,
    input: parsed.data,
  });

  if (!result.ok) {
    return { error: result.error };
  }

  revalidatePlatformViews();
  return {
    success: true,
    id: result.tenantId,
    ownerMode: result.ownerMode,
    activation: result.activation,
    recoveredRetry: result.recoveredRetry || result.recoveredAfterNetworkError || false,
    partialActivationPending: result.partialActivationPending ?? false,
    warning: result.warning,
  };
}

export async function assignSubscriptionAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const parsed = assignOrReplaceSubscriptionSchema.safeParse({
    tenantId: formData.get('tenant_id'),
    billingOptionId: formData.get('billing_option_id'),
    startsAt: String(formData.get('starts_at') ?? '').trim() || undefined,
    notes: String(formData.get('notes') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Los datos de asignación de suscripción no son válidos' };

  return completePlatformRpc(assignPlatformSubscription(ctx.supabase, parsed.data), 'assign-subscription');
}

export async function replaceSubscriptionAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const modeResult = parseSubscriptionReplacementMode(formData.get('mode'));
  if (!modeResult.ok) {
    return { error: modeResult.error };
  }

  const parsed = assignOrReplaceSubscriptionSchema.safeParse({
    tenantId: formData.get('tenant_id'),
    billingOptionId: formData.get('billing_option_id'),
    notes: String(formData.get('notes') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Los datos para sustituir la suscripción no son válidos' };

  return completePlatformRpc(
    replacePlatformSubscription(ctx.supabase, {
      tenantId: parsed.data.tenantId,
      billingOptionId: parsed.data.billingOptionId,
      notes: parsed.data.notes ?? null,
      mode: modeResult.value,
    }),
    'replace-subscription'
  );
}

export async function setSubscriptionStatusAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const parsed = setSubscriptionStatusSchema.safeParse({
    tenantId: formData.get('tenant_id'),
    newStatus: formData.get('new_status'),
    reason: String(formData.get('reason') ?? '').trim() || undefined,
  });
  if (!parsed.success) return { error: 'Los datos para cambiar el estado de suscripción no son válidos' };

  return completePlatformRpc(setPlatformSubscriptionStatus(ctx.supabase, parsed.data), 'set-subscription-status');
}

export async function setPlatformTenantActiveAction(
  _prev: PlatformActionState | null,
  formData: FormData
): Promise<PlatformActionState> {
  const ctx = await resolvePlatformAdminContext();
  if ('error' in ctx) return { error: ctx.error };

  const tenantId = uuidSchema.safeParse(formData.get('tenant_id'));
  const activeRaw = String(formData.get('is_active') ?? '');
  const reason = String(formData.get('reason') ?? '').trim() || undefined;

  if (!tenantId.success || !['true', 'false'].includes(activeRaw)) {
    return { error: 'Negocio y estado válido requeridos' };
  }
  if (reason && reason.length > 500) {
    return { error: 'El motivo no puede superar los 500 caracteres' };
  }

  return completePlatformRpc(
    setPlatformTenantActive(ctx.supabase, tenantId.data, activeRaw === 'true', reason),
    'set-tenant-active'
  );
}
