import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ENABLED_PLAN_FEATURES,
  BILLING_PERIOD_VALUES,
  CANONICAL_PLAN_FEATURE_KEYS,
  PLAN_FEATURE_CATALOG,
  POS_BASIC_PLAN_FEATURES,
  SUBSCRIPTION_REPLACEMENT_MODES,
  SUPPORTED_BILLING_CURRENCIES,
  addCalendarMonths,
  computePlanConfigurationWarnings,
  estimateSubscriptionChangePreview,
  extractCanonicalPlanFeatures,
  formatSubscriptionStatusLabel,
  getActiveSelectablePlans,
  getRegisteredPeriodsForPlan,
  mergeCanonicalPlanFeatures,
  parsePlanFeaturesFromFormEntries,
  parseSubscriptionReplacementMode,
  resolveTenantSubscriptionOverview,
  validateCreateBillingOptionInput,
} from '../src/platform-plans.ts';
import {
  DEFAULT_PRODUCT_UNIT,
  CUSTOM_PRODUCT_UNIT_OPTION,
  PRODUCT_UNIT_MAX_LENGTH,
  SUGGESTED_PRODUCT_UNITS,
  SUGGESTED_PRODUCT_UNIT_GROUPS,
  areProductUnitsEqual,
  canStockFitDecimals,
  countQuantityDecimals,
  findSuggestedProductUnit,
  formatProductQuantityValue,
  getProductUnitSelectorValue,
  getQuantityInputStep,
  getQuantityStep,
  hasHomogeneousUnits,
  normalizeProductUnit,
  resolveUnitChangeDecimals,
  selectProductUnitOption,
  stepQuantityByPrecision,
  validateProductUnit,
  validateQuantityDecimals,
  validateQuantityPrecision,
} from '../src/product-units.ts';

