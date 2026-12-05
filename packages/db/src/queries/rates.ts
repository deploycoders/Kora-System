import type { Database, SqlExchangeRateCode } from '../types/database';
import type { AppSupabaseClient } from '../client/server';

export type ExchangeRateRow = Database['public']['Tables']['exchange_rates']['Row'];
export type LatestExchangeRateView = Database['public']['Views']['v_latest_exchange_rates']['Row'];
export type OfficialExchangeRateRow = Database['public']['Tables']['official_exchange_rates']['Row'];
export type LatestOfficialExchangeRateView =
  Database['public']['Views']['v_latest_official_exchange_rates']['Row'];
export type OfficialRateSyncStateRow = Omit<
  Database['public']['Tables']['official_rate_sync_state']['Row'],
  'last_error'
>;

export type OfficialRateManualSyncQuota = {
  authorized: true;
  reserved: boolean;
  attempts_used: number;
  attempts_remaining: number;
  available_at: string | null;
};

function parseOfficialRateManualSyncQuota(value: unknown): OfficialRateManualSyncQuota | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const quota = value as Record<string, unknown>;
  if (
    quota.authorized !== true ||
    typeof quota.reserved !== 'boolean' ||
    typeof quota.attempts_used !== 'number' ||
    !Number.isInteger(quota.attempts_used) ||
    typeof quota.attempts_remaining !== 'number' ||
    !Number.isInteger(quota.attempts_remaining) ||
    !(quota.available_at === null || typeof quota.available_at === 'string')
  ) {
    return null;
  }

  return {
    authorized: true,
    reserved: quota.reserved,
    attempts_used: quota.attempts_used,
    attempts_remaining: quota.attempts_remaining,
    available_at: quota.available_at,
  };
}

function isMissingSchemaObjectError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; message?: unknown };
  const code = typeof candidate.code === 'string' ? candidate.code : '';
  const message = typeof candidate.message === 'string' ? candidate.message.toLowerCase() : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42883' ||
    message.includes('does not exist') ||
    message.includes('could not find the table') ||
    message.includes('schema cache')
  );
}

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
 * Obtiene las tasas oficiales globales más recientes (bcv_usd y euro) desde
 * `v_latest_official_exchange_rates` / `official_exchange_rates`.
 * Degrada limpiamente si la migración 00017 aún no está aplicada en el entorno.
 */
export async function getLatestOfficialExchangeRates(
  client: AppSupabaseClient
): Promise<{
  data: OfficialExchangeRateRow[];
  schemaPending: boolean;
  error: unknown;
}> {
  const { data, error } = await client
    .from('v_latest_official_exchange_rates')
    .select('*');

  if (!error && data) {
    const valid = (data as LatestOfficialExchangeRateView[]).filter(
      (row): row is OfficialExchangeRateRow =>
        Boolean(
          row.id &&
            row.currency_code &&
            row.rate_value !== null &&
            row.effective_date &&
            row.provider_id &&
            row.source_label &&
            row.captured_at &&
            row.created_at
        )
    );
    return { data: valid, schemaPending: false, error: null };
  }

  if (isMissingSchemaObjectError(error)) {
    return { data: [], schemaPending: true, error: null };
  }

  return { data: [], schemaPending: false, error };
}

/**
 * Obtiene el estado público de la última sincronización global de tasas oficiales
 * desde `v_official_rate_sync_status` (sin exponer `last_error` a tenants).
 * Degrada limpiamente si la migración 00017 aún no está aplicada.
 */
export async function getOfficialRateSyncState(
  client: AppSupabaseClient,
  providerId?: string
): Promise<{
  data: OfficialRateSyncStateRow | null;
  schemaPending: boolean;
  error: unknown;
}> {
  let query = client
    .from('v_official_rate_sync_status')
    .select(
      'provider_id, source_label, last_attempt_at, last_success_at, last_status, last_effective_date, updated_at'
    )
    .order('updated_at', { ascending: false })
    .limit(1);

  if (providerId) {
    query = query.eq('provider_id', providerId);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingSchemaObjectError(error)) {
      return { data: null, schemaPending: true, error: null };
    }
    return { data: null, schemaPending: false, error };
  }

  const first = Array.isArray(data) && data.length > 0 ? (data[0] as OfficialRateSyncStateRow) : null;
  return { data: first, schemaPending: false, error: null };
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

export type SyncOfficialExchangeRatesRpcInput = {
  providerId: string;
  sourceLabel: string;
  effectiveDate: string;
  capturedAt: string;
  rateBcvUsd: number;
  rateEuro: number;
};

/**
 * Ejecuta el RPC atómico e idempotente `sync_official_exchange_rates` (00017).
 * Solo autorizado para `service_role` o `platform_admin`.
 */
export async function syncOfficialExchangeRatesRpc(
  client: AppSupabaseClient,
  input: SyncOfficialExchangeRatesRpcInput
) {
  return client.rpc('sync_official_exchange_rates', {
    p_provider_id: input.providerId,
    p_source_label: input.sourceLabel,
    p_effective_date: input.effectiveDate,
    p_captured_at: input.capturedAt,
    p_rate_bcv_usd: input.rateBcvUsd,
    p_rate_euro: input.rateEuro,
  });
}

/**
 * Registra el fallo de sincronización en `official_rate_sync_state` sin alterar
 * las últimas tasas válidas persistidas.
 */
export async function recordOfficialRateSyncFailureRpc(
  client: AppSupabaseClient,
  input: {
    providerId: string;
    sourceLabel: string;
    errorMessage: string;
  }
) {
  return client.rpc('record_official_rate_sync_failure', {
    p_provider_id: input.providerId,
    p_source_label: input.sourceLabel,
    p_error_message: input.errorMessage,
  });
}

/** Consulta la cuota (reserve=false) o reserva atomica global (reserve=true). */
export async function reserveOfficialRateSyncAttempt(
  client: AppSupabaseClient,
  reserve: boolean
): Promise<{ data: OfficialRateManualSyncQuota | null; error: unknown }> {
  const { data, error } = await client.rpc('reserve_official_rate_sync_attempt', {
    p_reserve: reserve,
  });
  if (error) return { data: null, error };

  const quota = parseOfficialRateManualSyncQuota(data);
  if (!quota) {
    return {
      data: null,
      error: new Error('Respuesta inválida de la cuota de sincronización oficial.'),
    };
  }
  return { data: quota, error: null };
}
