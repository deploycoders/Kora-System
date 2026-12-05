export const DEFAULT_PRODUCT_UNIT = 'UND' as const;
export const CUSTOM_PRODUCT_UNIT_OPTION = '__custom__' as const;
export const PRODUCT_UNIT_MIN_LENGTH = 1;
export const PRODUCT_UNIT_MAX_LENGTH = 24;
export const MIN_QUANTITY_DECIMALS = 0;
export const MAX_QUANTITY_DECIMALS = 4;

export type ProductUnitGroupKey = 'count' | 'weight' | 'volume' | 'length';

export interface SuggestedProductUnit {
  code: string;
  label: string;
  group: ProductUnitGroupKey;
  suggestedDecimals: 0 | 1 | 2 | 3 | 4;
}

export interface ProductUnitGroup {
  key: ProductUnitGroupKey;
  label: string;
  units: readonly SuggestedProductUnit[];
}

export const SUGGESTED_PRODUCT_UNITS: readonly SuggestedProductUnit[] = [
  // Conteo
  { code: 'UND', label: 'Unidad', group: 'count', suggestedDecimals: 0 },
  { code: 'PZA', label: 'Pieza', group: 'count', suggestedDecimals: 0 },
  { code: 'CAJA', label: 'Caja', group: 'count', suggestedDecimals: 0 },
  { code: 'PAQ', label: 'Paquete', group: 'count', suggestedDecimals: 0 },
  { code: 'PAR', label: 'Par', group: 'count', suggestedDecimals: 0 },
  { code: 'KIT', label: 'Kit', group: 'count', suggestedDecimals: 0 },
  { code: 'DOC', label: 'Docena', group: 'count', suggestedDecimals: 0 },
  // Peso
  { code: 'KG', label: 'Kilogramo', group: 'weight', suggestedDecimals: 3 },
  { code: 'G', label: 'Gramo', group: 'weight', suggestedDecimals: 2 },
  // Volumen
  { code: 'LT', label: 'Litro', group: 'volume', suggestedDecimals: 2 },
  { code: 'ML', label: 'Mililitro', group: 'volume', suggestedDecimals: 2 },
  // Longitud
  { code: 'MT', label: 'Metro', group: 'length', suggestedDecimals: 2 },
] as const;

export const SUGGESTED_PRODUCT_UNIT_GROUPS: readonly ProductUnitGroup[] = [
  {
    key: 'count',
    label: 'Conteo',
    units: SUGGESTED_PRODUCT_UNITS.filter((u) => u.group === 'count'),
  },
  {
    key: 'weight',
    label: 'Peso',
    units: SUGGESTED_PRODUCT_UNITS.filter((u) => u.group === 'weight'),
  },
  {
    key: 'volume',
    label: 'Volumen',
    units: SUGGESTED_PRODUCT_UNITS.filter((u) => u.group === 'volume'),
  },
  {
    key: 'length',
    label: 'Longitud',
    units: SUGGESTED_PRODUCT_UNITS.filter((u) => u.group === 'length'),
  },
] as const;

const STRICT_NUMERIC_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

/**
 * Normaliza espacios en blanco de una unidad de medida conservando
 * capitalización personalizada (compatible con registros históricos como `'und'`).
 */
