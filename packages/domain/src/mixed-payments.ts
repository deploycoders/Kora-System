import { z } from 'zod';
import { convertToUsd, roundMoney } from './money';

export const CanonicalSqlPaymentMethodSchema = z.enum([
  'cash_usd',
  'cash_bs',
  'pago_movil',
  'transfer_bs',
  'usdt',
  'card',
]);
export type CanonicalSqlPaymentMethod = z.infer<typeof CanonicalSqlPaymentMethodSchema>;

export const CanonicalSqlPaymentCurrencySchema = z.enum(['USD', 'BS', 'USDT']);
export type CanonicalSqlPaymentCurrency = z.infer<typeof CanonicalSqlPaymentCurrencySchema>;

/**
 * Monedas válidas por método de pago canónico en PostgreSQL.
 * `card` admite de forma independiente `BS` o `USD` (sin duplicar el método).
 */
export const CANONICAL_PAYMENT_METHOD_ALLOWED_CURRENCIES: Record<
  CanonicalSqlPaymentMethod,
  readonly CanonicalSqlPaymentCurrency[]
> = {
  cash_usd: ['USD'],
  cash_bs: ['BS'],
  pago_movil: ['BS'],
  transfer_bs: ['BS'],
  usdt: ['USDT'],
  card: ['BS', 'USD'],
};

/**
 * Moneda predeterminada por método de pago canónico.
 */
export const CANONICAL_PAYMENT_METHOD_CURRENCY: Record<
  CanonicalSqlPaymentMethod,
  CanonicalSqlPaymentCurrency
> = {
  cash_usd: 'USD',
  cash_bs: 'BS',
  pago_movil: 'BS',
  transfer_bs: 'BS',
  usdt: 'USDT',
  card: 'BS',
};

export function isAllowedCanonicalPaymentCurrency(
  method: CanonicalSqlPaymentMethod,
  currency: CanonicalSqlPaymentCurrency
): boolean {
  const allowed = CANONICAL_PAYMENT_METHOD_ALLOWED_CURRENCIES[method];
  return Boolean(allowed && allowed.includes(currency));
}

const SQL_TO_DOMAIN_PAYMENT_METHOD: Record<CanonicalSqlPaymentMethod, PaymentMethod> = {
  cash_usd: 'CASH_USD',
  cash_bs: 'CASH_VES',
  pago_movil: 'PAGO_MOVIL',
  transfer_bs: 'TRANSFER_VES',
  usdt: 'USDT_BINANCE',
  card: 'CARD',
};

export interface CanonicalPaymentLineInput {
  method: CanonicalSqlPaymentMethod;
  currency: CanonicalSqlPaymentCurrency;
  amountOriginal: number;
  exchangeRateUsed?: number;
  referenceCode?: string | null;
}

export interface CanonicalPaymentReconciliationResult extends PaymentCalculationResult {
  lastCashUsd: number;
  changeCurrency: CanonicalSqlPaymentCurrency | null;
  changeAmountOriginal: number;
  isLastCashSufficient: boolean;
}

export const CashPaymentMethodSchema = z.enum(['CASH_USD', 'CASH_VES']);
export type CashPaymentMethod = z.infer<typeof CashPaymentMethodSchema>;

export const ElectronicPaymentMethodSchema = z.enum([
  'PAGO_MOVIL',
  'TRANSFER_VES',
  'USDT_BINANCE',
  'CARD',
]);
export type ElectronicPaymentMethod = z.infer<typeof ElectronicPaymentMethodSchema>;