// Helper de redondeo idéntico a money.ts
function roundMoney(amount, decimals = 2) {
  const factor = Math.pow(10, decimals);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

function isCashPaymentMethod(method) {
  return method === 'CASH_USD' || method === 'CASH_VES';
}

// Lógica idéntica implementada en mixed-payments.ts
function calculatePaymentBreakdown(totalUsdRequired, splits) {
  const roundedTotalRequired = roundMoney(totalUsdRequired);

  let totalCashUsd = 0;
  let totalElectronicUsd = 0;

  for (const item of splits) {
    const itemAmount = roundMoney(item.amountInUsd);
    if (isCashPaymentMethod(item.method)) {
      totalCashUsd = roundMoney(totalCashUsd + itemAmount);
    } else {
      totalElectronicUsd = roundMoney(totalElectronicUsd + itemAmount);
    }
  }

  const totalUsdPaid = roundMoney(totalCashUsd + totalElectronicUsd);

  // Regla crítica: si los pagos electrónicos superan el total de la venta, la combinación es inválida
  if (totalElectronicUsd > roundedTotalRequired) {
    const electronicExcess = roundMoney(totalElectronicUsd - roundedTotalRequired);
    return {
      totalUsdRequired: roundedTotalRequired,
      totalUsdPaid,
      remainingUsd: 0,
      changeUsd: 0,
      isFullyPaid: true,
      isValidCombination: false,
      totalCashUsd,
      totalElectronicUsd,
      errorMessage: `Los pagos electrónicos (${totalElectronicUsd} USD) superan el total requerido (${roundedTotalRequired} USD) por ${electronicExcess} USD. Los pagos electrónicos no admiten vuelto ni saldo a favor.`,
    };
  }

  const remainingAfterElectronic = roundMoney(roundedTotalRequired - totalElectronicUsd);

  if (totalCashUsd >= remainingAfterElectronic) {
    const changeUsd = roundMoney(totalCashUsd - remainingAfterElectronic);
    return {
      totalUsdRequired: roundedTotalRequired,
      totalUsdPaid,
      remainingUsd: 0,
      changeUsd,
      isFullyPaid: true,
      isValidCombination: true,
      totalCashUsd,
      totalElectronicUsd,
    };
  } else {
    const remainingUsd = roundMoney(remainingAfterElectronic - totalCashUsd);
    return {
      totalUsdRequired: roundedTotalRequired,
      totalUsdPaid,
      remainingUsd,
      changeUsd: 0,
      isFullyPaid: false,
      isValidCombination: true,
      totalCashUsd,
      totalElectronicUsd,
    };
  }
}

test('Ejemplo 1: Venta $18, Efectivo $20, Electrónico $0 -> Pagada, cambio $2', () => {
  const splits = [
    { method: 'CASH_USD', amountInOriginalCurrency: 20, exchangeRateUsed: 1, amountInUsd: 20 },
  ];
  const res = calculatePaymentBreakdown(18, splits);
  assert.equal(res.isFullyPaid, true);
  assert.equal(res.isValidCombination, true);
  assert.equal(res.remainingUsd, 0);
  assert.equal(res.changeUsd, 2);
  assert.equal(res.totalUsdPaid, 20);
});

test('Ejemplo 2: Venta $18, Efectivo $0, Electrónico $18 -> Pagada, cambio $0', () => {
  const splits = [
    { method: 'PAGO_MOVIL', amountInOriginalCurrency: 900, exchangeRateUsed: 50, amountInUsd: 18 },
  ];
  const res = calculatePaymentBreakdown(18, splits);
  assert.equal(res.isFullyPaid, true);
  assert.equal(res.isValidCombination, true);
  assert.equal(res.remainingUsd, 0);
  assert.equal(res.changeUsd, 0);
  assert.equal(res.totalUsdPaid, 18);
});

test('Ejemplo 3: Venta $18, Efectivo $10, Electrónico $8 -> Pagada, cambio $0', () => {
  const splits = [
    { method: 'CASH_USD', amountInOriginalCurrency: 10, exchangeRateUsed: 1, amountInUsd: 10 },
    { method: 'PAGO_MOVIL', amountInOriginalCurrency: 400, exchangeRateUsed: 50, amountInUsd: 8 },
  ];
  const res = calculatePaymentBreakdown(18, splits);
  assert.equal(res.isFullyPaid, true);
  assert.equal(res.isValidCombination, true);
  assert.equal(res.remainingUsd, 0);
  assert.equal(res.changeUsd, 0);
  assert.equal(res.totalUsdPaid, 18);
});

test('Ejemplo 4: Venta $18, Efectivo $10, Electrónico $10 -> Pagada, cambio $2', () => {
  const splits = [
    { method: 'CASH_USD', amountInOriginalCurrency: 10, exchangeRateUsed: 1, amountInUsd: 10 },
    { method: 'TRANSFER_VES', amountInOriginalCurrency: 500, exchangeRateUsed: 50, amountInUsd: 10 },
  ];
  const res = calculatePaymentBreakdown(18, splits);
  assert.equal(res.isFullyPaid, true);
  assert.equal(res.isValidCombination, true);
  assert.equal(res.remainingUsd, 0);
  assert.equal(res.changeUsd, 2);
  assert.equal(res.totalUsdPaid, 20);
});

test('Ejemplo 5: Venta $18, Efectivo $0, Electrónico $20 -> Combinación inválida', () => {
  const splits = [
    { method: 'USDT_BINANCE', amountInOriginalCurrency: 20, exchangeRateUsed: 1, amountInUsd: 20 },
  ];
  const res = calculatePaymentBreakdown(18, splits);
  assert.equal(res.isValidCombination, false);
  assert.equal(res.changeUsd, 0);
  assert.equal(res.remainingUsd, 0);
  assert.ok(res.errorMessage.includes('superan el total requerido'));
});

test('Ejemplo 6: Venta $18, Efectivo $10, Electrónico $5 -> Pendiente $3', () => {
  const splits = [
    { method: 'CASH_VES', amountInOriginalCurrency: 500, exchangeRateUsed: 50, amountInUsd: 10 },
    { method: 'PAGO_MOVIL', amountInOriginalCurrency: 250, exchangeRateUsed: 50, amountInUsd: 5 },
  ];
  const res = calculatePaymentBreakdown(18, splits);
  assert.equal(res.isFullyPaid, false);
  assert.equal(res.isValidCombination, true);
  assert.equal(res.remainingUsd, 3);
  assert.equal(res.changeUsd, 0);
  assert.equal(res.totalUsdPaid, 15);
});

test('Valores pequeños y precisión de redondeo', () => {
  const splits = [
    { method: 'CASH_USD', amountInOriginalCurrency: 0.05, exchangeRateUsed: 1, amountInUsd: 0.05 },
    { method: 'CASH_USD', amountInOriginalCurrency: 0.05, exchangeRateUsed: 1, amountInUsd: 0.05 },
  ];
  const res = calculatePaymentBreakdown(0.09, splits);
  assert.equal(res.isFullyPaid, true);
  assert.equal(res.totalUsdPaid, 0.1);
  assert.equal(res.changeUsd, 0.01);
});

test('Fase 3.23 (domain): catálogo de 7 funcionalidades, serialización booleana y preservación de claves desconocidas', () => {
  assert.deepEqual(CANONICAL_PLAN_FEATURE_KEYS, [
    'sales',
    'inventory',
    'cash_register',
    'exchange_rates',
    'customers',
    'team',
    'suppliers',
  ]);
  assert.equal(PLAN_FEATURE_CATALOG.length, 7);

  const parsed = parsePlanFeaturesFromFormEntries([
    ['feature_sales', 'true'],
    ['feature_inventory', 'on'],
    ['feature_cash_register', 'true'],
    ['feature_exchange_rates', 'true'],
    ['feature_customers', 'true'],
  ]);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.data, POS_BASIC_PLAN_FEATURES);
  for (const key of CANONICAL_PLAN_FEATURE_KEYS) {
    assert.equal(typeof parsed.data[key], 'boolean');
  }

  // Preserva claves desconocidas preexistentes sin dejar que sustituyan las canónicas
  const merged = mergeCanonicalPlanFeatures(
    { legacy_flag: 'keep', sales: 'string_override_attempt', suppliers: true },
    POS_BASIC_PLAN_FEATURES
  );
  assert.deepEqual(merged, {
    legacy_flag: 'keep',
    ...POS_BASIC_PLAN_FEATURES,
  });

  // Rechaza JSON manual o claves no reconocidas
  assert.equal(parsePlanFeaturesFromFormEntries([['features', '{}']]).ok, false);
  assert.equal(parsePlanFeaturesFromFormEntries([['feature_extra', 'true']]).ok, false);
  assert.equal(parsePlanFeaturesFromFormEntries([['feature_sales', '1']]).ok, false);

  // Advertencias de configuración
  assert.equal(computePlanConfigurationWarnings(ALL_ENABLED_PLAN_FEATURES, 5).length, 0);
  assert.equal(computePlanConfigurationWarnings(POS_BASIC_PLAN_FEATURES, 3).length, 1);
  assert.equal(
    computePlanConfigurationWarnings(
      extractCanonicalPlanFeatures({ sales: false, inventory: true }),
      1
    ).length,
    1
  );
});

