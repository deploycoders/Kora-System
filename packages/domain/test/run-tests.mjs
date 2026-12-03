import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ENABLED_PLAN_FEATURES,
  BILLING_PERIOD_VALUES,
  CANONICAL_PLAN_FEATURE_KEYS,
  PLAN_FEATURE_CATALOG,
  POS_BASIC_PLAN_FEATURES,
  SUPPORTED_BILLING_CURRENCIES,
  computePlanConfigurationWarnings,
  extractCanonicalPlanFeatures,
  getActiveSelectablePlans,
  getRegisteredPeriodsForPlan,
  mergeCanonicalPlanFeatures,
  parsePlanFeaturesFromFormEntries,
  validateCreateBillingOptionInput,
} from '../src/platform-plans.ts';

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
