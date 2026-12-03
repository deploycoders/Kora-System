export const CANONICAL_EXCHANGE_RATE_CODES = ['bcv_usd', 'euro', 'usdt'] as const;
export type CanonicalExchangeRateCode = (typeof CANONICAL_EXCHANGE_RATE_CODES)[number];

export const OFFICIAL_EXCHANGE_RATE_CODES = ['bcv_usd', 'euro'] as const;
export type OfficialExchangeRateCode = (typeof OFFICIAL_EXCHANGE_RATE_CODES)[number];

export const CARACAS_TIMEZONE = 'America/Caracas';
export const DEFAULT_BCV_SYNC_WINDOW_START_HOUR = 16;
export const DEFAULT_BCV_SYNC_WINDOW_END_HOUR = 19;

export type ExchangeRatePreset = {
  code: CanonicalExchangeRateCode;
  label: string;
  shortLabel: string;
  currencyUnit: 'USD' | 'EUR' | 'USDT';
  supportsOfficialSync: boolean;
  defaultNote: string;
  description: string;
};

export const EXCHANGE_RATE_PRESETS: readonly ExchangeRatePreset[] = [
  {
    code: 'bcv_usd',
    label: 'BCV Dólar (USD)',
    shortLabel: 'BCV USD',
    currencyUnit: 'USD',
    supportsOfficialSync: true,
    defaultNote: 'Ajuste manual excepcional sobre referencia BCV USD',
    description: 'Referencia oficial BCV para dólares estadounidenses (USD).',
  },
  {
    code: 'euro',
    label: 'BCV Euro (EUR)',
    shortLabel: 'BCV EUR',
    currencyUnit: 'EUR',
    supportsOfficialSync: true,
    defaultNote: 'Ajuste manual excepcional sobre referencia BCV EUR',
    description: 'Referencia oficial BCV para euros (EUR).',
  },
  {
    code: 'usdt',
    label: 'USDT (Referencia manual)',
    shortLabel: 'USDT',
    currencyUnit: 'USDT',
    supportsOfficialSync: false,
    defaultNote: 'Referencia operativa manual USDT',
    description: 'Referencia comercial independiente, registrada manualmente por el negocio.',
  },
] as const;

const CODE_ALIAS_MAP: Record<string, CanonicalExchangeRateCode> = {
  bcv_usd: 'bcv_usd',
  usd_bcv: 'bcv_usd',
  euro: 'euro',
  eur_bcv: 'euro',
  usdt: 'usdt',
  usdt_binance: 'usdt',
};

const PRESET_BY_CODE = new Map<CanonicalExchangeRateCode, ExchangeRatePreset>(
  EXCHANGE_RATE_PRESETS.map((preset) => [preset.code, preset])
);

export function isCanonicalExchangeRateCode(value: string): value is CanonicalExchangeRateCode {
  return (CANONICAL_EXCHANGE_RATE_CODES as readonly string[]).includes(value);
}

export function isOfficialExchangeRateCode(value: string): value is OfficialExchangeRateCode {
  return (OFFICIAL_EXCHANGE_RATE_CODES as readonly string[]).includes(value);
}

/**
 * Mapeo centralizado y tipado entre entradas/atajos de UI y códigos canónicos SQL
 * (`bcv_usd`, `euro`, `usdt`). Rechaza explícitamente códigos fuera de contrato
 * (como `PARALLEL`, `CUSTOM` o texto arbitrario).
 */
export function normalizeExchangeRateCode(raw: unknown): CanonicalExchangeRateCode | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  return CODE_ALIAS_MAP[cleaned] ?? null;
}

export function getExchangeRatePreset(code: string): ExchangeRatePreset | null {
  const normalized = normalizeExchangeRateCode(code);
  if (!normalized) return null;
  return PRESET_BY_CODE.get(normalized) ?? null;
}

export function formatExchangeRateLabel(code: string): string {
  return getExchangeRatePreset(code)?.shortLabel ?? code;
}

const STRICT_POSITIVE_DECIMAL_RE = /^\d+(?:\.\d+)?$/;
const MAX_RATE_INTEGER_DIGITS = 12;
const DEFAULT_RATE_SCALE = 6;

/**
 * Valida y normaliza una tasa positiva como cadena decimal exacta sin pasar por
 * aritmética flotante binaria (`numeric(18, 6)` en PostgreSQL).
 */
