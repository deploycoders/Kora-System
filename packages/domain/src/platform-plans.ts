import { z } from 'zod';

/* -------------------------------------------------------------------------- */
/* 1. Catálogo canónico de funcionalidades reconocidas por PostgreSQL         */
/* -------------------------------------------------------------------------- */

/**
 * Las 7 claves exactas evaluadas por PostgreSQL (`assert_tenant_feature_access`,
 * `tenant_has_feature`, `add_tenant_member` y `set_tenant_member_active`) mediante
 * `v_features -> '<key>' = 'true'::jsonb`.
 */
export const CANONICAL_PLAN_FEATURE_KEYS = [
  'sales',
  'inventory',
  'cash_register',
  'exchange_rates',
  'customers',
  'team',
  'suppliers',
] as const;

export type PlanFeatureKey = (typeof CANONICAL_PLAN_FEATURE_KEYS)[number];

export type PlanFeatureGroup = 'core_pos' | 'complementary';

/**
 * Estado real de integración de cada funcionalidad en la aplicación web:
 * - `full`: pantalla dedicada + Server Actions + RPCs con enforcement completo.
 * - `partial_gating`: pantalla dedicada (`/equipo`), donde `add_tenant_member` y
 *   `set_tenant_member_active` exigen `features.team = true`, mientras que el alta
 *   por código sin correo (`00014`) y cambio de rol validan cupo `max_users` y vigencia.
 * - `backend_only`: tabla, RPCs y Server Actions implementadas, pero sin pantalla
 *   `/proveedores` dedicada en la interfaz actual.
 */
export type PlanFeatureIntegrationStatus = 'full' | 'partial_gating' | 'backend_only';

export type PlanFeatureDefinition = {
  readonly key: PlanFeatureKey;
  readonly label: string;
  readonly description: string;
  readonly group: PlanFeatureGroup;
  readonly essential: boolean;
  readonly integrationStatus: PlanFeatureIntegrationStatus;
  readonly hasDedicatedScreen: boolean;
  readonly uiNote?: string;
};

export const PLAN_FEATURE_CATALOG: readonly PlanFeatureDefinition[] = [
  {
    key: 'sales',
    label: 'Ventas',
    description: 'Ventas, notas de entrega y pagos',
    group: 'core_pos',
    essential: true,
    integrationStatus: 'full',
    hasDedicatedScreen: true,
  },
  {
    key: 'inventory',
    label: 'Inventario',
    description: 'Productos, categorías y movimientos',
    group: 'core_pos',
    essential: true,
    integrationStatus: 'full',
    hasDedicatedScreen: true,
  },
  {
    key: 'cash_register',
    label: 'Caja',
    description: 'Apertura y gestión de sesiones de caja',
    group: 'core_pos',
    essential: true,
    integrationStatus: 'full',
    hasDedicatedScreen: true,
  },
  {
    key: 'exchange_rates',
    label: 'Tasas de cambio',
    description: 'Registro de tasas BCV, Euro y USDT',
    group: 'core_pos',
    essential: true,
    integrationStatus: 'full',
    hasDedicatedScreen: true,
  },
  {
    key: 'customers',
    label: 'Clientes',
    description: 'Gestión de clientes',
    group: 'core_pos',
    essential: true,
    integrationStatus: 'full',
    hasDedicatedScreen: true,
  },
  {
    key: 'team',
    label: 'Equipo',
    description: 'Administración de miembros del negocio',
    group: 'complementary',
    essential: false,
    integrationStatus: 'partial_gating',
    hasDedicatedScreen: true,
    uiNote: 'Requerido para incorporar miembros directos y reactivar membresías en /equipo.',
  },
  {
    key: 'suppliers',
    label: 'Proveedores',
    description: 'Gestión de proveedores (backend parcialmente integrado, sin pantalla dedicada)',
    group: 'complementary',
    essential: false,
    integrationStatus: 'backend_only',
    hasDedicatedScreen: false,
    uiNote: 'Sin pantalla dedicada todavía en la aplicación web.',
  },
] as const;

