import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

export async function getAuditLogs(client: SupabaseClient<Database>, tenantId: string) {
  return client
    .from('audit_logs')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });
}