export function parsePositiveRateDecimal(
  raw: unknown,
  maxScale: number = DEFAULT_RATE_SCALE
): string | null {
  if (raw === null || raw === undefined) return null;

  let text: string;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    // Convertir números estándar evitando notación científica para tasas válidas
    text = String(raw);
    if (/[eE]/.test(text)) {
      text = raw.toFixed(maxScale);
    }
  } else if (typeof raw === 'string') {
    text = raw.trim();
  } else {
    return null;
  }

  if (!text || !STRICT_POSITIVE_DECIMAL_RE.test(text)) {
    return null;
  }

  const [rawIntPart = '0', rawFracPart = ''] = text.split('.');
  const intPart = rawIntPart.replace(/^0+(?=\d)/, '');
  if (intPart.length > MAX_RATE_INTEGER_DIGITS) {
    return null;
  }

  // Truncamiento/redondeo exacto sobre dígitos si supera maxScale (redondeo half-up en enteros)
  let finalInt = intPart;
  let finalFrac = rawFracPart;
  if (finalFrac.length > maxScale) {
    const keep = finalFrac.slice(0, maxScale);
    const nextDigit = Number(finalFrac[maxScale] ?? '0');
    if (nextDigit >= 5) {
      const scaled = BigInt(`${finalInt}${keep}`) + 1n;
      const padded = scaled.toString().padStart(maxScale + 1, '0');
      finalInt = padded.slice(0, padded.length - maxScale);
      finalFrac = padded.slice(padded.length - maxScale);
    } else {
      finalFrac = keep;
    }
  }

  const paddedFrac = finalFrac.padEnd(maxScale, '0');
  const scaledUnits = BigInt(`${finalInt}${paddedFrac}`);
  if (scaledUnits <= 0n) {
    return null;
  }

  return `${finalInt}.${paddedFrac}`;
}

export function areRateDecimalsEqual(
  a: unknown,
  b: unknown,
  scale: number = DEFAULT_RATE_SCALE
): boolean {
  const normA = parsePositiveRateDecimal(a, scale);
  const normB = parsePositiveRateDecimal(b, scale);
  if (!normA || !normB) return false;
  return normA === normB;
}

export function rateDecimalToNumber(decimalStr: string): number {
  const parsed = Number(decimalStr);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error('Tasa decimal inválida');
  }
  return parsed;
}

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidCalendarDateYmd(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = YMD_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export type CaracasDateTimeParts = {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  weekday: number; // 0 = domingo, 1 = lunes, ..., 6 = sábado
  hour: number;
  minute: number;
};

const WEEKDAY_SHORT_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Extrae fecha y hora exactas en zona horaria de Venezuela (`America/Caracas`, UTC-4).
 */
export function getCaracasDateTimeParts(date: Date = new Date()): CaracasDateTimeParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: CARACAS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const byType = new Map(parts.map((part) => [part.type, part.value]));

  const year = Number(byType.get('year') ?? '1970');
  const month = Number(byType.get('month') ?? '01');
  const day = Number(byType.get('day') ?? '01');
  const hour = Number(byType.get('hour') ?? '00') % 24;
  const minute = Number(byType.get('minute') ?? '00');
  const weekday = WEEKDAY_SHORT_MAP[byType.get('weekday') ?? 'Mon'] ?? 1;
  const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return { dateStr, year, month, day, weekday, hour, minute };
}

/**
 * Devuelve el rango ISO UTC `[fromIso, toIso)` correspondiente al día completo
 * actual (o una fecha YYYY-MM-DD específica) en `America/Caracas` (UTC-4).
 */
export function getCaracasDayBoundsIso(dateOrNow: Date | string = new Date()): {
  dateStr: string;
  fromIso: string;
  toIso: string;
} {
  const dateStr =
    typeof dateOrNow === 'string' && isValidCalendarDateYmd(dateOrNow)
      ? dateOrNow.trim()
      : getCaracasDateTimeParts(typeof dateOrNow === 'string' ? new Date() : dateOrNow).dateStr;

  // America/Caracas es UTC-4 de forma fija (sin horario de verano desde 2016)
  const startUtcMs = Date.parse(`${dateStr}T04:00:00.000Z`);
  const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000;

  return {
    dateStr,
    fromIso: new Date(startUtcMs).toISOString(),
    toIso: new Date(endUtcMs).toISOString(),
  };
}

/**
 * Feriados bancarios nacionales fijos de referencia en Venezuela (MM-DD).
 * Además, el calendario acepta feriados móviles/bancarios explícitos (`YYYY-MM-DD`)
 * por configuración externa sin necesidad de tocar código.
 */