export const PLAN_FEATURES_BY_KEY: Readonly<Record<PlanFeatureKey, PlanFeatureDefinition>> =
  Object.fromEntries(PLAN_FEATURE_CATALOG.map((item) => [item.key, item])) as Record<
    PlanFeatureKey,
    PlanFeatureDefinition
  >;

const CANONICAL_KEY_SET: ReadonlySet<string> = new Set(CANONICAL_PLAN_FEATURE_KEYS);
const FORBIDDEN_OBJECT_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export type CanonicalPlanFeatures = {
  sales: boolean;
  inventory: boolean;
  cash_register: boolean;
  exchange_rates: boolean;
  customers: boolean;
  team: boolean;
  suppliers: boolean;
};

/**
 * Esquema estricto para persistencia: exige las 7 claves canónicas como booleanos JSON reales.
 */
export const canonicalPlanFeaturesSchema = z
  .object({
    sales: z.boolean(),
    inventory: z.boolean(),
    cash_register: z.boolean(),
    exchange_rates: z.boolean(),
    customers: z.boolean(),
    team: z.boolean(),
    suppliers: z.boolean(),
  })
  .strict();

/**
 * Esquema estricto para API JSON (`POST /api/platform/plans`): solo acepta claves
 * canónicas con booleanos reales (`true`/`false`, nunca strings ni claves arbitrarias)
 * y completa las claves omitidas con `false`.
 */
export const canonicalPlanFeaturesInputSchema = z
  .object({
    sales: z.boolean().default(false),
    inventory: z.boolean().default(false),
    cash_register: z.boolean().default(false),
    exchange_rates: z.boolean().default(false),
    customers: z.boolean().default(false),
    team: z.boolean().default(false),
    suppliers: z.boolean().default(false),
  })
  .strict();

export const POS_BASIC_PLAN_FEATURES: Readonly<CanonicalPlanFeatures> = Object.freeze({
  sales: true,
  inventory: true,
  cash_register: true,
  exchange_rates: true,
  customers: true,
  team: false,
  suppliers: false,
});

export const ALL_ENABLED_PLAN_FEATURES: Readonly<CanonicalPlanFeatures> = Object.freeze({
  sales: true,
  inventory: true,
  cash_register: true,
  exchange_rates: true,
  customers: true,
  team: true,
  suppliers: true,
});

