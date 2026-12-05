import type { AppSupabaseClient } from '../client/server';
import type { Database } from '../types/database';

export type CustomerRow = Database['public']['Tables']['customers']['Row'];
export type CustomerPurchaseSummaryRow = Database['public']['Views']['customer_purchase_summary']['Row'];
export type CustomerPurchaseHistoryRow = Database['public']['Views']['customer_purchase_history']['Row'];
export type CustomerProductPurchaseSummaryRow = Database['public']['Views']['customer_product_purchase_summary']['Row'];

export type CustomerListOptions = {
  active?: boolean;
  search?: string;
};

export type CustomerInput = {
  name: string;
  documentId?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
};

export type UpdateCustomerInput = CustomerInput & { customerId: string };

function safeSearch(value: string) {
  return value.replace(/[%_,()]/g, ' ').trim();
}

export async function getCustomers(
  client: AppSupabaseClient,
  tenantId: string,
  options: CustomerListOptions = {}
) {
  let query = client.from('customers').select('*').eq('tenant_id', tenantId).order('name');
  if (options.active !== undefined) query = query.eq('is_active', options.active);
  const search = options.search ? safeSearch(options.search) : '';
  if (search) query = query.or(`name.ilike.%${search}%,document_id.ilike.%${search}%`);
  return query;
}

export async function getCustomerById(client: AppSupabaseClient, tenantId: string, customerId: string) {
  return client.from('customers').select('*').eq('tenant_id', tenantId).eq('id', customerId).maybeSingle();
}

export async function createCustomer(client: AppSupabaseClient, tenantId: string, input: CustomerInput) {
  const args: Database['public']['Functions']['create_customer']['Args'] = {
    p_tenant_id: tenantId,
    p_name: input.name,
    p_document_id: input.documentId || undefined,
    p_phone: input.phone || undefined,
    p_email: input.email || undefined,
    p_address: input.address || undefined,
    p_notes: input.notes || undefined,
  };
  return client.rpc('create_customer', args);
}

export async function updateCustomer(client: AppSupabaseClient, tenantId: string, input: UpdateCustomerInput) {
  const args: Database['public']['Functions']['update_customer']['Args'] = {
    p_tenant_id: tenantId,
    p_customer_id: input.customerId,
    p_name: input.name,
    p_document_id: input.documentId ?? '',
    p_phone: input.phone ?? '',
    p_email: input.email ?? '',
    p_address: input.address ?? '',
    p_notes: input.notes ?? '',
  };
  return client.rpc('update_customer', args);
}

export async function setCustomerActive(client: AppSupabaseClient, tenantId: string, customerId: string, isActive: boolean) {
  return client.rpc('set_customer_active', {
    p_tenant_id: tenantId,
    p_customer_id: customerId,
    p_is_active: isActive,
  });
}

export const getTenantCustomerPurchaseSummaries = (
  client: AppSupabaseClient,
  tenantId: string
) =>
  client
    .from('customer_purchase_summary')
    .select('*')
    .eq('tenant_id', tenantId);

export const getCustomerPurchaseSummary = (client: AppSupabaseClient, tenantId: string, customerId: string) =>
  client.from('customer_purchase_summary').select('*').eq('tenant_id', tenantId).eq('customer_id', customerId);

export const getCustomerPurchaseHistory = (client: AppSupabaseClient, tenantId: string, customerId: string) =>
  client.from('customer_purchase_history').select('*').eq('tenant_id', tenantId).eq('customer_id', customerId).order('created_at', { ascending: false });

export const getCustomerProductPurchaseSummary = (client: AppSupabaseClient, tenantId: string, customerId: string) =>
  client.from('customer_product_purchase_summary').select('*').eq('tenant_id', tenantId).eq('customer_id', customerId);
