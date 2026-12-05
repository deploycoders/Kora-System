import type { AppSupabaseClient } from '../client/server';
import type { Database, Json } from '../types/database';

export type PlanRow = Database['public']['Tables']['plans']['Row'];
export type PlanBillingOptionRow = Database['public']['Tables']['plan_billing_options']['Row'];
export type PlatformTenantRow = Database['public']['Tables']['tenants']['Row'];
export type PlatformTenantSubscriptionRow = Database['public']['Tables']['tenant_subscriptions']['Row'];
export type PlatformAuditLogRow = Database['public']['Tables']['platform_audit_logs']['Row'];

export type PlatformListOptions = {
  activeOnly?: boolean;
};

export type CreatePlatformPlanInput = {
  code: string;
  name: string;
  description: string;
  maxUsers: number;
  features?: Json;
};

export type UpdatePlatformPlanInput = {
  planId: string;
  name: string;
  description: string;
  maxUsers: number;
  features: Json;
};

export type CreateBillingOptionInput = {
  planId: string;
  billingPeriod: string;
  currencyCode: string;
  priceAmount: number;
};

export type UpdateBillingOptionInput = {
  optionId: string;
  currencyCode: string;
  priceAmount: number;
};

export type PlatformTenantListOptions = {
  activeOnly?: boolean;
  search?: string;
};

export type CreatePlatformTenantInput = {
  name: string;
  ownerEmail: string;
  billingOptionId: string;
  rif?: string | null;
  defaultIva?: number;
  startsAt?: string | null;
  notes?: string | null;
  idempotencyKey?: string | null;
};

export type AssignSubscriptionInput = {
  tenantId: string;
  billingOptionId: string;
  startsAt?: string | null;
  notes?: string | null;
};

export type SubscriptionReplacementMode = 'scheduled' | 'immediate';

export type ReplaceSubscriptionInput = {
  tenantId: string;
  billingOptionId: string;
  notes?: string | null;
  mode?: SubscriptionReplacementMode;
};

export type SetSubscriptionStatusInput = {
  tenantId: string;
  newStatus: string;
  reason?: string | null;
};

export type PlatformAuditLogListOptions = {
  tenantId?: string;
  entityType?: string;
  action?: string;
  limit?: number;
};

function sanitizeSearchTerm(value: string) {
  return value.replace(/[%_,()]/g, ' ').trim();
}

/* -------------------------------------------------------------------------- */
/* Planes                                                                     */
/* -------------------------------------------------------------------------- */

export async function getPlatformPlans(
  client: AppSupabaseClient,
  options: PlatformListOptions = {}
) {
  let query = client
    .from('plans')
    .select('*')
    .order('created_at', { ascending: true });

  if (options.activeOnly) {
    query = query.eq('is_active', true);
  }

  return query;
}

export async function getPlatformPlanById(
  client: AppSupabaseClient,
  planId: string
) {
  return client
    .from('plans')
    .select('*')
    .eq('id', planId)
    .maybeSingle();
}

export function createPlatformPlan(
  client: AppSupabaseClient,
  input: CreatePlatformPlanInput
) {
  const args: Database['public']['Functions']['platform_create_plan']['Args'] = {
    p_code: input.code,
    p_name: input.name,
    p_description: input.description,
    p_max_users: input.maxUsers,
  };

  if (input.features !== undefined) {
    args.p_features = input.features;
  }

  return client.rpc('platform_create_plan', args);
}

export function updatePlatformPlan(
  client: AppSupabaseClient,
  input: UpdatePlatformPlanInput
) {
  const args: Database['public']['Functions']['platform_update_plan']['Args'] = {
    p_plan_id: input.planId,
    p_name: input.name,
    p_description: input.description,
    p_max_users: input.maxUsers,
    p_features: input.features,
  };

  return client.rpc('platform_update_plan', args);
}

