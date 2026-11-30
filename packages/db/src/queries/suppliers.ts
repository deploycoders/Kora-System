import type { AppSupabaseClient } from '../client/server';
import type { Database } from '../types/database';

export type SupplierRow = Database['public']['Tables']['suppliers']['Row'];
export type SupplierInput = {
  name: string;
  rifOrId?: string | null;
  phone?: string | null;
  notes?: string | null;
};
export type UpdateSupplierInput = SupplierInput & { supplierId: string };
export type SupplierListOptions = { active?: boolean; search?: string };

function safeSearch(value: string) {
  return value.replace(/[%_,()]/g, ' ').trim();
}

export async function getSuppliers(client: AppSupabaseClient, tenantId: string, options: SupplierListOptions = {}) {
  let query = client.from('suppliers').select('*').eq('tenant_id', tenantId).order('name');
  if (options.active !== undefined) query = query.eq('is_active', options.active);
  const search = options.search ? safeSearch(options.search) : '';
  if (search) query = query.or(`name.ilike.%${search}%,rif_or_id.ilike.%${search}%`);
  return query;
}

export async function getSupplierById(client: AppSupabaseClient, tenantId: string, supplierId: string) {
  return client.from('suppliers').select('*').eq('tenant_id', tenantId).eq('id', supplierId).maybeSingle();
}

export async function createSupplier(client: AppSupabaseClient, tenantId: string, input: SupplierInput) {
  const args: Database['public']['Functions']['create_supplier']['Args'] = {
    p_tenant_id: tenantId,
    p_name: input.name,
    p_rif_or_id: input.rifOrId || undefined,
    p_phone: input.phone || undefined,
    p_notes: input.notes || undefined,
  };
  return client.rpc('create_supplier', args);
}

export async function updateSupplier(client: AppSupabaseClient, tenantId: string, input: UpdateSupplierInput) {
  const args: Database['public']['Functions']['update_supplier']['Args'] = {
    p_tenant_id: tenantId,
    p_supplier_id: input.supplierId,
    p_name: input.name,
    p_rif_or_id: input.rifOrId ?? '',
    p_phone: input.phone ?? '',
    p_notes: input.notes ?? '',
  };
  return client.rpc('update_supplier', args);
}

export async function setSupplierActive(client: AppSupabaseClient, tenantId: string, supplierId: string, isActive: boolean) {
  return client.rpc('set_supplier_active', {
    p_tenant_id: tenantId,
    p_supplier_id: supplierId,
    p_is_active: isActive,
  });
}

export async function getSupplierInventoryHistory(client: AppSupabaseClient, tenantId: string, supplierId: string, limit = 50) {
  return client
    .from('inventory_movements')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('supplier_id', supplierId)
    .order('created_at', { ascending: false })
    .limit(limit);
}