export function getInitialCreatePlanFeatures(maxUsers = 1): CanonicalPlanFeatures {
  return {
    ...POS_BASIC_PLAN_FEATURES,
    team: maxUsers > 1,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Extrae el estado booleano de las 7 claves canónicas desde un valor `plan.features`
 * almacenado en BD. Coincide exactamente con PostgreSQL (`v_features -> k = 'true'::jsonb`):
 * únicamente el booleano estricto `true` se considera habilitado.
 */
export function extractCanonicalPlanFeatures(rawFeatures: unknown): CanonicalPlanFeatures {
  const source = isPlainRecord(rawFeatures) ? rawFeatures : {};
  return {
    sales: source.sales === true,
    inventory: source.inventory === true,
    cash_register: source.cash_register === true,
    exchange_rates: source.exchange_rates === true,
    customers: source.customers === true,
    team: source.team === true,
    suppliers: source.suppliers === true,
  };
}

export function summarizePlanFeatures(rawFeatures: unknown): {
  enabled: PlanFeatureDefinition[];
  disabled: PlanFeatureDefinition[];
  unknownKeys: string[];
} {
  const canonical = extractCanonicalPlanFeatures(rawFeatures);
  const enabled: PlanFeatureDefinition[] = [];
  const disabled: PlanFeatureDefinition[] = [];

  for (const def of PLAN_FEATURE_CATALOG) {
    if (canonical[def.key]) {
      enabled.push(def);
    } else {
      disabled.push(def);
    }
  }

  const unknownKeys = isPlainRecord(rawFeatures)
    ? Object.keys(rawFeatures).filter(
        (key) => !CANONICAL_KEY_SET.has(key) && !FORBIDDEN_OBJECT_KEYS.has(key)
      )
    : [];

  return { enabled, disabled, unknownKeys };
}

export function computePlanConfigurationWarnings(
  features: CanonicalPlanFeatures,
  maxUsers: number
): string[] {
  const warnings: string[] = [];

  const disabledEssentials = PLAN_FEATURE_CATALOG.filter(
    (def) => def.essential && !features[def.key]
  ).map((def) => def.label);

  if (disabledEssentials.length > 0) {
    warnings.push(
      `Módulos POS esenciales deshabilitados (${disabledEssentials.join(', ')}): los negocios suscritos a este plan no podrán registrar operaciones en esos módulos.`
    );
  }

  if (Number.isFinite(maxUsers) && maxUsers > 1 && !features.team) {
    warnings.push(
      `El plan permite hasta ${maxUsers} usuarios, pero «Equipo» está deshabilitado: el negocio no podrá incorporar miembros directos ni reactivar membresías en /equipo.`
    );
  }

  return warnings;
}

export function featureCheckboxFieldName(key: PlanFeatureKey): `feature_${PlanFeatureKey}` {
  return `feature_${key}`;
}

/**
 * Construye y valida las 7 funcionalidades canónicas a partir de las entradas de `FormData`.
 * - Rechaza cualquier campo `features` crudo enviado manualmente desde el navegador.
 * - Rechaza nombres `feature_*` desconocidos o valores no booleanos.
 * - Garantiza que las 7 claves se serialicen como booleanos reales (`true` / `false`).
 */
export function parsePlanFeaturesFromFormEntries(
  entries: Iterable<[string, unknown]>
): { ok: true; data: CanonicalPlanFeatures } | { ok: false; error: string } {
  const rawMap = new Map<PlanFeatureKey, boolean>();

  for (const [fieldName, rawValue] of entries) {
    if (fieldName === 'features') {
      return {
        ok: false,
        error: 'Las funcionalidades del plan están mal configuradas: no se admite JSON manual.',
      };
    }

    if (!fieldName.startsWith('feature_')) {
      continue;
    }

    const featureKey = fieldName.slice('feature_'.length);
    if (!CANONICAL_KEY_SET.has(featureKey)) {
      return {
        ok: false,
        error: `Funcionalidad no reconocida en el formulario (${featureKey}).`,
      };
    }

    if (typeof rawValue !== 'string') {
      return {
        ok: false,
        error: 'Las funcionalidades seleccionadas tienen un formato inválido.',
      };
    }

    const normalized = rawValue.trim().toLowerCase();
    if (normalized === 'true' || normalized === 'on') {
      rawMap.set(featureKey as PlanFeatureKey, true);
    } else if (normalized === 'false') {
      // Un checkbox explícito en false solo prevalece si no hubo una marca activa previa
      if (!rawMap.has(featureKey as PlanFeatureKey)) {
        rawMap.set(featureKey as PlanFeatureKey, false);
      }
    } else {
      return {
        ok: false,
        error: 'Las funcionalidades seleccionadas contienen valores no booleanos.',
      };
    }
  }

  const candidate: CanonicalPlanFeatures = {
    sales: rawMap.get('sales') === true,
    inventory: rawMap.get('inventory') === true,
    cash_register: rawMap.get('cash_register') === true,
    exchange_rates: rawMap.get('exchange_rates') === true,
    customers: rawMap.get('customers') === true,
    team: rawMap.get('team') === true,
    suppliers: rawMap.get('suppliers') === true,
  };

  const parsed = canonicalPlanFeaturesSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Las funcionalidades del plan están mal configuradas.',
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Fusiona claves desconocidas preexistentes en BD (si las hubiera) con las 7 claves
 * canónicas validadas. Las claves canónicas SIEMPRE prevalecen y se persisten como
 * booleanos JSON reales; las claves desconocidas nunca pueden sustituirlas.
 */
export function mergeCanonicalPlanFeatures(
  existingDbFeatures: unknown,
  canonicalFeatures: CanonicalPlanFeatures
): Record<string, unknown> {
  const validated = canonicalPlanFeaturesSchema.parse(canonicalFeatures);
  const preservedUnknown: Record<string, unknown> = {};

  if (isPlainRecord(existingDbFeatures)) {
    for (const [key, value] of Object.entries(existingDbFeatures)) {
      if (!CANONICAL_KEY_SET.has(key) && !FORBIDDEN_OBJECT_KEYS.has(key)) {
        preservedUnknown[key] = value;
      }
    }
  }

  return {
    ...preservedUnknown,
    ...validated,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Catálogo y validaciones de periodos, monedas y precios de facturación   */
/* -------------------------------------------------------------------------- */

export const BILLING_PERIOD_VALUES = ['monthly', 'quarterly', 'semiannual', 'annual'] as const;
export type BillingPeriod = (typeof BILLING_PERIOD_VALUES)[number];

export type BillingPeriodDefinition = {
  readonly value: BillingPeriod;
  readonly label: string;
  readonly durationMonths: 1 | 3 | 6 | 12;
  readonly durationLabel: string;
};

export const BILLING_PERIOD_CATALOG: readonly BillingPeriodDefinition[] = [
  { value: 'monthly', label: 'Mensual', durationMonths: 1, durationLabel: '1 mes' },
  { value: 'quarterly', label: 'Trimestral', durationMonths: 3, durationLabel: '3 meses' },
  { value: 'semiannual', label: 'Semestral', durationMonths: 6, durationLabel: '6 meses' },
  { value: 'annual', label: 'Anual', durationMonths: 12, durationLabel: '12 meses' },
] as const;

export const BILLING_PERIODS_BY_VALUE: Readonly<Record<BillingPeriod, BillingPeriodDefinition>> =
  Object.fromEntries(BILLING_PERIOD_CATALOG.map((p) => [p.value, p])) as Record<
    BillingPeriod,
    BillingPeriodDefinition
  >;

export function formatBillingPeriodLabel(period: string): string {
  const normalized = period.trim().toLowerCase() as BillingPeriod;
  return BILLING_PERIODS_BY_VALUE[normalized]?.label ?? period;
}

export function formatBillingDurationLabel(months: number): string {
  return months === 1 ? '1 mes' : `${months} meses`;
}

export const SUPPORTED_BILLING_CURRENCIES = ['USD', 'USDT', 'EUR', 'VES'] as const;
export type SupportedBillingCurrency = (typeof SUPPORTED_BILLING_CURRENCIES)[number];

export const BILLING_CURRENCY_CATALOG: readonly {
  readonly code: SupportedBillingCurrency;
  readonly label: string;
}[] = [
  { code: 'USD', label: 'USD — Dólar estadounidense' },
  { code: 'USDT', label: 'USDT — Tether' },
  { code: 'EUR', label: 'EUR — Euro' },
  { code: 'VES', label: 'VES — Bolívar' },
] as const;

const billingUuidSchema = z.string().trim().uuid();
const billingPeriodEnumSchema = z.enum(BILLING_PERIOD_VALUES);
const supportedBillingCurrencyEnumSchema = z.enum(SUPPORTED_BILLING_CURRENCIES);

// Coincide con `numeric(18,2)` no negativo: hasta 16 enteros y hasta 2 decimales, sin signos ni notación científica.
const PRICE_DECIMAL_RE = /^\d{1,16}(\.\d{1,2})?$/;

export function parseBillingPrice(
  raw: unknown
): { ok: true; value: number } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return {
      ok: false,
      error: 'El precio es obligatorio: indica un monto mayor o igual a 0 con máximo dos decimales.',
    };
  }

  let canonicalText: string;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return {
        ok: false,
        error: 'El precio no es válido: debe ser un número finito.',
      };
    }
    if (raw < 0) {
      return {
        ok: false,
        error: 'El precio no puede ser negativo.',
      };
    }
    canonicalText = String(raw);
  } else if (typeof raw === 'string') {
    canonicalText = raw.trim();
    if (!canonicalText) {
      return {
        ok: false,
        error: 'El precio es obligatorio: indica un monto mayor o igual a 0 con máximo dos decimales.',
      };
    }
    if (canonicalText.startsWith('-')) {
      return {
        ok: false,
        error: 'El precio no puede ser negativo.',
      };
    }
  } else {
    return {
      ok: false,
      error: 'El precio no es válido: indica un monto numérico con máximo dos decimales.',
    };
  }

  if (!PRICE_DECIMAL_RE.test(canonicalText)) {
    if (/^\d+\.\d{3,}$/.test(canonicalText)) {
      return {
        ok: false,
        error: 'El precio no es válido: admite como máximo dos decimales.',
      };
    }
    return {
      ok: false,
      error: 'El precio no es válido: indica un monto mayor o igual a 0 con máximo dos decimales.',
    };
  }

  const numericValue = Number(canonicalText);
  if (!Number.isFinite(numericValue) || numericValue < 0) {
    return {
      ok: false,
      error: 'El precio no es válido: indica un monto mayor o igual a 0 con máximo dos decimales.',
    };
  }

  return { ok: true, value: numericValue };
}

export function parseBillingPeriod(
  raw: unknown
): { ok: true; value: BillingPeriod } | { ok: false; error: string } {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const parsed = billingPeriodEnumSchema.safeParse(text);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'El periodo de facturación no es válido. Selecciona Mensual, Trimestral, Semestral o Anual.',
    };
  }
  return { ok: true, value: parsed.data };
}