export const VENEZUELA_FIXED_HOLIDAYS_MMDD: readonly string[] = [
  '01-01', // Año Nuevo
  '04-19', // Declaración de la Independencia
  '05-01', // Día del Trabajador
  '06-24', // Batalla de Carabobo
  '07-05', // Día de la Independencia
  '07-24', // Natalicio de Simón Bolívar
  '10-12', // Día de la Resistencia Indígena
  '12-24', // Nochebuena (feriado bancario)
  '12-25', // Navidad
  '12-31', // Fin de Año (feriado bancario)
] as const;

export function isVenezuelaHoliday(
  ymd: string,
  extraHolidays: readonly string[] = []
): boolean {
  if (!isValidCalendarDateYmd(ymd)) return false;
  if (extraHolidays.includes(ymd)) return true;
  const mmdd = ymd.slice(5);
  return VENEZUELA_FIXED_HOLIDAYS_MMDD.includes(mmdd);
}

export function getWeekdayForYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

export function isVenezuelaBusinessDay(
  dateOrYmd: Date | string,
  extraHolidays: readonly string[] = []
): boolean {
  const ymd =
    typeof dateOrYmd === 'string'
      ? dateOrYmd.trim()
      : getCaracasDateTimeParts(dateOrYmd).dateStr;
  if (!isValidCalendarDateYmd(ymd)) return false;
  const weekday = getWeekdayForYmd(ymd);
  if (weekday === 0 || weekday === 6) return false;
  return !isVenezuelaHoliday(ymd, extraHolidays);
}

export function getPreviousVenezuelaBusinessDay(
  ymd: string,
  extraHolidays: readonly string[] = []
): string {
  const [y, m, d] = ymd.split('-').map(Number);
  let cursor = new Date(Date.UTC(y!, m! - 1, d!));
  for (let i = 0; i < 14; i += 1) {
    cursor = new Date(cursor.getTime() - 24 * 60 * 60 * 1000);
    const candidate = cursor.toISOString().slice(0, 10);
    if (isVenezuelaBusinessDay(candidate, extraHolidays)) {
      return candidate;
    }
  }
  return cursor.toISOString().slice(0, 10);
}

export type OfficialRateScheduleConfig = {
  windowStartHour?: number;
  windowEndHour?: number;
  extraHolidays?: readonly string[];
  force?: boolean;
};

export type OfficialRateScheduleDecision = {
  shouldRun: boolean;
  reason: 'forced_manual' | 'in_business_window' | 'weekend' | 'holiday' | 'outside_window';
  caracasDate: string;
  caracasHour: number;
  windowStartHour: number;
  windowEndHour: number;
};

/**
 * Política de ejecución inteligente para sincronización BCV:
 * - Solo días hábiles bancarios en Venezuela (lunes a viernes, excluyendo feriados).
 * - Ventana horaria configurable (por defecto 16:00 a 19:59 hora de Caracas, para
 *   ejecuciones cada hora 16:00, 17:00, 18:00 y 19:00 cuando el BCV suele publicar).
 */
export function evaluateOfficialRateSchedule(
  now: Date = new Date(),
  config: OfficialRateScheduleConfig = {}
): OfficialRateScheduleDecision {
  const windowStartHour = config.windowStartHour ?? DEFAULT_BCV_SYNC_WINDOW_START_HOUR;
  const windowEndHour = config.windowEndHour ?? DEFAULT_BCV_SYNC_WINDOW_END_HOUR;
  const extraHolidays = config.extraHolidays ?? [];
  const parts = getCaracasDateTimeParts(now);

  if (config.force) {
    return {
      shouldRun: true,
      reason: 'forced_manual',
      caracasDate: parts.dateStr,
      caracasHour: parts.hour,
      windowStartHour,
      windowEndHour,
    };
  }

  if (parts.weekday === 0 || parts.weekday === 6) {
    return {
      shouldRun: false,
      reason: 'weekend',
      caracasDate: parts.dateStr,
      caracasHour: parts.hour,
      windowStartHour,
      windowEndHour,
    };
  }

  if (isVenezuelaHoliday(parts.dateStr, extraHolidays)) {
    return {
      shouldRun: false,
      reason: 'holiday',
      caracasDate: parts.dateStr,
      caracasHour: parts.hour,
      windowStartHour,
      windowEndHour,
    };
  }

  if (parts.hour < windowStartHour || parts.hour > windowEndHour) {
    return {
      shouldRun: false,
      reason: 'outside_window',
      caracasDate: parts.dateStr,
      caracasHour: parts.hour,
      windowStartHour,
      windowEndHour,
    };
  }

  return {
    shouldRun: true,
    reason: 'in_business_window',
    caracasDate: parts.dateStr,
    caracasHour: parts.hour,
    windowStartHour,
    windowEndHour,
  };
}