export function normalizeProductUnit(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * Compara dos unidades de medida sin distinguir mayúsculas/minúsculas ni espacios extremos.
 */
export function areProductUnitsEqual(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const normA = normalizeProductUnit(a ?? '').toLowerCase();
  const normB = normalizeProductUnit(b ?? '').toLowerCase();
  return Boolean(normA) && normA === normB;
}

export function findSuggestedProductUnit(
  rawUnit: string | null | undefined
): SuggestedProductUnit | null {
  const normalized = normalizeProductUnit(rawUnit ?? '').toLowerCase();
  if (!normalized) return null;
  return (
    SUGGESTED_PRODUCT_UNITS.find((u) => u.code.toLowerCase() === normalized) ?? null
  );
}

/**
 * Resolves the value shown by the single unit selector. Values outside the
 * current standard catalog remain editable as custom units for compatibility.
 */
export function getProductUnitSelectorValue(
  rawUnit: string | null | undefined
): string {
  return findSuggestedProductUnit(rawUnit)?.code ?? CUSTOM_PRODUCT_UNIT_OPTION;
}

/**
 * Keeps historical/custom text when entering custom mode, while avoiding
 * treating a previously selected standard unit as custom text.
 */
export function selectProductUnitOption(
  selectedOption: string,
  currentUnit: string
): string {
  if (selectedOption === CUSTOM_PRODUCT_UNIT_OPTION) {
    return findSuggestedProductUnit(currentUnit) ? '' : currentUnit;
  }
  return findSuggestedProductUnit(selectedOption)?.code ?? currentUnit;
}

/** Suggested precision applies only until the user has explicitly chosen one. */
export function resolveUnitChangeDecimals(
  currentDecimals: string,
  suggestedDecimals: number,
  hasManuallyEditedDecimals: boolean
): string {
  return hasManuallyEditedDecimals ? currentDecimals : String(suggestedDecimals);
}

export function validateProductUnit(
  raw: unknown,
  options: { fallbackToDefault?: boolean } = {}
): { ok: true; unit: string } | { ok: false; error: string } {
  const normalized = normalizeProductUnit(raw);
  if (!normalized) {
    if (options.fallbackToDefault) {
      return { ok: true, unit: DEFAULT_PRODUCT_UNIT };
    }
    return { ok: false, error: 'La unidad de medida es obligatoria.' };
  }
  if (normalized.length < PRODUCT_UNIT_MIN_LENGTH) {
    return { ok: false, error: 'La unidad de medida es obligatoria.' };
  }
  if (normalized.length > PRODUCT_UNIT_MAX_LENGTH) {
    return {
      ok: false,
      error: `La unidad de medida no puede superar los ${PRODUCT_UNIT_MAX_LENGTH} caracteres.`,
    };
  }
  return { ok: true, unit: normalized };
}

export function clampQuantityDecimals(raw: unknown): 0 | 1 | 2 | 3 | 4 {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  const truncated = Math.trunc(n);
  if (truncated <= 0) return 0;
  if (truncated >= 4) return 4;
  return truncated as 0 | 1 | 2 | 3 | 4;
}

export function validateQuantityDecimals(
  raw: unknown
): { ok: true; decimals: 0 | 1 | 2 | 3 | 4 } | { ok: false; error: string } {
  const str = typeof raw === 'number' ? String(raw) : String(raw ?? '').trim();
  if (!/^\d+$/.test(str)) {
    return {
      ok: false,
      error: `Los decimales de cantidad deben ser un entero entre ${MIN_QUANTITY_DECIMALS} y ${MAX_QUANTITY_DECIMALS}.`,
    };
  }
  const parsed = Number.parseInt(str, 10);
  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_QUANTITY_DECIMALS ||
    parsed > MAX_QUANTITY_DECIMALS
  ) {
    return {
      ok: false,
      error: `Los decimales de cantidad deben estar entre ${MIN_QUANTITY_DECIMALS} y ${MAX_QUANTITY_DECIMALS}.`,
    };
  }
  return { ok: true, decimals: parsed as 0 | 1 | 2 | 3 | 4 };
}

/**
 * Cuenta la cantidad de decimales significativos de una cantidad (sin ceros a la derecha).
 */
export function countQuantityDecimals(raw: string | number): number {
  const text =
    typeof raw === 'number'
      ? Number.isFinite(raw)
        ? raw.toFixed(6).replace(/\.?0+$/, '')
        : ''
      : raw.trim().replace(',', '.');

  if (!text || text.includes('e') || text.includes('E')) return 0;
  const dotIdx = text.indexOf('.');
  if (dotIdx === -1) return 0;
  const fractional = text.slice(dotIdx + 1).replace(/0+$/, '');
  return fractional.length;
}