export function parseBillingCurrency(
  raw: unknown
): { ok: true; value: SupportedBillingCurrency } | { ok: false; error: string } {
  const text = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  const parsed = supportedBillingCurrencyEnumSchema.safeParse(text);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'La moneda no es válida. Selecciona USD, USDT, EUR o VES.',
    };
  }
  return { ok: true, value: parsed.data };
}

export type ValidatedCreateBillingOptionInput = {
  planId: string;
  billingPeriod: BillingPeriod;
  currencyCode: SupportedBillingCurrency;
  priceAmount: number;
};

export function validateCreateBillingOptionInput(input: {
  planId?: unknown;
  billingPeriod?: unknown;
  currencyCode?: unknown;
  priceAmount?: unknown;
}): { ok: true; data: ValidatedCreateBillingOptionInput } | { ok: false; error: string } {
  const planIdResult = billingUuidSchema.safeParse(
    typeof input.planId === 'string' ? input.planId : ''
  );
  if (!planIdResult.success) {
    return { ok: false, error: 'Debes seleccionar un plan válido.' };
  }

  const periodResult = parseBillingPeriod(input.billingPeriod);
  if (!periodResult.ok) return periodResult;

  const currencyResult = parseBillingCurrency(input.currencyCode);
  if (!currencyResult.ok) return currencyResult;

  const priceResult = parseBillingPrice(input.priceAmount);
  if (!priceResult.ok) return priceResult;

  return {
    ok: true,
    data: {
      planId: planIdResult.data,
      billingPeriod: periodResult.value,
      currencyCode: currencyResult.value,
      priceAmount: priceResult.value,
    },
  };
}