test('Fase 3.23 (domain): validación de periodos, monedas USD/USDT/EUR/VES, precios y planes activos', () => {
  const validPlanId = '11111111-1111-4111-8111-111111111111';

  for (const period of BILLING_PERIOD_VALUES) {
    for (const currency of SUPPORTED_BILLING_CURRENCIES) {
      for (const price of ['0', '0.00', 30, '29.99']) {
        const result = validateCreateBillingOptionInput({
          planId: validPlanId,
          billingPeriod: period,
          currencyCode: currency,
          priceAmount: price,
        });
        assert.equal(result.ok, true);
      }
    }
  }

  // Rechaza "Mensual", monedas no soportadas, negativos y >2 decimales
  assert.equal(
    validateCreateBillingOptionInput({
      planId: validPlanId,
      billingPeriod: 'Mensual',
      currencyCode: 'USDT',
      priceAmount: 30,
    }).ok,
    false
  );
  assert.equal(
    validateCreateBillingOptionInput({
      planId: validPlanId,
      billingPeriod: 'monthly',
      currencyCode: 'DOGE',
      priceAmount: 30,
    }).ok,
    false
  );
  assert.equal(
    validateCreateBillingOptionInput({
      planId: validPlanId,
      billingPeriod: 'monthly',
      currencyCode: 'USDT',
      priceAmount: -1,
    }).ok,
    false
  );
  assert.equal(
    validateCreateBillingOptionInput({
      planId: validPlanId,
      billingPeriod: 'monthly',
      currencyCode: 'USDT',
      priceAmount: '30.999',
    }).ok,
    false
  );

  // Filtrado de planes activos y periodos existentes
  const activeOnly = getActiveSelectablePlans([
    { id: validPlanId, is_active: true },
    { id: '22222222-2222-4222-8222-222222222222', is_active: false },
  ]);
  assert.equal(activeOnly.length, 1);
  assert.equal(activeOnly[0].id, validPlanId);

  const periods = getRegisteredPeriodsForPlan(validPlanId, [
    { plan_id: validPlanId, billing_period: 'monthly' },
    { plan_id: validPlanId, billing_period: 'annual' },
  ]);
  assert.equal(periods.has('monthly'), true);
  assert.equal(periods.has('annual'), true);
  assert.equal(periods.has('quarterly'), false);
});

