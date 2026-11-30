import { roundMoney } from './money';

export interface MethodBalanceItem {
  method: string;
  currency: string;
  declaredAmount: number;
  expectedAmount: number;
  rateToUsd: number;
}

export interface ArqueoResult {
  totalExpectedUsd: number;
  totalDeclaredUsd: number;
  discrepancyUsd: number;
  status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
}

/**
 * Calcula el arqueo de caja comparando valores declarados vs esperados del sistema.
 */
export function calculateCashClosure(balances: MethodBalanceItem[]): ArqueoResult {
  let totalExpectedUsd = 0;
  let totalDeclaredUsd = 0;

  for (const item of balances) {
    const rate = item.rateToUsd > 0 ? item.rateToUsd : 1;
    const declaredInUsd = item.currency === 'USD' ? item.declaredAmount : item.declaredAmount / rate;
    const expectedInUsd = item.currency === 'USD' ? item.expectedAmount : item.expectedAmount / rate;

    totalDeclaredUsd += declaredInUsd;
    totalExpectedUsd += expectedInUsd;
  }

  totalExpectedUsd = roundMoney(totalExpectedUsd);
  totalDeclaredUsd = roundMoney(totalDeclaredUsd);
  const discrepancyUsd = roundMoney(totalDeclaredUsd - totalExpectedUsd);

  let status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' = 'BALANCED';
  if (discrepancyUsd > 0) {
    status = 'SURPLUS';
  } else if (discrepancyUsd < 0) {
    status = 'SHORTAGE';
  }

  return {
    totalExpectedUsd,
    totalDeclaredUsd,
    discrepancyUsd,
    status,
  };
}