export type ValidatedUpdateBillingOptionInput = {
  optionId: string;
  currencyCode: SupportedBillingCurrency;
  priceAmount: number;
};

export function validateUpdateBillingOptionInput(input: {
  optionId?: unknown;
  currencyCode?: unknown;
  priceAmount?: unknown;
}): { ok: true; data: ValidatedUpdateBillingOptionInput } | { ok: false; error: string } {
  const optionIdResult = billingUuidSchema.safeParse(
    typeof input.optionId === 'string' ? input.optionId : ''
  );
  if (!optionIdResult.success) {
    return { ok: false, error: 'La opción de facturación seleccionada no es válida.' };
  }

  const currencyResult = parseBillingCurrency(input.currencyCode);
  if (!currencyResult.ok) return currencyResult;

  const priceResult = parseBillingPrice(input.priceAmount);
  if (!priceResult.ok) return priceResult;

  return {
    ok: true,
    data: {
      optionId: optionIdResult.data,
      currencyCode: currencyResult.value,
      priceAmount: priceResult.value,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Validaciones de metadatos de planes y disponibilidad en UI              */
/* -------------------------------------------------------------------------- */

const planCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);

const planNameSchema = z.string().trim().min(2).max(120);
const planDescriptionSchema = z.string().trim().min(1).max(500);

function parseMaxUsers(raw: unknown): { ok: true; value: number } | { ok: false; error: string } {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!/^\d+$/.test(text)) {
    return {
      ok: false,
      error: 'El máximo de usuarios no es válido: indica un número entero entre 1 y 10000.',
    };
  }
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1 || value > 10000) {
    return {
      ok: false,
      error: 'El máximo de usuarios debe estar entre 1 y 10000.',
    };
  }
  return { ok: true, value };
}

