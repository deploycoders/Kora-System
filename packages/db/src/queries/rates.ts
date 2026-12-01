import type { Database, SqlExchangeRateCode } from '../types/database';
import type { AppSupabaseClient } from '../client/server';

export type ExchangeRateRow = Database['public']['Tables']['exchange_rates']['Row'];
export type LatestExchangeRateView = Database['public']['Views']['v_latest_exchange_rates']['Row'];

/**
 * Obtiene las tasas de cambio más recientes para un tenant.
 * Consulta la vista `v_latest_exchange_rates` si está disponible, o el historial reciente de `exchange_rates`.
 */
export async function getLatestExchangeRates(
  client: AppSupabaseClient,
  tenantId: string
): Promise<{ data: LatestExchangeRateView[] | ExchangeRateRow[] | null; error: any }> {
  // Intentar primero desde la vista v_latest_exchange_rates
  const { data, error } = await client
    .from('v_latest_exchange_rates')
    .select('*')
    .eq('tenant_id', tenantId);

  if (!error && data && data.length > 0) {
    return { data: data as LatestExchangeRateView[], error: null };
  }

  // Fallback a consultar directo exchange_rates agrupando o trayendo los más recientes
  const fallback = await client
    .from('exchange_rates')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  return { data: fallback.data as ExchangeRateRow[] | null, error: fallback.error };
}

/**
 * Obtiene el historial completo o paginado de tasas de cambio para un tenant
 */
export async function getExchangeRatesHistory(
  client: AppSupabaseClient,
  tenantId: string,
  limit: number = 30
): Promise<{ data: ExchangeRateRow[] | null; error: any }> {
  const result = await client
    .from('exchange_rates')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(limit);

  return { data: result.data as ExchangeRateRow[] | null, error: result.error };
}

/**
 * Registra una nueva tasa respetando la RPC, RLS y auditoría definidas en PostgreSQL.
 */
export async function registerExchangeRate(
  client: AppSupabaseClient,
  tenantId: string,
  currencyCode: SqlExchangeRateCode,
  rateValue: number,
  sourceNote?: string
) {
  return client.rpc('register_exchange_rate', {
    p_tenant_id: tenantId,
    p_currency_code: currencyCode,
    p_rate_value: rateValue,
    p_source_note: sourceNote,
  });
}