export type OfficialRateChangeClassification =
  | 'new_date'
  | 'same_date_correction'
  | 'unchanged'
  | 'older_date_ignored';

export function classifyOfficialRateChange(input: {
  existing: { effectiveDate: string; rateValue: string | number } | null;
  incoming: { effectiveDate: string; rateValue: string | number };
}): OfficialRateChangeClassification {
  if (!input.existing) {
    return 'new_date';
  }
  if (input.incoming.effectiveDate < input.existing.effectiveDate) {
    return 'older_date_ignored';
  }
  if (input.incoming.effectiveDate > input.existing.effectiveDate) {
    return 'new_date';
  }
  if (areRateDecimalsEqual(input.existing.rateValue, input.incoming.rateValue)) {
    return 'unchanged';
  }
  return 'same_date_correction';
}

export type OfficialRateFreshnessStatus = 'fresh' | 'stale' | 'unavailable';

export type OfficialRateFreshness = {
  status: OfficialRateFreshnessStatus;
  reason: string;
};

/**
 * Evalúa si la tasa oficial global disponible está vigente o desactualizada
 * considerando la zona horaria `America/Caracas` y días no hábiles.
 */
export function evaluateOfficialRateFreshness(input: {
  effectiveDate: string | null | undefined;
  lastSuccessAt: string | null | undefined;
  now?: Date;
  extraHolidays?: readonly string[];
}): OfficialRateFreshness {
  const effectiveDate = input.effectiveDate?.trim() || null;
  if (!effectiveDate || !isValidCalendarDateYmd(effectiveDate)) {
    return {
      status: 'unavailable',
      reason: 'Aún no hay una tasa oficial sincronizada en la plataforma.',
    };
  }

  const now = input.now ?? new Date();
  const extraHolidays = input.extraHolidays ?? [];
  const parts = getCaracasDateTimeParts(now);
  const todayCaracas = parts.dateStr;

  // Tasa con fecha valor de hoy o posterior (ej. BCV publicado al final del día para el siguiente día hábil)
  if (effectiveDate >= todayCaracas) {
    return {
      status: 'fresh',
      reason: `Vigente (fecha valor ${effectiveDate}).`,
    };
  }

  const prevBusinessDay = getPreviousVenezuelaBusinessDay(todayCaracas, extraHolidays);

  // En fin de semana o feriado, la tasa del último día hábil sigue siendo vigente
  if (!isVenezuelaBusinessDay(todayCaracas, extraHolidays) && effectiveDate >= prevBusinessDay) {
    return {
      status: 'fresh',
      reason: `Vigente para día no hábil (última fecha valor ${effectiveDate}).`,
    };
  }

  // En día hábil antes del cierre de la ventana de publicación (20:00), la tasa del día hábil anterior sigue vigente
  if (
    isVenezuelaBusinessDay(todayCaracas, extraHolidays) &&
    parts.hour < 20 &&
    effectiveDate >= prevBusinessDay
  ) {
    return {
      status: 'fresh',
      reason: `Vigente en jornada actual (fecha valor ${effectiveDate}).`,
    };
  }

  return {
    status: 'stale',
    reason: `Posiblemente desactualizada: la última fecha valor registrada es ${effectiveDate}.`,
  };
}

export type OfficialGlobalRateRecord = {
  id?: string;
  currency_code: OfficialExchangeRateCode;
  rate_value: number | string;
  effective_date: string;
  revision?: number;
  is_correction?: boolean;
  provider_id: string;
  source_label: string;
  captured_at: string;
};

export type TenantManualRateRecord = {
  id?: string;
  currency_code: string;
  rate_value: number | string;
  source_note: string | null;
  created_at: string;
};

export type EffectiveRateOrigin = 'official_global' | 'tenant_manual' | 'tenant_manual_override';

export type ResolvedEffectiveRate = {
  currency_code: CanonicalExchangeRateCode;
  label: string;
  shortLabel: string;
  rate_value: number;
  rate_decimal: string;
  origin: EffectiveRateOrigin;
  source_label: string;
  effective_date: string | null;
  updated_at: string;
  is_manual_override: boolean;
  official_reference: {
    rate_value: number;
    rate_decimal: string;
    effective_date: string;
    source_label: string;
    captured_at: string;
    is_correction: boolean;
  } | null;
};

/**
 * Resuelve de forma determinista y aislada por tenant la tasa operativa vigente
 * combinando:
 * 1) Tasa oficial centralizada global (bcv_usd, euro) — informativa y operativa por defecto.
 * 2) Tasa manual excepcional del tenant (`exchange_rates`) — override controlado si es más
 *    reciente que la tasa oficial global, o fuente exclusiva para `usdt`.
 *
 * Nunca mezcla tasas manuales de otros tenants ni sobrescribe snapshots históricos.
 */
