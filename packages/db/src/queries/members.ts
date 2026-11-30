import type { AppSupabaseClient } from '../client/server';
import type { AppRole, Database } from '../types/database';

export type TenantMember = Database['public']['Functions']['get_tenant_members']['Returns'][number];
export type MemberManagementRole = Extract<AppRole, 'owner' | 'admin'>;
export type TenantMemberRole = AppRole;

export function getTenantMembers(client: AppSupabaseClient, tenantId: string) {
  const args: Database['public']['Functions']['get_tenant_members']['Args'] = {
    p_tenant_id: tenantId,
  };
  return client.rpc('get_tenant_members', args);
}

export function addTenantMember(
  client: AppSupabaseClient,
  tenantId: string,
  userId: string,
  role: TenantMemberRole
) {
  const args: Database['public']['Functions']['add_tenant_member']['Args'] = {
    p_tenant_id: tenantId,
    p_user_id: userId,
    p_role: role,
  };
  return client.rpc('add_tenant_member', args);
}

export function updateTenantMemberRole(
  client: AppSupabaseClient,
  tenantId: string,
  membershipId: string,
  newRole: TenantMemberRole
) {
  const args: Database['public']['Functions']['update_tenant_member_role']['Args'] = {
    p_tenant_id: tenantId,
    p_membership_id: membershipId,
    p_new_role: newRole,
  };
  return client.rpc('update_tenant_member_role', args);
}

export function setTenantMemberActive(
  client: AppSupabaseClient,
  tenantId: string,
  membershipId: string,
  isActive: boolean
) {
  const args: Database['public']['Functions']['set_tenant_member_active']['Args'] = {
    p_tenant_id: tenantId,
    p_membership_id: membershipId,
    p_is_active: isActive,
  };
  return client.rpc('set_tenant_member_active', args);
}

export function transferTenantOwnership(client: AppSupabaseClient, tenantId: string, newOwnerUserId: string) {
  const args: Database['public']['Functions']['transfer_tenant_ownership']['Args'] = {
    p_tenant_id: tenantId,
    p_new_owner_user_id: newOwnerUserId,
  };
  return client.rpc('transfer_tenant_ownership', args);
}
