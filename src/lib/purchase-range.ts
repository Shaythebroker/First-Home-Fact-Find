import { calculate, capacityBand } from "./capacity.ts";
import { priceAtFivePercent, priceBreakdownWithScheme, type StateCode } from "./funding.ts";

/** One calculation shared by the displayed result and server-side webhook mapping. */
export function calculatePurchaseRange(input: {
  income: number;
  partner: number;
  deposit: number;
  cards: number;
  repayments: number;
  hecs1: boolean;
  hecs2: boolean;
  dependents: number;
  state: StateCode;
  schemeFive: boolean;
}) {
  const {
    income,
    partner,
    deposit,
    cards,
    repayments,
    hecs1,
    hecs2,
    dependents,
    state,
    schemeFive,
  } = input;
  const couple = partner > 0;
  const result = calculate({
    income1: income,
    income2: couple ? partner : 0,
    dependents,
    household: couple ? "couple" : "single",
    livingExpenses: 0,
    otherRepayments: repayments,
    cardLimits: cards,
    hecs1,
    hecs2,
    proposedRate: 6.75,
    termYears: 30,
  });
  const { low, high } = capacityBand(result.maxLoan);
  const fundedLower = priceBreakdownWithScheme(low + deposit, deposit, state, schemeFive);
  const fundedUpper = priceBreakdownWithScheme(high + deposit, deposit, state, schemeFive);
  const fiveLower = priceAtFivePercent(low, state);
  const fiveUpper = priceAtFivePercent(high, state);
  const gapLow = Math.max(0, Math.round(fiveLower.price * 0.05) - deposit);
  const gapHigh = Math.max(0, Math.round(fiveUpper.price * 0.05) - deposit);
  const assumesFive = schemeFive && gapHigh > 0;
  return {
    low,
    high,
    lower: assumesFive ? fiveLower : fundedLower,
    upper: assumesFive ? fiveUpper : fundedUpper,
    gapLow,
    gapHigh,
    assumesFive,
    schemeBlocked: !assumesFive && (fundedLower.schemeBlocked || fundedUpper.schemeBlocked),
  };
}
