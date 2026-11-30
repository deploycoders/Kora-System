import test from 'node:test';
import assert from 'node:assert/strict';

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