export function setPlatformPlanActive(
  client: AppSupabaseClient,
  planId: string,
  isActive: boolean
) {
  const args: Database['public']['Functions']['platform_set_plan_active']['Args'] = {
    p_plan_id: planId,
    p_is_active: isActive,
  };

  return client.rpc('platform_set_plan_active', args);
}

/* -------------------------------------------------------------------------- */
/* Opciones de facturación                                                    */
/* -------------------------------------------------------------------------- */

export async function getPlatformBillingOptions(
  client: AppSupabaseClient,
  planId?: string,
  options: PlatformListOptions = {}
) {
  let query = client
    .from('plan_billing_options')
    .select('*')
    .order('duration_months', { ascending: true });

  if (planId) {
    query = query.eq('plan_id', planId);
  }

  if (options.activeOnly) {
    query = query.eq('is_active', true);
  }

  return query;
}

export async function getPlatformBillingOptionById(
  client: AppSupabaseClient,
  optionId: string
) {
  return client
    .from('plan_billing_options')
    .select('*')
    .eq('id', optionId)
    .maybeSingle();
}

export function createPlatformBillingOption(
  client: AppSupabaseClient,
  input: CreateBillingOptionInput
) {
  const args: Database['public']['Functions']['platform_create_billing_option']['Args'] = {
    p_plan_id: input.planId,
    p_billing_period: input.billingPeriod,
    p_currency_code: input.currencyCode,
    p_price_amount: input.priceAmount,
  };

  return client.rpc('platform_create_billing_option', args);
}

export function updatePlatformBillingOption(
  client: AppSupabaseClient,
  input: UpdateBillingOptionInput
) {
  const args: Database['public']['Functions']['platform_update_billing_option']['Args'] = {
    p_option_id: input.optionId,
    p_currency_code: input.currencyCode,
    p_price_amount: input.priceAmount,
  };

  return client.rpc('platform_update_billing_option', args);
}

export function setPlatformBillingOptionActive(
  client: AppSupabaseClient,
  optionId: string,
  isActive: boolean
) {
  const args: Database['public']['Functions']['platform_set_billing_option_active']['Args'] = {
    p_option_id: optionId,
    p_is_active: isActive,
  };

  return client.rpc('platform_set_billing_option_active', args);
}

/* -------------------------------------------------------------------------- */
/* Negocios (Tenants) y Suscripciones                                         */
/* -------------------------------------------------------------------------- */

export async function getPlatformTenants(
  client: AppSupabaseClient,
  options: PlatformTenantListOptions = {}
) {
  let query = client
    .from('tenants')
    .select(
      `
      *,
      tenant_subscriptions!tenant_subscriptions_tenant_id_fkey (*)
    `
    )
    .order('created_at', { ascending: false });

  if (options.activeOnly) {
    query = query.eq('is_active', true);
  }

  if (options.search) {
    const term = sanitizeSearchTerm(options.search);
    if (term) {
      query = query.or(`name.ilike.%${term}%,rif.ilike.%${term}%`);
    }
  }

  return query;
}

export async function getPlatformTenantById(
  client: AppSupabaseClient,
  tenantId: string
) {
  return client
    .from('tenants')
    .select('id, name, rif, is_active, created_at, provisioning_idempotency_key')
    .eq('id', tenantId)
    .maybeSingle();
}

export async function getPlatformTenantByProvisioningKey(
  client: AppSupabaseClient,
  provisioningKey: string
) {
  return client
    .from('tenants')
    .select('id, name, rif, is_active, created_at, provisioning_idempotency_key')
    .eq('provisioning_idempotency_key', provisioningKey)
    .maybeSingle();
}

export async function getPlatformUserMemberships(
  client: AppSupabaseClient,
  userId: string
) {
  return client
    .from('tenant_memberships')
    .select('id, tenant_id, user_id, role, is_active')
    .eq('user_id', userId);
}

export async function getPlatformTenantSubscriptions(
  client: AppSupabaseClient,
  tenantId: string
) {
  return client
    .from('tenant_subscriptions')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });
}

