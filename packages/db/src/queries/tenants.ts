import type { AppRole, Database } from '../types/database';
import type { AppSupabaseClient } from '../client/server';

export type Tenant = Database['public']['Tables']['tenants']['Row'];
export type TenantMembership = Database['public']['Tables']['tenant_memberships']['Row'];
export type TenantSubscription = Database['public']['Tables']['tenant_subscriptions']['Row'];

export type TenantMembershipWithTenant = {
  id: string;
  tenant_id: string;
  user_id: string;
  role: AppRole;
  is_active: boolean;
  created_at: string;
  tenants: {
    id: string;
    name: string;
    rif: string | null;
    default_iva: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  } | null;
};

/**
 * Obtiene el perfil del usuario autenticado
 */
export async function getCurrentProfile(client: AppSupabaseClient, userId: string) {
  return client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
}

/**
 * Actualiza el nombre completo del usuario autenticado vía RPC SECURITY DEFINER.
 */
export async function updateMyProfile(client: AppSupabaseClient, fullName: string) {
  const args: Database['public']['Functions']['update_my_profile']['Args'] = {
    p_full_name: fullName,
  };
  return client.rpc('update_my_profile', args);
}

/**
 * Obtiene las membresías activas del usuario junto a la información del tenant
 */
export async function getUserActiveTenants(
  client: AppSupabaseClient,
  userId: string
) {
  const result = await client
    .from('tenant_memberships')
    .select(`
      id,
      tenant_id,
      user_id,
      role,
      is_active,
      created_at,
      tenants (
        id,
        name,
        rif,
        default_iva,
        is_active,
        created_at,
        updated_at
      )
    `)
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  return result as unknown as {
    data: TenantMembershipWithTenant[] | null;
    error: typeof result.error;
  };
}

/**
 * Obtiene una membresía específica de un usuario en un tenant
 */
export async function getUserMembershipInTenant(
  client: AppSupabaseClient,
  userId: string,
  tenantId: string
) {
  const result = await client
    .from('tenant_memberships')
    .select(`
      id,
      tenant_id,
      user_id,
      role,
      is_active,
      created_at,
      tenants (
        id,
        name,
        rif,
        default_iva,
        is_active,
        created_at,
        updated_at
      )
    `)
    .eq('user_id', userId)
    .eq('tenant_id', tenantId)
    .single();

  return result as unknown as {
    data: TenantMembershipWithTenant | null;
    error: typeof result.error;
  };
}

/**
 * Consulta un tenant por su ID
 */
export async function getTenantById(client: AppSupabaseClient, tenantId: string) {
  return client
    .from('tenants')
    .select('*')
    .eq('id', tenantId)
    .single();
}

export type UpdateTenantSettingsInput = {
  name: string;
  rif?: string | null;
  defaultIva: number;
};

/**
 * Actualiza la configuración editable del negocio (nombre, RIF, IVA por defecto) vía RPC.
 */
export async function updateTenantSettings(
  client: AppSupabaseClient,
  tenantId: string,
  input: UpdateTenantSettingsInput
) {
  const args: Database['public']['Functions']['update_tenant_settings']['Args'] = {
    p_tenant_id: tenantId,
    p_name: input.name,
    p_rif: input.rif ?? '',
    p_default_iva: input.defaultIva,
  };
  return client.rpc('update_tenant_settings', args);
}

/**
 * Verifica si el usuario autenticado es administrador global de la plataforma
 */
export async function isPlatformAdmin(client: AppSupabaseClient) {
  return client.rpc('is_platform_admin');
}

/**
 * Obtiene la suscripción vigente (`is_current = true`) de un tenant
 */
export async function getTenantCurrentSubscription(
  client: AppSupabaseClient,
  tenantId: string
) {
  return client
    .from('tenant_subscriptions')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('is_current', true)
    .maybeSingle();
}

/**
 * Verifica si el tenant tiene habilitada una funcionalidad según su suscripción vigente
 */
export async function checkTenantFeature(
  client: AppSupabaseClient,
  tenantId: string,
  featureKey: string
) {
  return client.rpc('tenant_has_feature', {
    p_tenant_id: tenantId,
    p_feature_key: featureKey,
  });
}
