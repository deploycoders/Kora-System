import {
  getTenantCurrentSubscription,
  getUserActiveTenants,
  getUserMembershipInTenant,
  type AppRole,
  type AppSupabaseClient,
  type TenantMembershipWithTenant,
  type TenantSubscription,
} from '@kora/db';
import type { AuthenticatedUser } from '@/lib/auth/session';
import { BackendError } from '@/lib/errors/backend-error';

export type TenantContext = {
  tenant: NonNullable<TenantMembershipWithTenant['tenants']>;
  membership: TenantMembershipWithTenant;
  subscription: TenantSubscription | null;
  /**
   * false cuando la suscripción está suspendida, cancelada, vencida o en mora.
   * Solo es informativo para la interfaz: las restricciones reales se aplican en
   * Server Actions (requireTenantRole) y en los RPC (assert_tenant_feature_access).
   */
  subscriptionActive: boolean;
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

export function isSubscriptionBlocked(subscription: TenantSubscription | null): boolean {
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
  const subscriptionBlocked = isSubscriptionBlocked(subscription ?? null);
  if (!options.allowInactiveSubscription && subscriptionBlocked) {
    throw new BackendError('SUBSCRIPTION_INACTIVE');
  }

  return {
    tenant: membership.tenants,
    membership,
    subscription: subscription ?? null,
    subscriptionActive: !subscriptionBlocked,
    user,
    role: membership.role,
  };
}

/**
 * Resuelve el contexto del tenant para navegación y selección de negocio
 * (layout del dashboard, /api/select-tenant, selectTenantAction, /api/tenant-context).
 *
 * Una suscripción inactiva NO impide resolver ni seleccionar el negocio, para evitar
 * bucles de redirección y permitir las operaciones correctivas autorizadas (cierre de
 * caja, anulaciones y devoluciones). Se siguen exigiendo autenticación, membresía
 * activa y tenants.is_active = true.
 *
 * Este contexto NO concede acceso comercial: las operaciones restringidas siguen
 * usando requireTenantRole sin allowInactiveSubscription y los RPC validan la
 * suscripción con assert_tenant_feature_access.
 */
export function resolveTenantNavigationContext(
  client: AppSupabaseClient,
  user: AuthenticatedUser,
  requestedTenantId?: string | null
): Promise<TenantContext> {
  return resolveTenantContext(client, user, requestedTenantId, {
    allowInactiveSubscription: true,
  });
}
