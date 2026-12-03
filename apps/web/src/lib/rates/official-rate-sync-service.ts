import {
  classifyOfficialRateChange,
  evaluateOfficialRateSchedule,
  rateDecimalToNumber,
  type OfficialExchangeRateCode,
  type OfficialRateChangeClassification,
  type OfficialRateScheduleConfig,
  type OfficialRateScheduleDecision,
} from '@kora/domain';
import type {
  OfficialRateProvider,
  OfficialRateSnapshot,
} from './official-rate-provider';

export type StoredOfficialRate = {
  id: string;
  currency_code: OfficialExchangeRateCode;
  rate_value: string;
  effective_date: string;
  revision: number;
  is_correction: boolean;
  supersedes_id: string | null;
  provider_id: string;
  source_label: string;
  captured_at: string;
};

export type OfficialRateSyncPersistResult = {
  status: 'updated' | 'corrected' | 'unchanged';
  bcvUsdClassification: OfficialRateChangeClassification;
  euroClassification: OfficialRateChangeClassification;
  insertedRows: number;
  syncedAt: string;
};

export interface OfficialRateSyncStore {
  persistSnapshot(snapshot: OfficialRateSnapshot): Promise<OfficialRateSyncPersistResult>;
  recordFailure(input: {
    providerId: string;
    sourceLabel: string;
    errorMessage: string;
  }): Promise<void>;
}

export type SyncOfficialRatesResult =
  | {
      ok: true;
      outcome: 'skipped_schedule';
      schedule: OfficialRateScheduleDecision;
      insertedRows: 0;
    }
  | {
      ok: true;
      outcome: 'updated' | 'corrected' | 'unchanged';
      schedule: OfficialRateScheduleDecision;
      snapshot: OfficialRateSnapshot;
      persist: OfficialRateSyncPersistResult;
    }
  | {
      ok: false;
      outcome: 'provider_error' | 'store_error';
      schedule: OfficialRateScheduleDecision;
      error: string;
      preservedLastValidRates: true;
    };

export type SyncOfficialRatesOptions = {
  provider: OfficialRateProvider;
  store: OfficialRateSyncStore;
  now?: Date;
  scheduleConfig?: OfficialRateScheduleConfig;
};

// Protección de concurrencia intra-proceso (single-flight): múltiples llamadas
// simultáneas comparten el mismo resultado sin disparar consultas/escrituras paralelas.
let activeSyncPromise: Promise<SyncOfficialRatesResult> | null = null;

async function executeSyncOfficialRates(
  options: SyncOfficialRatesOptions
): Promise<SyncOfficialRatesResult> {
  const now = options.now ?? new Date();
  const schedule = evaluateOfficialRateSchedule(now, options.scheduleConfig);

  if (!schedule.shouldRun) {
    return {
      ok: true,
      outcome: 'skipped_schedule',
      schedule,
      insertedRows: 0,
    };
  }

  let snapshot: OfficialRateSnapshot;
  try {
    snapshot = await options.provider.fetchLatestRates();
  } catch (error) {
    const safeMessage =
      error instanceof Error && error.message
        ? error.message
        : 'Error al consultar el proveedor externo de tasas BCV.';
    try {
      await options.store.recordFailure({
        providerId: options.provider.providerId,
        sourceLabel: options.provider.sourceLabel,
        errorMessage: safeMessage,
      });
    } catch {
      // No ocultar el error principal del proveedor si el registro de fallo falla
    }
    return {
      ok: false,
      outcome: 'provider_error',
      schedule,
      error: safeMessage,
      preservedLastValidRates: true,
    };
  }

  try {
    const persist = await options.store.persistSnapshot(snapshot);
    return {
      ok: true,
      outcome: persist.status,
      schedule,
      snapshot,
      persist,
    };
  } catch (error) {
    const safeMessage =
      error instanceof Error && error.message
        ? error.message
        : 'No se pudo persistir la tasa oficial sincronizada.';
    return {
      ok: false,
      outcome: 'store_error',
      schedule,
      error: safeMessage,
      preservedLastValidRates: true,
    };
  }
}

/**
 * Servicio centralizado de sincronización global de tasas BCV.
 * - Respeta ventana horaria y días hábiles de Venezuela (salvo `force: true`).
 * - Aplica single-flight para deduplicar llamadas simultáneas.
 * - Ante fallo externo, preserva intactas las últimas tasas válidas.
 */
export async function syncOfficialRatesGlobally(
  options: SyncOfficialRatesOptions & { bypassSingleFlight?: boolean }
): Promise<SyncOfficialRatesResult> {
  if (options.bypassSingleFlight) {
    return executeSyncOfficialRates(options);
  }
  if (activeSyncPromise) {
    return activeSyncPromise;
  }
  const run = executeSyncOfficialRates(options).finally(() => {
    if (activeSyncPromise === run) {
      activeSyncPromise = null;
    }
  });
  activeSyncPromise = run;
  return run;
}

/**
 * Implementación en memoria de `OfficialRateSyncStore` equivalente al RPC SQL
 * `public.sync_official_exchange_rates` (00017) para pruebas deterministas y
 * verificación de política mínima de escrituras, correcciones e idempotencia.
 */