export function validateCreatePlanMetadata(input: {
  code?: unknown;
  name?: unknown;
  description?: unknown;
  maxUsers?: unknown;
}):
  | {
      ok: true;
      data: { code: string; name: string; description: string; maxUsers: number };
    }
  | { ok: false; error: string } {
  const codeResult = planCodeSchema.safeParse(typeof input.code === 'string' ? input.code : '');
  if (!codeResult.success) {
    return {
      ok: false,
      error:
        'El código del plan no es válido: usa entre 2 y 40 caracteres alfanuméricos, guiones o guiones bajos.',
    };
  }

  const nameResult = planNameSchema.safeParse(typeof input.name === 'string' ? input.name : '');
  if (!nameResult.success) {
    return {
      ok: false,
      error: 'El nombre del plan debe tener entre 2 y 120 caracteres.',
    };
  }

  const descriptionResult = planDescriptionSchema.safeParse(
    typeof input.description === 'string' ? input.description : ''
  );
  if (!descriptionResult.success) {
    return {
      ok: false,
      error: 'La descripción del plan es obligatoria (máximo 500 caracteres).',
    };
  }

  const maxUsersResult = parseMaxUsers(input.maxUsers);
  if (!maxUsersResult.ok) return maxUsersResult;

  return {
    ok: true,
    data: {
      code: codeResult.data,
      name: nameResult.data,
      description: descriptionResult.data,
      maxUsers: maxUsersResult.value,
    },
  };
}

export function validateUpdatePlanMetadata(input: {
  planId?: unknown;
  name?: unknown;
  description?: unknown;
  maxUsers?: unknown;
}):
  | {
      ok: true;
      data: { planId: string; name: string; description: string; maxUsers: number };
    }
  | { ok: false; error: string } {
  const planIdResult = billingUuidSchema.safeParse(
    typeof input.planId === 'string' ? input.planId : ''
  );
  if (!planIdResult.success) {
    return { ok: false, error: 'El identificador del plan no es válido.' };
  }

  const nameResult = planNameSchema.safeParse(typeof input.name === 'string' ? input.name : '');
  if (!nameResult.success) {
    return {
      ok: false,
      error: 'El nombre del plan debe tener entre 2 y 120 caracteres.',
    };
  }

  const descriptionResult = planDescriptionSchema.safeParse(
    typeof input.description === 'string' ? input.description : ''
  );
  if (!descriptionResult.success) {
    return {
      ok: false,
      error: 'La descripción del plan es obligatoria (máximo 500 caracteres).',
    };
  }

  const maxUsersResult = parseMaxUsers(input.maxUsers);
  if (!maxUsersResult.ok) return maxUsersResult;

  return {
    ok: true,
    data: {
      planId: planIdResult.data,
      name: nameResult.data,
      description: descriptionResult.data,
      maxUsers: maxUsersResult.value,
    },
  };
}