test('Tarjeta (domain): CARD se clasifica como electrónico, no genera vuelto y opera en pagos mixtos', () => {
  assert.equal(isCashPaymentMethod('CARD'), false);

  // Pago completo con tarjeta exacta
  const exactCard = calculatePaymentBreakdown(25, [
    { method: 'CARD', amountInOriginalCurrency: 25, exchangeRateUsed: 1, amountInUsd: 25 },
  ]);
  assert.equal(exactCard.isValidCombination, true);
  assert.equal(exactCard.isFullyPaid, true);
  assert.equal(exactCard.totalCashUsd, 0);
  assert.equal(exactCard.totalElectronicUsd, 25);
  assert.equal(exactCard.changeUsd, 0);

  // Pago con tarjeta mayor al total -> inválido (sin vuelto)
  const excessCard = calculatePaymentBreakdown(25, [
    { method: 'CARD', amountInOriginalCurrency: 30, exchangeRateUsed: 1, amountInUsd: 30 },
  ]);
  assert.equal(excessCard.isValidCombination, false);
  assert.equal(excessCard.changeUsd, 0);

  // Pago mixto tarjeta + efectivo -> vuelto solo desde efectivo
  const mixed = calculatePaymentBreakdown(25, [
    { method: 'CARD', amountInOriginalCurrency: 500, exchangeRateUsed: 50, amountInUsd: 10 },
    { method: 'CASH_USD', amountInOriginalCurrency: 20, exchangeRateUsed: 1, amountInUsd: 20 },
  ]);
  assert.equal(mixed.isValidCombination, true);
  assert.equal(mixed.isFullyPaid, true);
  assert.equal(mixed.totalElectronicUsd, 10);
  assert.equal(mixed.totalCashUsd, 20);
  assert.equal(mixed.changeUsd, 5);
});

test('Suscripciones (domain): validación de modalidad scheduled/immediate, sustitución sin acumulación y previsualización de fechas', () => {
  assert.deepEqual(SUBSCRIPTION_REPLACEMENT_MODES, ['scheduled', 'immediate']);

  assert.deepEqual(parseSubscriptionReplacementMode('scheduled'), { ok: true, value: 'scheduled' });
  assert.deepEqual(parseSubscriptionReplacementMode(' IMMEDIATE '), { ok: true, value: 'immediate' });

  for (const invalid of ['', 'instant', 'now', 'delayed', null, undefined, 123]) {
    const res = parseSubscriptionReplacementMode(invalid);
    assert.equal(res.ok, false);
  }

  const now = new Date('2026-04-15T12:00:00.000Z');
  const activeSub = {
    id: 'sub-active',
    status: 'active',
    is_current: false,
    starts_at: '2026-04-01T12:00:00.000Z',
    expires_at: '2026-05-01T12:00:00.000Z',
    created_at: '2026-04-01T12:00:00.000Z',
  };
  const pendingSub = {
    id: 'sub-pending',
    status: 'pending',
    is_current: true,
    starts_at: '2026-05-01T12:00:00.000Z',
    expires_at: '2026-06-01T12:00:00.000Z',
    created_at: '2026-04-10T12:00:00.000Z',
  };
  const oldCancelled = {
    id: 'sub-old',
    status: 'cancelled',
    is_current: false,
    starts_at: '2026-02-01T12:00:00.000Z',
    expires_at: '2026-03-01T12:00:00.000Z',
    created_at: '2026-02-01T12:00:00.000Z',
  };

  const overview = resolveTenantSubscriptionOverview([pendingSub, activeSub, oldCancelled], now);
  assert.equal(overview.current?.id, 'sub-pending');
  assert.equal(overview.effective?.id, 'sub-active');
  assert.equal(overview.pendingChange?.id, 'sub-pending');
  assert.deepEqual(overview.history.map((s) => s.id), ['sub-old']);

  // Programar cuando ya existe cambio pendiente: sustituye usando effective.expires_at (01/05), NO 01/06
  const scheduledReplace = estimateSubscriptionChangePreview({
    effective: overview.effective,
    pendingChange: overview.pendingChange,
    durationMonths: 3,
    mode: 'scheduled',
    now,
  });
  assert.equal(scheduledReplace.isDeferred, true);
  assert.equal(scheduledReplace.replacesPending, true);
  assert.equal(scheduledReplace.interruptsActive, false);
  assert.equal(scheduledReplace.startsAt.toISOString(), '2026-05-01T12:00:00.000Z');
  assert.equal(scheduledReplace.expiresAt.toISOString(), '2026-08-01T12:00:00.000Z');

  // Aplicar inmediatamente: inicia hoy (15/04), interrumpe período activo y reemplaza pendiente
  const immediateReplace = estimateSubscriptionChangePreview({
    effective: overview.effective,
    pendingChange: overview.pendingChange,
    durationMonths: 1,
    mode: 'immediate',
    now,
  });
  assert.equal(immediateReplace.isDeferred, false);
  assert.equal(immediateReplace.replacesPending, true);
  assert.equal(immediateReplace.interruptsActive, true);
  assert.equal(immediateReplace.startsAt.toISOString(), '2026-04-15T12:00:00.000Z');
  assert.equal(immediateReplace.expiresAt.toISOString(), '2026-05-15T12:00:00.000Z');

  // Clamping de fin de mes (31 ene + 1 mes -> 28 feb en año no bisiesto)
  assert.equal(
    addCalendarMonths(new Date('2026-01-31T10:00:00.000Z'), 1).toISOString(),
    '2026-02-28T10:00:00.000Z'
  );

  // Etiquetas de estado en español
  assert.equal(formatSubscriptionStatusLabel('active'), 'Activa');
  assert.equal(formatSubscriptionStatusLabel('pending'), 'Programada');
  assert.equal(formatSubscriptionStatusLabel('suspended'), 'Suspendida');
  assert.equal(formatSubscriptionStatusLabel('cancelled'), 'Cancelada');
});