export function createInMemoryOfficialRateSyncStore(
  initialRates: StoredOfficialRate[] = []
): OfficialRateSyncStore & {
  rates: StoredOfficialRate[];
  syncState: {
    provider_id: string;
    source_label: string;
    last_attempt_at: string;
    last_success_at: string | null;
    last_status: 'updated' | 'corrected' | 'unchanged' | 'error';
    last_effective_date: string | null;
    last_error: string | null;
  } | null;
  getLatestByCurrency(code: OfficialExchangeRateCode): StoredOfficialRate | null;
} {
  const rates: StoredOfficialRate[] = [...initialRates];
  let syncState: {
    provider_id: string;
    source_label: string;
    last_attempt_at: string;
    last_success_at: string | null;
    last_status: 'updated' | 'corrected' | 'unchanged' | 'error';
    last_effective_date: string | null;
    last_error: string | null;
  } | null = null;
  let seq = initialRates.length;

  function getLatestByCurrency(code: OfficialExchangeRateCode): StoredOfficialRate | null {
    const matching = rates
      .filter((row) => row.currency_code === code)
      .sort(
        (a, b) =>
          b.effective_date.localeCompare(a.effective_date) || b.revision - a.revision
      );
    return matching[0] ?? null;
  }

  return {
    rates,
    get syncState() {
      return syncState;
    },
    getLatestByCurrency,

    async persistSnapshot(snapshot: OfficialRateSnapshot): Promise<OfficialRateSyncPersistResult> {
      const nowIso = new Date().toISOString();
      const results: Record<OfficialExchangeRateCode, OfficialRateChangeClassification> = {
        bcv_usd: 'unchanged',
        euro: 'unchanged',
      };
      let insertedRows = 0;

      for (const code of ['bcv_usd', 'euro'] as const) {
        const latest = getLatestByCurrency(code);
        const incomingValue = snapshot.rates[code];
        const classification = classifyOfficialRateChange({
          existing: latest
            ? { effectiveDate: latest.effective_date, rateValue: latest.rate_value }
            : null,
          incoming: { effectiveDate: snapshot.effectiveDate, rateValue: incomingValue },
        });
        results[code] = classification;

        if (classification === 'new_date') {
          seq += 1;
          rates.push({
            id: `official-rate-${seq}`,
            currency_code: code,
            rate_value: incomingValue,
            effective_date: snapshot.effectiveDate,
            revision: 1,
            is_correction: false,
            supersedes_id: null,
            provider_id: snapshot.providerId,
            source_label: snapshot.sourceLabel,
            captured_at: snapshot.capturedAt,
          });
          insertedRows += 1;
        } else if (classification === 'same_date_correction' && latest) {
          seq += 1;
          rates.push({
            id: `official-rate-${seq}`,
            currency_code: code,
            rate_value: incomingValue,
            effective_date: snapshot.effectiveDate,
            revision: latest.revision + 1,
            is_correction: true,
            supersedes_id: latest.id,
            provider_id: snapshot.providerId,
            source_label: snapshot.sourceLabel,
            captured_at: snapshot.capturedAt,
          });
          insertedRows += 1;
        }
      }

      const status: 'updated' | 'corrected' | 'unchanged' =
        results.bcv_usd === 'same_date_correction' || results.euro === 'same_date_correction'
          ? 'corrected'
          : results.bcv_usd === 'new_date' || results.euro === 'new_date'
            ? 'updated'
            : 'unchanged';

      const prevDate = syncState?.last_effective_date ?? null;
      const maxEffectiveDate =
        prevDate && prevDate > snapshot.effectiveDate ? prevDate : snapshot.effectiveDate;

      syncState = {
        provider_id: snapshot.providerId,
        source_label: snapshot.sourceLabel,
        last_attempt_at: nowIso,
        last_success_at: nowIso,
        last_status: status,
        last_effective_date: maxEffectiveDate,
        last_error: null,
      };

      return {
        status,
        bcvUsdClassification: results.bcv_usd,
        euroClassification: results.euro,
        insertedRows,
        syncedAt: nowIso,
      };
    },

    async recordFailure(input) {
      const nowIso = new Date().toISOString();
      syncState = {
        provider_id: input.providerId,
        source_label: input.sourceLabel,
        last_attempt_at: nowIso,
        last_success_at: syncState?.last_success_at ?? null,
        last_status: 'error',
        last_effective_date: syncState?.last_effective_date ?? null,
        last_error: input.errorMessage.slice(0, 300),
      };
    },
  };
}

/**
 * Helper que construye el payload numérico validado para el RPC SQL
 * `sync_official_exchange_rates`.
 */
export function buildOfficialRateRpcPayload(snapshot: OfficialRateSnapshot) {
  return {
    providerId: snapshot.providerId,
    sourceLabel: snapshot.sourceLabel,
    effectiveDate: snapshot.effectiveDate,
    capturedAt: snapshot.capturedAt,
    rateBcvUsd: rateDecimalToNumber(snapshot.rates.bcv_usd),
    rateEuro: rateDecimalToNumber(snapshot.rates.euro),
  };
}
