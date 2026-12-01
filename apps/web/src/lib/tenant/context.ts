import {
  getTenantCurrentSubscription,
  getUserActiveTenants,
  getUserMembershipInTenant,
  type AppRole,
  type AppSupabaseClient,
  type Tenant,
  type TenantMembershipWithTenant,
  type TenantSubscription,
} from '@kora/db';
import type { AuthenticatedUser } from '@/lib/auth/session';
import { BackendError } from '@/lib/errors/backend-error';

export type TenantContext = {
  tenant: Tenant;
  membership: TenantMembershipWithTenant;
  subscription: TenantSubscription | null;
  user: AuthenticatedUser;
  role: AppRole;
};

const INACTIVE_SUBSCRIPTION_STATUSES = new Set([
  'suspended',
  'cancelled',
  'canceled',
  'expired',
  'past_due',
]);

function isSubscriptionBlocked(subscription: TenantSubscription | null): boolean {
  if (!subscription) return false;
  if (INACTIVE_SUBSCRIPTION_STATUSES.has(subscription.status.toLowerCase())) {
    return true;
  }
  if (subscription.expires_at && Date.parse(subscription.expires_at) <= Date.now()) {
    return true;
  }
  return false;
}

export async function getAvailableTenants(
  client: AppSupabaseClient,
  user: AuthenticatedUser
): Promise<TenantMembershipWithTenant[]> {
  const { data, error } = await getUserActiveTenants(client, user.id);
  if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });
  return (data ?? []).filter((membership) => membership.tenants?.is_active === true);
}

export type TenantContextOptions = {
  /**
   * Permite resolver el contexto aunque la suscripción esté vencida o suspendida.
   * Reservado exclusivamente para operaciones correctivas y cierre de caja
   * (close_cash_register, void_delivery_note, register_delivery_note_refund),
   * manteniendo siempre la exigencia de membresía activa y tenants.is_active = true.
   */
  allowInactiveSubscription?: boolean;
};

export async function resolveTenantContext(
  client: AppSupabaseClient,
  user: AuthenticatedUser,
  requestedTenantId?: string | null,
  options: TenantContextOptions = {}
): Promise<TenantContext> {
  let tenantId = requestedTenantId?.trim();

  if (!tenantId) {
    const available = await getAvailableTenants(client, user);
    if (available.length === 0) throw new BackendError('FORBIDDEN');
    if (available.length > 1) throw new BackendError('TENANT_CONTEXT_REQUIRED');
    tenantId = available[0]!.tenant_id;
  }

  const [{ data: membership, error }, { data: subscription, error: subError }] = await Promise.all([
    getUserMembershipInTenant(client, user.id, tenantId),
    getTenantCurrentSubscription(client, tenantId),
  ]);

  if (error && error.code !== 'PGRST116') {
    throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });
  }
  if (subError && subError.code !== 'PGRST116') {
    throw new BackendError('SUPABASE_ERROR', undefined, { cause: subError });
  }
  if (!membership) throw new BackendError('FORBIDDEN');
  if (!membership.is_active) throw new BackendError('MEMBERSHIP_INACTIVE');
  if (!membership.tenants) throw new BackendError('TENANT_NOT_FOUND');
  if (!membership.tenants.is_active) throw new BackendError('TENANT_INACTIVE');
  if (!options.allowInactiveSubscription && isSubscriptionBlocked(subscription)) {
    throw new BackendError('SUBSCRIPTION_INACTIVE');
  }

  return {
    tenant: membership.tenants,
    membership,
    subscription: subscription ?? null,
    user,
    role: membership.role,
  };
}
