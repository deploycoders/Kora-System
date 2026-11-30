import { z } from 'zod';

export const CurrencySchema = z.enum(['USD', 'VES', 'EUR', 'USDT']);
export type Currency = z.infer<typeof CurrencySchema>;

export interface RateConfig {
  currency: Currency;
  rateToUsd: number; // e.g. 1 USD = 50 VES, rateToUsd = 50
}

/**
 * Redondeo financiero estándar a 2 decimales
 */
export function roundMoney(amount: number, decimals: number = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

/**
 * Conversión de USD a moneda de destino según la tasa
 */
export function convertFromUsd(amountUsd: number, rate: number): number {
  return roundMoney(amountUsd * rate);
}

/**
 * Conversión de moneda extranjera/local a USD equivalente
 */
export function convertToUsd(amountInCurrency: number, rate: number): number {
  if (rate <= 0) {
    throw new Error('La tasa de cambio debe ser mayor a 0');
  }
  return roundMoney(amountInCurrency / rate);
}