export function createPlatformTenant(
  client: AppSupabaseClient,
  input: CreatePlatformTenantInput
) {
  const args: Database['public']['Functions']['platform_create_tenant']['Args'] = {
    p_name: input.name,
    p_owner_email: input.ownerEmail,
    p_billing_option_id: input.billingOptionId,
  };

  if (input.rif) args.p_rif = input.rif;
  if (input.defaultIva !== undefined) args.p_default_iva = input.defaultIva;
  if (input.startsAt) args.p_starts_at = input.startsAt;
  if (input.notes) args.p_notes = input.notes;
  if (input.idempotencyKey) args.p_idempotency_key = input.idempotencyKey;

  return client.rpc('platform_create_tenant', args);
}

export function setPlatformTenantActive(
  client: AppSupabaseClient,
  tenantId: string,
  isActive: boolean,
  reason?: string | null
) {
  const args: Database['public']['Functions']['platform_set_tenant_active']['Args'] = {
    p_tenant_id: tenantId,
    p_is_active: isActive,
  };
  if (reason) args.p_reason = reason;
  return client.rpc('platform_set_tenant_active', args);
}

export function assignPlatformSubscription(
  client: AppSupabaseClient,
  input: AssignSubscriptionInput
) {
  const args: Database['public']['Functions']['platform_assign_subscription']['Args'] = {
    p_tenant_id: input.tenantId,
    p_billing_option_id: input.billingOptionId,
  };

  if (input.startsAt) args.p_starts_at = input.startsAt;
  if (input.notes) args.p_notes = input.notes;

  return client.rpc('platform_assign_subscription', args);
}

export function replacePlatformSubscription(
  client: AppSupabaseClient,
  input: ReplaceSubscriptionInput
) {
  const mode = input.mode ?? 'scheduled';
  if (mode !== 'scheduled' && mode !== 'immediate') {
    throw new Error('Modalidad de cambio de suscripción inválida');
  }

  const args: Database['public']['Functions']['platform_replace_subscription']['Args'] = {
    p_tenant_id: input.tenantId,
    p_billing_option_id: input.billingOptionId,
    p_notes: input.notes ?? null,
    p_mode: mode,
  };

  return client.rpc('platform_replace_subscription', args);
}

export function setPlatformSubscriptionStatus(
  client: AppSupabaseClient,
  input: SetSubscriptionStatusInput
) {
  const args: Database['public']['Functions']['platform_set_subscription_status']['Args'] = {
    p_tenant_id: input.tenantId,
    p_new_status: input.newStatus,
  };

  if (input.reason) args.p_reason = input.reason;

  return client.rpc('platform_set_subscription_status', args);
}

/* -------------------------------------------------------------------------- */
/* Auditoría global                                                           */
/* -------------------------------------------------------------------------- */

const SAFE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getPlatformAuditLogs(
  client: AppSupabaseClient,
  options: PlatformAuditLogListOptions = {}
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);

  let query = client
    .from('platform_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (options.tenantId) {
    const trimmedTenantId = options.tenantId.trim();
    if (SAFE_UUID_RE.test(trimmedTenantId)) {
      // Incluye eventos con tenant_id = X (tenant.created, subscription.*) y eventos
      // de entidad tenant cuyo tenant_id sea NULL (tenant.activated/deactivated de 00013),
      // manteniendo excluidos los eventos globales (plan.*, billing_option.*, platform_admin.*).
      query = query.or(
        `tenant_id.eq.${trimmedTenantId},and(entity_type.eq.tenant,entity_id.eq.${trimmedTenantId})`
      );
    } else {
      query = query.eq('tenant_id', trimmedTenantId);
    }
  }

  if (options.entityType) {
    query = query.eq('entity_type', options.entityType);
  }

  if (options.action) {
    query = query.eq('action', options.action);
  }

  return query;
}