export const PaymentMethodSchema = z.enum([
  'CASH_USD',
  'CASH_VES',
  'PAGO_MOVIL',
  'TRANSFER_VES',
  'USDT_BINANCE',
  'CARD',
]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const PaymentSplitItemSchema = z.object({
  method: PaymentMethodSchema,
  amountInOriginalCurrency: z.number().nonnegative(),
  exchangeRateUsed: z.number().positive(), // 1.0 para USD
  amountInUsd: z.number().nonnegative(),
  reference: z.string().optional(),
});
export type PaymentSplitItem = z.infer<typeof PaymentSplitItemSchema>;

export interface PaymentCalculationResult {
  totalUsdRequired: number;
  totalUsdPaid: number;
  remainingUsd: number;
  changeUsd: number;
  isFullyPaid: boolean;
  isValidCombination: boolean;
  totalCashUsd: number;
  totalElectronicUsd: number;
  errorMessage?: string;
}

/**
 * Función auxiliar para verificar si un método de pago es en efectivo
 */
export function isCashPaymentMethod(method: PaymentMethod): boolean {
  return method === 'CASH_USD' || method === 'CASH_VES';
}

/**
 * Calcula el balance total de un pago mixto comparándolo contra el total requerido en USD.
 *
 * Reglas de negocio:
 * 1. Solo se genera cambio a partir de dinero recibido en efectivo (CASH_USD o CASH_VES).
 * 2. Nunca se genera cambio por excedentes de pagos electrónicos (PAGO_MOVIL, TRANSFER_VES, USDT_BINANCE).
 * 3. Si los pagos electrónicos por sí solos superan el total de la venta, la combinación es inválida (isValidCombination: false).
 * 4. Si la combinación es válida y hay efectivo, el cambio corresponde al excedente cubierto por dicho efectivo.
 */
export function calculatePaymentBreakdown(
  totalUsdRequired: number,
  splits: PaymentSplitItem[]
): PaymentCalculationResult {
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

  // Los pagos electrónicos cubren hasta su valor exacto (totalElectronicUsd <= roundedTotalRequired)
  const remainingAfterElectronic = roundMoney(roundedTotalRequired - totalElectronicUsd);

  if (totalCashUsd >= remainingAfterElectronic) {
    // Venta completamente cubierta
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
    // Aún queda importe pendiente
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

/**
 * Reconcilia pagos en el contrato SQL canónico de PostgreSQL (`create_delivery_note`)
 * reutilizando `calculatePaymentBreakdown` y añadiendo la regla exacta de vuelto en
 * efectivo de PostgreSQL (el último pago en efectivo debe cubrir el cambio en su
 * misma moneda y producir un importe físico > 0).
 */
export function reconcileCanonicalPayments(
  totalUsdRequired: number,
  payments: CanonicalPaymentLineInput[]
): CanonicalPaymentReconciliationResult {
  const splits: PaymentSplitItem[] = [];
  let lastCashUsd = 0;
  let lastCashCurrency: CanonicalSqlPaymentCurrency | null = null;
  let lastCashRate: number | null = null;

  for (const payment of payments) {
    if (!isAllowedCanonicalPaymentCurrency(payment.method, payment.currency)) {
      throw new Error('La moneda no corresponde al método de pago seleccionado');
    }
    if (!Number.isFinite(payment.amountOriginal) || payment.amountOriginal <= 0) {
      throw new Error('El monto de cada pago debe ser un número positivo');
    }

    const isUsdLike = payment.currency === 'USD' || payment.currency === 'USDT';
    const rateUsed =
      payment.exchangeRateUsed !== undefined
        ? payment.exchangeRateUsed
        : isUsdLike
          ? 1
          : Number.NaN;

    if (!Number.isFinite(rateUsed) || rateUsed <= 0) {
      throw new Error('La tasa del pago debe ser un número positivo');
    }

    const amountInUsd = isUsdLike
      ? roundMoney(payment.amountOriginal)
      : convertToUsd(payment.amountOriginal, rateUsed);

    if (!Number.isFinite(amountInUsd) || amountInUsd <= 0) {
      throw new Error('El equivalente en USD del pago debe ser mayor a cero');
    }

    const domainMethod = SQL_TO_DOMAIN_PAYMENT_METHOD[payment.method];
    splits.push({
      method: domainMethod,
      amountInOriginalCurrency: payment.amountOriginal,
      exchangeRateUsed: rateUsed,
      amountInUsd,
      reference: payment.referenceCode ?? undefined,
    });

    if (isCashPaymentMethod(domainMethod)) {
      lastCashUsd = amountInUsd;
      lastCashCurrency = payment.currency;
      lastCashRate = rateUsed;
    }
  }

  const breakdown = calculatePaymentBreakdown(totalUsdRequired, splits);

  if (!breakdown.isValidCombination || !breakdown.isFullyPaid) {
    return {
      ...breakdown,
      lastCashUsd,
      changeCurrency: null,
      changeAmountOriginal: 0,
      isLastCashSufficient: false,
    };
  }

  if (breakdown.changeUsd > 0) {
    if (
      breakdown.totalCashUsd < breakdown.changeUsd ||
      lastCashUsd < breakdown.changeUsd ||
      !lastCashCurrency ||
      !lastCashRate
    ) {
      return {
        ...breakdown,
        isValidCombination: false,
        lastCashUsd,
        changeCurrency: null,
        changeAmountOriginal: 0,
        isLastCashSufficient: false,
        errorMessage:
          'El último pago en efectivo no es suficiente para entregar el cambio en su misma moneda',
      };
    }

    const changeAmountOriginal =
      lastCashCurrency === 'USD'
        ? breakdown.changeUsd
        : roundMoney(breakdown.changeUsd * lastCashRate);

    if (changeAmountOriginal <= 0) {
      return {
        ...breakdown,
        isValidCombination: false,
        lastCashUsd,
        changeCurrency: null,
        changeAmountOriginal: 0,
        isLastCashSufficient: false,
        errorMessage: 'El importe físico del cambio debe ser mayor a cero',
      };
    }

    return {
      ...breakdown,
      lastCashUsd,
      changeCurrency: lastCashCurrency,
      changeAmountOriginal,
      isLastCashSufficient: true,
    };
  }

  return {
    ...breakdown,
    lastCashUsd,
    changeCurrency: null,
    changeAmountOriginal: 0,
    isLastCashSufficient: true,
  };
}
