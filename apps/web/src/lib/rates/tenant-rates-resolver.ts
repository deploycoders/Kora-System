import {
  getLatestExchangeRates,
  getLatestOfficialExchangeRates,
  getOfficialRateSyncState,
  type AppSupabaseClient,
  type OfficialExchangeRateRow,
  type OfficialRateSyncStateRow,
} from '@kora/db';
import {
  evaluateOfficialRateFreshness,
  isOfficialExchangeRateCode,
  resolveEffectiveTenantRates,
  type OfficialGlobalRateRecord,
  type OfficialRateFreshness,
  type ResolvedEffectiveRate,
  type TenantManualRateRecord,
} from '@kora/domain';

export type TenantEffectiveRatesBundle = {
  effectiveRates: ResolvedEffectiveRate[];
  officialRates: OfficialExchangeRateRow[];
  syncState: OfficialRateSyncStateRow | null;
  freshness: OfficialRateFreshness;
  officialSchemaPending: boolean;
  bcvUsdRate: ResolvedEffectiveRate | null;
  euroRate: ResolvedEffectiveRate | null;
  usdtRate: ResolvedEffectiveRate | null;
};

/**
 * Resuelve las tasas activas de un negocio combinando las tasas oficiales globales
 * almacenadas en BD (cero llamadas HTTP externas por carga de página) con las tasas
 * manuales aisladas del tenant.
 */
export async function loadTenantEffectiveRates(
  client: AppSupabaseClient,
  tenantId: string,
  now: Date = new Date()
): Promise<TenantEffectiveRatesBundle> {
  const [tenantRatesRes, officialRatesRes, syncStateRes] = await Promise.all([
    getLatestExchangeRates(client, tenantId),
    getLatestOfficialExchangeRates(client),
    getOfficialRateSyncState(client),
  ]);

  const officialRows = officialRatesRes.data ?? [];
  const officialRecords: OfficialGlobalRateRecord[] = [];
  for (const row of officialRows) {
    if (!isOfficialExchangeRateCode(row.currency_code)) continue;
    officialRecords.push({
      id: row.id,
      currency_code: row.currency_code,
      rate_value: row.rate_value,
      effective_date: row.effective_date,
      revision: row.revision,
      is_correction: row.is_correction,
      provider_id: row.provider_id,
      source_label: row.source_label,
      captured_at: row.captured_at,
    });
  }

  const tenantRecords: TenantManualRateRecord[] = [];
  for (const row of tenantRatesRes.data ?? []) {
    if (!row.currency_code || row.rate_value === null || !row.created_at) continue;
    tenantRecords.push({
      id: row.id ?? undefined,
      currency_code: row.currency_code,
      rate_value: row.rate_value,
      source_note: row.source_note ?? null,
      created_at: row.created_at,
    });
  }

  const effectiveRates = resolveEffectiveTenantRates({
    officialRates: officialRecords,
    tenantRates: tenantRecords,
  });

  const latestOfficialEffectiveDate =
    officialRecords
      .map((r) => r.effective_date)
      .sort()
      .at(-1) ?? syncStateRes.data?.last_effective_date ?? null;

  const freshness = evaluateOfficialRateFreshness({
    effectiveDate: latestOfficialEffectiveDate,
    lastSuccessAt: syncStateRes.data?.last_success_at ?? officialRecords[0]?.captured_at ?? null,
    now,
  });

  const bcvUsdRate = effectiveRates.find((r) => r.currency_code === 'bcv_usd') ?? null;
  const euroRate = effectiveRates.find((r) => r.currency_code === 'euro') ?? null;
  const usdtRate = effectiveRates.find((r) => r.currency_code === 'usdt') ?? null;

  return {
    effectiveRates,
    officialRates: officialRows,
    syncState: syncStateRes.data,
    freshness,
    officialSchemaPending: officialRatesRes.schemaPending || syncStateRes.schemaPending,
    bcvUsdRate,
    euroRate,
    usdtRate,
  };
}
