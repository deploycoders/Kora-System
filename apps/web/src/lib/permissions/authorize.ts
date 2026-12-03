import {
  checkTenantFeature,
  isPlatformAdmin,
  type AppRole,
  type AppSupabaseClient,
} from '@kora/db';
import { requireAuthenticatedUser, type AuthenticatedUser } from '@/lib/auth/session';
import { BackendError, mapSupabaseError } from '@/lib/errors/backend-error';
import {
  resolveTenantContext,
  type TenantContext,
  type TenantContextOptions,
} from '@/lib/tenant/context';

export type RequireTenantRoleOptions = TenantContextOptions & {
  featureKey?: string;
};

export async function requireTenantFeature(
  client: AppSupabaseClient,
  tenantId: string,
  featureKey: string
): Promise<void> {
  const { data, error } = await checkTenantFeature(client, tenantId, featureKey);
  if (error) {
    throw mapSupabaseError(error);
  }
  if (!data) {
    throw new BackendError('FEATURE_NOT_AVAILABLE');
  }
}

export async function requireTenantMember(
  client: AppSupabaseClient,
  tenantId?: string | null,
  options?: TenantContextOptions
): Promise<TenantContext> {
  const user: AuthenticatedUser = await requireAuthenticatedUser(client);
  return resolveTenantContext(client, user, tenantId, options);
}

export async function requireTenantRole(
  client: AppSupabaseClient,
  roles: readonly AppRole[],
  tenantId?: string | null,
  options?: RequireTenantRoleOptions
): Promise<TenantContext> {
  const context = await requireTenantMember(client, tenantId, options);
  if (!roles.includes(context.role)) {
    throw new BackendError('FORBIDDEN');
  }
  if (options?.featureKey && !options.allowInactiveSubscription) {
    await requireTenantFeature(client, context.tenant.id, options.featureKey);
  }
  return context;
}

export async function requirePlatformAdmin(
  client: AppSupabaseClient
): Promise<AuthenticatedUser> {
  const user = await requireAuthenticatedUser(client);
  const { data, error } = await isPlatformAdmin(client);
  if (error) {
    throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });
  }
  if (!data) {
    throw new BackendError('FORBIDDEN');
  }
  return user;
}