/**
 * Filtra únicamente los planes activos elegibles para crear opciones de facturación.
 */
export function getActiveSelectablePlans<T extends { id: string; is_active: boolean }>(
  plans: readonly T[]
): T[] {
  return plans.filter((plan) => plan.is_active === true);
}

/**
 * Devuelve el conjunto de periodos ya registrados para un `planId` dado, respetando
 * la restricción `UNIQUE (plan_id, billing_period)` (`plan_billing_plan_period_unique`).
 */
export function getRegisteredPeriodsForPlan(
  planId: string,
  options: readonly { plan_id: string; billing_period: string }[]
): Set<BillingPeriod> {
  const registered = new Set<BillingPeriod>();
  if (!planId) return registered;
  for (const option of options) {
    if (option.plan_id === planId) {
      const normalized = option.billing_period.trim().toLowerCase() as BillingPeriod;
      if (normalized in BILLING_PERIODS_BY_VALUE) {
        registered.add(normalized);
      }
    }
  }
  return registered;
}

/* -------------------------------------------------------------------------- */
/* 4. Modalidades de cambio de suscripción (`scheduled` vs `immediate`)       */
/* -------------------------------------------------------------------------- */

export const SUBSCRIPTION_REPLACEMENT_MODES = ['scheduled', 'immediate'] as const;
export type SubscriptionReplacementMode = (typeof SUBSCRIPTION_REPLACEMENT_MODES)[number];

const subscriptionReplacementModeSchema = z.enum(SUBSCRIPTION_REPLACEMENT_MODES);

export function parseSubscriptionReplacementMode(
  raw: unknown
): { ok: true; value: SubscriptionReplacementMode } | { ok: false; error: string } {
  const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const parsed = subscriptionReplacementModeSchema.safeParse(text);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        'La modalidad de cambio de suscripción no es válida. Selecciona programar cambio o aplicar ahora.',
    };
  }
  return { ok: true, value: parsed.data };
}

export function formatSubscriptionStatusLabel(status: string): string {
  switch (status.trim().toLowerCase()) {
    case 'active':
      return 'Activa';
    case 'pending':
      return 'Programada';
    case 'suspended':
      return 'Suspendida';
    case 'cancelled':
      return 'Cancelada';
    case 'expired':
      return 'Vencida';
    default:
      return status;
  }
}

export type TenantSubscriptionLike = {
  id: string;
  status: string;
  is_current: boolean;
  starts_at: string;
  expires_at: string | null;
  created_at?: string;
};

export interface TenantSubscriptionOverview<T extends TenantSubscriptionLike> {
  /** Fila marcada con `is_current = true` (puede ser activa, suspendida o un cambio futuro `pending`). */
  current: T | null;
  /** Suscripción que actualmente rige los beneficios del negocio (coherente con `_get_tenant_effective_entitlements`). */
  effective: T | null;
  /** Cambio programado pendiente futuro (`status = 'pending' && starts_at > now`), si existe. */
  pendingChange: T | null;
  /** Historial restante (excluyendo la vigente y la programación pendiente activa). */
  history: T[];
}