export function validateQuantityPrecision(
  raw: string | number | null | undefined,
  quantityDecimals: number,
  options: {
    allowZero?: boolean;
    allowNegative?: boolean;
    label?: string;
  } = {}
): { ok: true; value: number } | { ok: false; error: string } {
  const label = options.label ?? 'La cantidad';
  const safeDecimals = clampQuantityDecimals(quantityDecimals);

  if (raw === null || raw === undefined) {
    return { ok: false, error: `${label} debe ser un número válido.` };
  }

  const normalized =
    typeof raw === 'number'
      ? Number.isFinite(raw)
        ? String(raw)
        : ''
      : raw.trim().replace(',', '.');

  if (!normalized || !STRICT_NUMERIC_RE.test(normalized)) {
    return { ok: false, error: `${label} debe ser un número válido.` };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: `${label} debe ser un número válido.` };
  }

  if (!options.allowNegative && parsed < 0) {
    return { ok: false, error: `${label} debe ser mayor o igual a 0.` };
  }

  if (!options.allowZero && parsed === 0) {
    return {
      ok: false,
      error: options.allowNegative
        ? `${label} debe ser un número distinto de cero.`
        : `${label} debe ser un número positivo.`,
    };
  }

  if (!options.allowNegative && !options.allowZero && parsed <= 0) {
    return { ok: false, error: `${label} debe ser un número positivo.` };
  }

  const enteredDecimals = countQuantityDecimals(normalized);
  if (enteredDecimals > safeDecimals) {
    return {
      ok: false,
      error:
        safeDecimals === 0
          ? `${label} solo permite cantidades enteras (0 decimales).`
          : `${label} permite máximo ${safeDecimals} ${safeDecimals === 1 ? 'decimal' : 'decimales'}.`,
    };
  }

  const factor = 10 ** safeDecimals;
  const rounded = Math.round((parsed + Number.EPSILON) * factor) / factor;
  return { ok: true, value: rounded };
}

/**
 * Verifica si el stock actual de un producto sigue siendo exacto bajo una nueva
 * precisión decimal (espeja el constraint SQL `products_stock_precision_check`).
 */
export function canStockFitDecimals(
  currentStock: number,
  targetDecimals: number
): boolean {
  if (!Number.isFinite(currentStock)) return true;
  const safeDecimals = clampQuantityDecimals(targetDecimals);
  const actualDecimals = countQuantityDecimals(currentStock);
  return actualDecimals <= safeDecimals;
}

/**
 * Devuelve el paso de incremento unitario según `quantity_decimals`:
 * 0 -> 1, 1 -> 0.1, 2 -> 0.01, 3 -> 0.001, 4 -> 0.0001.
 */
export function getQuantityStep(quantityDecimals: number): number {
  const safeDecimals = clampQuantityDecimals(quantityDecimals);
  if (safeDecimals === 0) return 1;
  return Number((1 / 10 ** safeDecimals).toFixed(safeDecimals));
}

export function getQuantityInputStep(quantityDecimals: number): string {
  const safeDecimals = clampQuantityDecimals(quantityDecimals);
  if (safeDecimals === 0) return '1';
  return (1 / 10 ** safeDecimals).toFixed(safeDecimals);
}

/**
 * Incrementa o decrementa una cantidad exactamente en el paso correspondiente
 * a `quantity_decimals` usando escala entera para evitar deriva de punto flotante.
 */
export function stepQuantityByPrecision(
  currentRaw: string | number,
  direction: 1 | -1,
  quantityDecimals: number = 0
): string {
  const safeDecimals = clampQuantityDecimals(quantityDecimals);
  const normalized =
    typeof currentRaw === 'number'
      ? String(currentRaw)
      : currentRaw.trim().replace(',', '.');
  const current = Number(normalized);
  const base = Number.isFinite(current) && current >= 0 ? current : 0;

  const factor = 10 ** safeDecimals;
  const baseScaled = Math.round(base * factor);
  const nextScaled = Math.max(0, baseScaled + direction);

  if (nextScaled <= 0) return '0';
  if (safeDecimals === 0) return String(nextScaled);

  const nextValue = nextScaled / factor;
  return nextValue.toFixed(safeDecimals).replace(/\.?0+$/, '');
}

/**
 * Determina si una lista de unidades corresponde a una misma unidad lógica
 * (ignorando mayúsculas/minúsculas). Útil para decidir si es válido sumar
 * cantidades en totales de reportes.
 */
export function hasHomogeneousUnits(
  units: readonly (string | null | undefined)[]
): boolean {
  const distinct = new Set<string>();
  for (const unit of units) {
    const normalized = normalizeProductUnit(unit ?? '').toLowerCase();
    if (normalized) {
      distinct.add(normalized);
      if (distinct.size > 1) return false;
    }
  }
  return distinct.size <= 1;
}

export function formatProductQuantityValue(
  value: number | null | undefined,
  quantityDecimals: number = 0,
  locale: string = 'es-VE'
): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  const safeDecimals = clampQuantityDecimals(quantityDecimals);
  const hasFraction = Math.abs(num - Math.trunc(num)) > 1e-6;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasFraction ? Math.min(safeDecimals, 2) : 0,
    maximumFractionDigits: Math.max(safeDecimals, hasFraction ? 4 : 0),
  }).format(num);
}
