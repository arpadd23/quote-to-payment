import type { Amount, Amounts } from './types';

export type { Amounts };

/**
 * VAT rounded half up to a whole forint. Done in integers (net * percent is exact for any
 * realistic Amount) so that x.5 never lands on the wrong side through floating point.
 */
export function amountsFromNet(netAmount: Amount, vatPercent: number): Amounts {
  const vatAmount = Math.floor((netAmount * vatPercent + 50) / 100);
  return { netAmount, vatAmount, grossAmount: netAmount + vatAmount };
}

export function isWholePositiveAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}