test('Generalización catálogo (domain): DEFAULT_PRODUCT_UNIT, unidades sugeridas, personalizadas y comparación case-insensitive', () => {
  assert.equal(DEFAULT_PRODUCT_UNIT, 'UND');
  assert.equal(PRODUCT_UNIT_MAX_LENGTH, 24);
  assert.equal(SUGGESTED_PRODUCT_UNIT_GROUPS.length, 4);
  assert.deepEqual(
    SUGGESTED_PRODUCT_UNIT_GROUPS.map((g) => g.label),
    ['Conteo', 'Peso', 'Volumen', 'Longitud']
  );

  // Todas las unidades sugeridas especificadas existen
  const codes = SUGGESTED_PRODUCT_UNITS.map((u) => u.code);
  for (const expected of ['UND', 'PZA', 'CAJA', 'PAQ', 'PAR', 'KIT', 'DOC', 'KG', 'G', 'LT', 'ML', 'MT']) {
    assert.ok(codes.includes(expected), `Falta unidad sugerida ${expected}`);
  }

  // Normalización y comparación insensible a mayúsculas/espacios
  assert.equal(normalizeProductUnit('  paq   grande  '), 'paq grande');
  assert.equal(areProductUnitsEqual('und', 'UND'), true);
  assert.equal(areProductUnitsEqual(' Kg ', 'KG'), true);
  assert.equal(areProductUnitsEqual('rollo', 'ROLLO'), true);
  assert.equal(areProductUnitsEqual('KG', 'UND'), false);
  assert.equal(findSuggestedProductUnit('und')?.code, 'UND');
  assert.equal(findSuggestedProductUnit('kg')?.suggestedDecimals, 3);
  assert.equal(findSuggestedProductUnit('rollo'), null);

  // Validación: default UND, personalizadas válidas, y rechazo de longitud > 24 o vacía sin fallback
  assert.deepEqual(validateProductUnit('', { fallbackToDefault: true }), { ok: true, unit: 'UND' });
  assert.equal(validateProductUnit('', { fallbackToDefault: false }).ok, false);
  assert.deepEqual(validateProductUnit('  rollo  ', { fallbackToDefault: false }), {
    ok: true,
    unit: 'rollo',
  });
  assert.deepEqual(validateProductUnit('und', { fallbackToDefault: false }), {
    ok: true,
    unit: 'und',
  });
  assert.equal(validateProductUnit('a'.repeat(24)).ok, true);
  assert.equal(validateProductUnit('a'.repeat(25)).ok, false);
});

