import {
  getCaracasDateTimeParts,
  isValidCalendarDateYmd,
  parsePositiveRateDecimal,
  rateDecimalToNumber,
} from '@kora/domain';

export type OfficialRateSnapshot = {
  providerId: string;
  sourceLabel: string;
  /**
   * Transparencia de fuente: bcv.today es un espejo externo no oficial que refleja
   * las tasas oficiales publicadas por el Banco Central de Venezuela (BCV).
   */
  isOfficialGovernmentApi: false;
  effectiveDate: string; // YYYY-MM-DD (Fecha Valor BCV)
  capturedAt: string; // ISO-8601 UTC
  rates: {
    bcv_usd: string; // Decimal normalizado (6 decimales exactos, p.ej. "52.458100")
    euro: string; // Decimal normalizado (6 decimales exactos)
  };
};

export interface OfficialRateProvider {
  readonly providerId: string;
  readonly sourceLabel: string;
  fetchLatestRates(options?: { signal?: AbortSignal }): Promise<OfficialRateSnapshot>;
}

export const BCV_TODAY_DEFAULT_URL = 'https://bcv.today/api/v1/rate.json';
export const BCV_TODAY_PROVIDER_ID = 'bcv_today_v1';
export const BCV_TODAY_SOURCE_LABEL = 'bcv.today (espejo externo no oficial del BCV)';

export class OfficialRateProviderError extends Error {
  constructor(
    readonly code: 'TIMEOUT' | 'NETWORK' | 'HTTP_ERROR' | 'INVALID_PAYLOAD' | 'INVALID_RATE' | 'INVALID_DATE',
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = 'OfficialRateProviderError';
  }
}

export type BcvTodayProviderOptions = {
  endpointUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => Date;
};

/**
 * Parsea y valida de forma estricta la respuesta JSON de `https://bcv.today/api/v1/rate.json`.
 * Solo extrae USD (`bcv_usd`) y EUR (`euro`); ignora monedas fuera de alcance y
 * jamás consume ni infiere tasas paralelas o USDT.
 */
export function parseBcvTodayPayload(
  payload: unknown,
  fallbackNow: Date = new Date()
): OfficialRateSnapshot {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new OfficialRateProviderError(
      'INVALID_PAYLOAD',
      'La respuesta del proveedor de tasas BCV no es un objeto JSON válido.'
    );
  }

  const record = payload as Record<string, unknown>;
  const rawUsd = record.USD;
  const rawEur = record.EUR;

  const usdDecimal = parsePositiveRateDecimal(rawUsd, 6);
  if (!usdDecimal || rateDecimalToNumber(usdDecimal) >= 10_000_000) {
    throw new OfficialRateProviderError(
      'INVALID_RATE',
      'La tasa USD recibida del proveedor BCV es inválida o está fuera de rango.'
    );
  }

  const eurDecimal = parsePositiveRateDecimal(rawEur, 6);
  if (!eurDecimal || rateDecimalToNumber(eurDecimal) >= 10_000_000) {
    throw new OfficialRateProviderError(
      'INVALID_RATE',
      'La tasa EUR recibida del proveedor BCV es inválida o está fuera de rango.'
    );
  }

  const ratio = rateDecimalToNumber(eurDecimal) / rateDecimalToNumber(usdDecimal);
  if (!Number.isFinite(ratio) || ratio < 0.5 || ratio > 2.5) {
    throw new OfficialRateProviderError(
      'INVALID_RATE',
      'La relación EUR/USD recibida del proveedor BCV es anómala y fue rechazada por seguridad.'
    );
  }

  const rawEffectiveDate = record.effective_date ?? record.date;
  if (!isValidCalendarDateYmd(rawEffectiveDate)) {
    throw new OfficialRateProviderError(
      'INVALID_DATE',
      'La fecha de vigencia (effective_date) recibida del proveedor BCV es inválida.'
    );
  }

  const effectiveDate = rawEffectiveDate.trim();
  const todayCaracas = getCaracasDateTimeParts(fallbackNow).dateStr;
  const effMs = Date.parse(`${effectiveDate}T00:00:00.000Z`);
  const todayMs = Date.parse(`${todayCaracas}T00:00:00.000Z`);
  const dayDiff = Math.round((effMs - todayMs) / (24 * 60 * 60 * 1000));
  if (dayDiff < -14 || dayDiff > 7) {
    throw new OfficialRateProviderError(
      'INVALID_DATE',
      'La fecha de vigencia recibida está fuera de la ventana operativa permitida respecto a Caracas.'
    );
  }

  let capturedAt = fallbackNow.toISOString();
  if (typeof record.updated_at === 'string' && record.updated_at.trim() !== '') {
    const parsedTs = Date.parse(record.updated_at);
    if (!Number.isFinite(parsedTs)) {
      throw new OfficialRateProviderError(
        'INVALID_DATE',
        'El timestamp updated_at recibido del proveedor BCV es inválido.'
      );
    }
    capturedAt = new Date(parsedTs).toISOString();
  }

  return {
    providerId: BCV_TODAY_PROVIDER_ID,
    sourceLabel: BCV_TODAY_SOURCE_LABEL,
    isOfficialGovernmentApi: false,
    effectiveDate: rawEffectiveDate.trim(),
    capturedAt,
    rates: {
      bcv_usd: usdDecimal,
      euro: eurDecimal,
    },
  };
}

/**
 * Proveedor desacoplado para consultar el espejo externo no oficial `bcv.today`.
 * Puede reemplazarse por cualquier otra implementación de `OfficialRateProvider`
 * sin modificar el servicio de sincronización ni las vistas de la aplicación.
 */
export class BcvTodayRateProvider implements OfficialRateProvider {
  readonly providerId = BCV_TODAY_PROVIDER_ID;
  readonly sourceLabel = BCV_TODAY_SOURCE_LABEL;

  private readonly endpointUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  constructor(options: BcvTodayProviderOptions = {}) {
    this.endpointUrl = options.endpointUrl ?? BCV_TODAY_DEFAULT_URL;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  async fetchLatestRates(options?: { signal?: AbortSignal }): Promise<OfficialRateSnapshot> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(new Error('timeout')), this.timeoutMs);

    const onExternalAbort = () => controller.abort(options?.signal?.reason);
    options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await this.fetchImpl(this.endpointUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new OfficialRateProviderError(
          'HTTP_ERROR',
          `El proveedor externo BCV respondió con estado HTTP ${response.status}.`
        );
      }

      let rawBody: unknown;
      try {
        rawBody = await response.json();
      } catch (parseError) {
        throw new OfficialRateProviderError(
          'INVALID_PAYLOAD',
          'La respuesta del proveedor externo BCV no contiene JSON válido.',
          { cause: parseError }
        );
      }

      return parseBcvTodayPayload(rawBody, this.now());
    } catch (error) {
      if (error instanceof OfficialRateProviderError) {
        throw error;
      }
      if (controller.signal.aborted) {
        throw new OfficialRateProviderError(
          'TIMEOUT',
          `Tiempo de espera agotado (${this.timeoutMs} ms) al consultar el proveedor externo BCV.`,
          { cause: error }
        );
      }
      throw new OfficialRateProviderError(
        'NETWORK',
        'No se pudo conectar con el proveedor externo de tasas BCV.',
        { cause: error }
      );
    } finally {
      clearTimeout(timeoutId);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