export function resolveTenantSubscriptionOverview<T extends TenantSubscriptionLike>(
  subscriptions: readonly T[],
  now: Date = new Date()
): TenantSubscriptionOverview<T> {
  const nowMs = now.getTime();
  const current = subscriptions.find((sub) => sub.is_current) ?? null;

  if (!current) {
    return {
      current: null,
      effective: null,
      pendingChange: null,
      history: [...subscriptions],
    };
  }

  const currentStartsMs = new Date(current.starts_at).getTime();
  const isFuturePending =
    current.status === 'pending' && Number.isFinite(currentStartsMs) && currentStartsMs > nowMs;

  let effective: T | null = current;
  let pendingChange: T | null = null;

  if (isFuturePending) {
    pendingChange = current;
    const underlyingCandidates = subscriptions
      .filter((sub) => {
        if (sub.id === current.id || sub.is_current) return false;
        if (sub.status !== 'active' && sub.status !== 'pending') return false;
        const startsMs = new Date(sub.starts_at).getTime();
        if (!Number.isFinite(startsMs) || startsMs > nowMs) return false;
        if (sub.expires_at === null) return true;
        const expiresMs = new Date(sub.expires_at).getTime();
        return Number.isFinite(expiresMs) && expiresMs > nowMs;
      })
      .sort((a, b) => {
        const startsDiff = new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime();
        if (startsDiff !== 0) return startsDiff;
        const aCreated = a.created_at ? new Date(a.created_at).getTime() : 0;
        const bCreated = b.created_at ? new Date(b.created_at).getTime() : 0;
        return bCreated - aCreated;
      });

    effective = underlyingCandidates[0] ?? null;
  }

  const excludedIds = new Set<string>();
  if (effective) excludedIds.add(effective.id);
  if (pendingChange) excludedIds.add(pendingChange.id);
  if (!effective && !pendingChange) excludedIds.add(current.id);

  const history = subscriptions
    .filter((sub) => !excludedIds.has(sub.id))
    .sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime());

  return {
    current,
    effective,
    pendingChange,
    history,
  };
}

/**
 * Suma meses preservando el día del mes o ajustándolo al último día válido del mes destino
 * (coherente con `make_interval(months => N)` en PostgreSQL para previsualizaciones UI).
 */
export function addCalendarMonths(baseDate: Date, months: number): Date {
  const safeMonths = Math.max(0, Math.trunc(months));
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();
  const targetMonthIndex = month + safeMonths;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(year, targetMonthIndex + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      year,
      targetMonthIndex,
      clampedDay,
      baseDate.getUTCHours(),
      baseDate.getUTCMinutes(),
      baseDate.getUTCSeconds(),
      baseDate.getUTCMilliseconds()
    )
  );
}

export interface SubscriptionChangePreview {
  mode: SubscriptionReplacementMode;
  startsAt: Date;
  expiresAt: Date;
  isDeferred: boolean;
  replacesPending: boolean;
  interruptsActive: boolean;
}

/**
 * Calcula una estimación informativa de fechas para la interfaz antes de confirmar.
 * La fecha definitiva siempre la calcula PostgreSQL en `platform_replace_subscription`.
 */
export function estimateSubscriptionChangePreview(params: {
  effective: Pick<TenantSubscriptionLike, 'status' | 'expires_at'> | null;
  pendingChange: Pick<TenantSubscriptionLike, 'id' | 'starts_at'> | null;
  durationMonths: number;
  mode: SubscriptionReplacementMode;
  now?: Date;
}): SubscriptionChangePreview {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const effectiveExpires = params.effective?.expires_at
    ? new Date(params.effective.expires_at)
    : null;
  const hasActiveRemainingPeriod = Boolean(
    params.effective &&
      (params.effective.status === 'active' || params.effective.status === 'pending') &&
      (!effectiveExpires || (Number.isFinite(effectiveExpires.getTime()) && effectiveExpires.getTime() > nowMs))
  );

  if (params.mode === 'immediate') {
    const startsAt = new Date(nowMs);
    return {
      mode: 'immediate',
      startsAt,
      expiresAt: addCalendarMonths(startsAt, params.durationMonths),
      isDeferred: false,
      replacesPending: Boolean(params.pendingChange),
      interruptsActive: hasActiveRemainingPeriod,
    };
  }

  // `scheduled`: comienza al vencer el período efectivo actual (nunca acumula sobre una programación pendiente)
  const startsAt =
    hasActiveRemainingPeriod && effectiveExpires && effectiveExpires.getTime() > nowMs
      ? effectiveExpires
      : new Date(nowMs);

  return {
    mode: 'scheduled',
    startsAt,
    expiresAt: addCalendarMonths(startsAt, params.durationMonths),
    isDeferred: startsAt.getTime() > nowMs,
    replacesPending: Boolean(params.pendingChange),
    interruptsActive: false,
  };
}
