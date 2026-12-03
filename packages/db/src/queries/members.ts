import type { AppSupabaseClient } from '../client/server';
import type { AppRole, Database } from '../types/database';

export type TenantMember = Database['public']['Functions']['get_tenant_members']['Returns'][number];
export type MemberManagementRole = Extract<AppRole, 'owner' | 'admin'>;
export type TenantMemberRole = AppRole;
export type InvitableTenantRole = Exclude<AppRole, 'owner'>;
export type InvitationRole = AppRole;
export type InvitationDeliveryChannel = 'manual_code' | 'local_handoff' | 'email';
export type InvitationActivationMode = 'new_account' | 'existing_account';

export type TenantInvitation = Omit<
  Database['public']['Tables']['tenant_invitations']['Row'],
  'token_hash'
>;

export type CreatedTenantInvitation = {
  invitation_id: string;
  tenant_id: string;
  email: string;
  role: InvitationRole;
  delivery_channel: InvitationDeliveryChannel;
  expires_at: string;
  activation_code: string;
  invite_token: string;
};

export type InspectedTenantInvitationValid = {
  valid: true;
  invitation_id: string;
  tenant_id: string;
  tenant_name: string;
  email: string;
  role: InvitationRole;
  delivery_channel: InvitationDeliveryChannel;
  expires_at: string;
};

export type InspectedTenantInvitationInvalidReason =
  | 'invalid'
  | 'expired'
  | 'revoked'
  | 'consumed'
  | 'rejected'
  | 'tenant_inactive'
  | 'subscription_inactive'
  | 'plan_limit_reached'
  | 'rate_limited';

export type InspectedTenantInvitationInvalid = {
  valid: false;
  reason: InspectedTenantInvitationInvalidReason;
};

export type InspectedTenantInvitation =
  | InspectedTenantInvitationValid
  | InspectedTenantInvitationInvalid;

export type MyInvitationActivationStatus =
  | {
      found: false;
    }
  | {
      found: true;
      invitation_id: string;
      invitation_status: string;
      accepted_by_me: boolean;
      has_membership: boolean;
      tenant_id: string;
      tenant_name: string;
      role: InvitationRole;
    };

const INVITATION_SAFE_COLUMNS =
  'id, tenant_id, email, role, status, delivery_channel, activation_mode, invited_by, accepted_by, expires_at, accepted_at, revoked_at, created_at, updated_at';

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

export async function getTenantInvitations(
  client: AppSupabaseClient,
  tenantId: string
): Promise<{ data: TenantInvitation[] | null; error: unknown }> {
  const { data, error } = await client
    .from('tenant_invitations')
    .select(INVITATION_SAFE_COLUMNS)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  return { data: (data as TenantInvitation[] | null) ?? null, error };
}

export async function getMyPendingInvitations(
  client: AppSupabaseClient
): Promise<{ data: TenantInvitation[] | null; error: unknown }> {
  const { data, error } = await client
    .from('tenant_invitations')
    .select(INVITATION_SAFE_COLUMNS)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  return { data: (data as TenantInvitation[] | null) ?? null, error };
}

export async function createTenantInvitation(
  client: AppSupabaseClient,
  tenantId: string,
  input: {
    email: string;
    role: InvitationRole;
    expiresInDays?: number;
    deliveryChannel?: InvitationDeliveryChannel;
  }
): Promise<{ data: CreatedTenantInvitation | null; error: unknown }> {
  const args: Database['public']['Functions']['create_tenant_invitation']['Args'] = {
    p_tenant_id: tenantId,
    p_email: input.email,
    p_role: input.role,
  };
  if (input.expiresInDays !== undefined) {
    args.p_expires_in_days = input.expiresInDays;
  }
  if (input.deliveryChannel !== undefined) {
    args.p_delivery_channel = input.deliveryChannel;
  }
  const { data, error } = await client.rpc('create_tenant_invitation', args);
  return { data: (data as unknown as CreatedTenantInvitation | null) ?? null, error };
}

export async function inspectTenantInvitation(
  client: AppSupabaseClient,
  code: string,
  tenantId?: string | null,
  clientKey?: string | null
): Promise<{ data: InspectedTenantInvitation | null; error: unknown }> {
  const args: Database['public']['Functions']['inspect_tenant_invitation']['Args'] = {
    p_code: code,
  };
  if (tenantId) {
    args.p_tenant_id = tenantId;
  }
  if (clientKey) {
    args.p_client_key = clientKey;
  }
  const { data, error } = await client.rpc('inspect_tenant_invitation', args);
  return { data: (data as unknown as InspectedTenantInvitation | null) ?? null, error };
}

export async function getMyInvitationActivationStatus(
  client: AppSupabaseClient,
  token: string,
  tenantId?: string | null
): Promise<{ data: MyInvitationActivationStatus | null; error: unknown }> {
  const args: Database['public']['Functions']['get_my_invitation_activation_status']['Args'] = {
    p_token: token,
  };
  if (tenantId) {
    args.p_tenant_id = tenantId;
  }
  const { data, error } = await client.rpc('get_my_invitation_activation_status', args);
  return { data: (data as unknown as MyInvitationActivationStatus | null) ?? null, error };
}

export function revokeTenantInvitation(
  client: AppSupabaseClient,
  tenantId: string,
  invitationId: string
) {
  const args: Database['public']['Functions']['revoke_tenant_invitation']['Args'] = {
    p_tenant_id: tenantId,
    p_invitation_id: invitationId,
  };
  return client.rpc('revoke_tenant_invitation', args);
}

export function acceptTenantInvitation(
  client: AppSupabaseClient,
  token: string,
  options?: {
    tenantId?: string | null;
    activationMode?: InvitationActivationMode;
    fullName?: string | null;
  }
) {
  const args: Database['public']['Functions']['accept_tenant_invitation']['Args'] = {
    p_token: token,
  };
  if (options?.tenantId) {
    args.p_tenant_id = options.tenantId;
  }
  if (options?.activationMode) {
    args.p_activation_mode = options.activationMode;
  }
  if (options?.fullName) {
    args.p_full_name = options.fullName;
  }
  return client.rpc('accept_tenant_invitation', args);
}

export function rejectTenantInvitation(client: AppSupabaseClient, invitationId: string) {
  const args: Database['public']['Functions']['reject_tenant_invitation']['Args'] = {
    p_invitation_id: invitationId,
  };
  return client.rpc('reject_tenant_invitation', args);
}