export function resolveEffectiveTenantRates(input: {
  officialRates: readonly OfficialGlobalRateRecord[];
  tenantRates: readonly TenantManualRateRecord[];
}): ResolvedEffectiveRate[] {
  const officialByCode = new Map<OfficialExchangeRateCode, OfficialGlobalRateRecord>();
  for (const row of input.officialRates) {
    if (isOfficialExchangeRateCode(row.currency_code) && !officialByCode.has(row.currency_code)) {
      const normalized = parsePositiveRateDecimal(row.rate_value);
      if (normalized) {
        officialByCode.set(row.currency_code, row);
      }
    }
  }

  const tenantByCode = new Map<CanonicalExchangeRateCode, TenantManualRateRecord>();
  for (const row of input.tenantRates) {
    const code = normalizeExchangeRateCode(row.currency_code);
    if (!code) continue;
    const normalized = parsePositiveRateDecimal(row.rate_value);
    if (!normalized) continue;
    const existing = tenantByCode.get(code);
    if (!existing || Date.parse(row.created_at) > Date.parse(existing.created_at)) {
      tenantByCode.set(code, row);
    }
  }

  const resolved: ResolvedEffectiveRate[] = [];

  for (const preset of EXCHANGE_RATE_PRESETS) {
    const official = isOfficialExchangeRateCode(preset.code)
      ? officialByCode.get(preset.code) ?? null
      : null;
    const manual = tenantByCode.get(preset.code) ?? null;

    const officialDecimal = official ? parsePositiveRateDecimal(official.rate_value) : null;
    const manualDecimal = manual ? parsePositiveRateDecimal(manual.rate_value) : null;

    const officialRef =
      official && officialDecimal
        ? {
            rate_value: rateDecimalToNumber(officialDecimal),
            rate_decimal: officialDecimal,
            effective_date: official.effective_date,
            source_label: official.source_label,
            captured_at: official.captured_at,
            is_correction: Boolean(official.is_correction),
          }
        : null;

    if (preset.code === 'usdt') {
      if (manual && manualDecimal) {
        resolved.push({
          currency_code: 'usdt',
          label: preset.label,
          shortLabel: preset.shortLabel,
          rate_value: rateDecimalToNumber(manualDecimal),
          rate_decimal: manualDecimal,
          origin: 'tenant_manual',
          source_label: manual.source_note?.trim() || 'Registro manual del negocio',
          effective_date: null,
          updated_at: manual.created_at,
          is_manual_override: false,
          official_reference: null,
        });
      }
      continue;
    }

    if (officialRef && manual && manualDecimal) {
      const manualMs = Date.parse(manual.created_at);
      const officialMs = Date.parse(officialRef.captured_at);
      const manualIsNewer = Number.isFinite(manualMs) && (!Number.isFinite(officialMs) || manualMs > officialMs);

      if (manualIsNewer) {
        resolved.push({
          currency_code: preset.code,
          label: preset.label,
          shortLabel: preset.shortLabel,
          rate_value: rateDecimalToNumber(manualDecimal),
          rate_decimal: manualDecimal,
          origin: 'tenant_manual_override',
          source_label: manual.source_note?.trim() || 'Ajuste manual excepcional del negocio',
          effective_date: officialRef.effective_date,
          updated_at: manual.created_at,
          is_manual_override: true,
          official_reference: officialRef,
        });
        continue;
      }
    }

    if (officialRef) {
      resolved.push({
        currency_code: preset.code,
        label: preset.label,
        shortLabel: preset.shortLabel,
        rate_value: officialRef.rate_value,
        rate_decimal: officialRef.rate_decimal,
        origin: 'official_global',
        source_label: officialRef.source_label,
        effective_date: officialRef.effective_date,
        updated_at: officialRef.captured_at,
        is_manual_override: false,
        official_reference: officialRef,
      });
      continue;
    }

    if (manual && manualDecimal) {
      resolved.push({
        currency_code: preset.code,
        label: preset.label,
        shortLabel: preset.shortLabel,
        rate_value: rateDecimalToNumber(manualDecimal),
        rate_decimal: manualDecimal,
        origin: 'tenant_manual',
        source_label: manual.source_note?.trim() || 'Registro manual del negocio',
        effective_date: null,
        updated_at: manual.created_at,
        is_manual_override: false,
        official_reference: null,
      });
    }
  }

  return resolved;
}