test('Selector de unidad: catálogo, personalizadas, históricas y precisión decimal', () => {
  assert.equal(getProductUnitSelectorValue('kg'), 'KG');
  assert.equal(selectProductUnitOption('PZA', 'UND'), 'PZA');

  assert.equal(getProductUnitSelectorValue('Rollo'), CUSTOM_PRODUCT_UNIT_OPTION);
  assert.equal(selectProductUnitOption(CUSTOM_PRODUCT_UNIT_OPTION, 'KG'), '');
  assert.equal(selectProductUnitOption(CUSTOM_PRODUCT_UNIT_OPTION, 'Rollo'), 'Rollo');
  assert.equal(selectProductUnitOption('CAJA', 'Rollo'), 'CAJA');

  // Las unidades históricas no estándar se conservan al editar; los decimales
  // siguen siendo los almacenados cuando el usuario ya los definió.
  assert.equal(selectProductUnitOption(CUSTOM_PRODUCT_UNIT_OPTION, '  saco grande  '), '  saco grande  ');
  assert.equal(resolveUnitChangeDecimals('2', 3, true), '2');
  assert.equal(resolveUnitChangeDecimals('0', 3, false), '3');
  assert.equal(validateQuantityDecimals(2).ok, true);
});

test('Generalización catálogo (domain): precisión 0-4, validación de stock, steppers exactos y homogeneidad de unidades', () => {
  // Validación de quantity_decimals (0..4)
  for (const d of [0, 1, 2, 3, 4]) {
    assert.deepEqual(validateQuantityDecimals(d), { ok: true, decimals: d });
  }
  assert.equal(validateQuantityDecimals(-1).ok, false);
  assert.equal(validateQuantityDecimals(5).ok, false);
  assert.equal(validateQuantityDecimals(1.5).ok, false);

  // Conteo de decimales y validación de precisión
  assert.equal(countQuantityDecimals('10'), 0);
  assert.equal(countQuantityDecimals('1.50'), 1);
  assert.equal(countQuantityDecimals('0.375'), 3);
  assert.equal(countQuantityDecimals('0.0001'), 4);
  assert.equal(validateQuantityPrecision('2', 0).ok, true);
  assert.equal(validateQuantityPrecision('2.5', 0).ok, false);
  assert.equal(validateQuantityPrecision('1.25', 2).ok, true);
  assert.equal(validateQuantityPrecision('1.255', 2).ok, false);
  assert.equal(validateQuantityPrecision('0', 0, { allowZero: true }).ok, true);
  assert.equal(validateQuantityPrecision('0', 0, { allowZero: false }).ok, false);

  // Compatibilidad de stock existente al reducir decimales
  assert.equal(canStockFitDecimals(10, 0), true);
  assert.equal(canStockFitDecimals(1.5, 0), false);
  assert.equal(canStockFitDecimals(1.5, 1), true);
  assert.equal(canStockFitDecimals(1.25, 1), false);
  assert.equal(canStockFitDecimals(1.25, 2), true);

  // Steppers exactos por precisión (sin error de punto flotante)
  assert.equal(getQuantityStep(0), 1);
  assert.equal(getQuantityStep(1), 0.1);
  assert.equal(getQuantityStep(2), 0.01);
  assert.equal(getQuantityStep(3), 0.001);
  assert.equal(getQuantityStep(4), 0.0001);
  assert.equal(getQuantityInputStep(0), '1');
  assert.equal(getQuantityInputStep(1), '0.1');
  assert.equal(getQuantityInputStep(2), '0.01');
  assert.equal(getQuantityInputStep(3), '0.001');
  assert.equal(getQuantityInputStep(4), '0.0001');

  assert.equal(stepQuantityByPrecision('1', 1, 0), '2');
  assert.equal(stepQuantityByPrecision('0.1', 1, 1), '0.2');
  assert.equal(stepQuantityByPrecision('0.2', 1, 1), '0.3');
  assert.equal(stepQuantityByPrecision('1', -1, 2), '0.99');
  assert.equal(stepQuantityByPrecision('0.001', 1, 3), '0.002');
  assert.equal(stepQuantityByPrecision('0.0001', 1, 4), '0.0002');
  assert.equal(stepQuantityByPrecision('0.1', -1, 1), '0');

  // Homogeneidad de unidades (insensible a mayúsculas)
  assert.equal(hasHomogeneousUnits(['UND', 'und', ' Und ']), true);
  assert.equal(hasHomogeneousUnits(['KG']), true);
  assert.equal(hasHomogeneousUnits(['UND', 'KG']), false);
  assert.equal(hasHomogeneousUnits(['rollo', 'CAJA']), false);
  assert.equal(hasHomogeneousUnits([]), true);

  // Formato regional limpio
  assert.equal(formatProductQuantityValue(5, 0), '5');
  assert.match(formatProductQuantityValue(1.375, 3), /1[.,]375/);
});
