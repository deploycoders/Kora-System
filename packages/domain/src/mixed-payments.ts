import { z } from 'zod';
import { roundMoney } from './money';

export const CashPaymentMethodSchema = z.enum(['CASH_USD', 'CASH_VES']);
export type CashPaymentMethod = z.infer<typeof CashPaymentMethodSchema>;

export const ElectronicPaymentMethodSchema = z.enum([
  'PAGO_MOVIL',
  'TRANSFER_VES',
  'USDT_BINANCE',
]);
export type ElectronicPaymentMethod = z.infer<typeof ElectronicPaymentMethodSchema>;

export const PaymentMethodSchema = z.enum([
  'CASH_USD',
  'CASH_VES',
  'PAGO_MOVIL',
  'TRANSFER_VES',
  'USDT_BINANCE',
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
