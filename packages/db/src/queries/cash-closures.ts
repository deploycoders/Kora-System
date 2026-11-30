import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

export async function getCashClosures(client: SupabaseClient<Database>, tenantId: string) {
  return client
    .from('cash_closures')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });
}
