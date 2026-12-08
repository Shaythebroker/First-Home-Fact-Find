import { hemMonthly } from "@/lib/hem";

export type Household = "single" | "couple";

export type CapacityInput = {
  income1: number;
  income2: number;
  variable1?: number;
  variable2?: number;
  dependents: number;
  household: Household;
  livingExpenses: number;
  otherRepayments: number;
  cardLimits: number;
  hecs1: boolean;
  hecs2: boolean;
  proposedRate: number;
  termYears: number;
};

export type LimitKind = "serviceability" | "dti" | "both";

export type CapacityResult = {
  gross: number;
  baseGross: number;
  variablePay: number;
  shadedPay: number;
  netMonthly: number;
  hemFloor: number;
  declaredExpenses: number;
  assessedExpenses: number;
  hemOverrode: boolean;
  cardAssessMonthly: number;
  hecsMonthly: number;
  hecsApplied: boolean;
  otherRepayments: number;
  surplus: number;
  proposedRate: number;
  buffer: number;
  floorRate: number;
  bufferedRate: number;
  assessmentRate: number;
  floorApplied: boolean;
  termYears: number;
  maxLoanService: number;
  dtiCap: number;
  maxLoan: number;
  limit: LimitKind;
  limitLabel: string;
  repaymentProposed: number;
  repaymentStressed: number;
};

const CARD_MONTHLY_FRACTION = 0.038;
const DTI_MULTIPLE = 6;
const APRA_BUFFER = 3;
const ASSESSMENT_FLOOR = 5.5;
/** Overtime, bonus and commission are reduced by 20% before they are counted. */
const VARIABLE_KEEP = 0.8;

const HELP_NIL_TO = 69528;
const HELP_BAND_TO = 129717;
const HELP_TOP_FROM = 186050;

const MEDICARE_RATE = 0.02;
const MEDICARE_THRESHOLD = 28011;
const MEDICARE_SHADE = 0.1;

function nonNeg(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

function dollars(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

function hemFloor(household: Household, dependents: number, income1: number, income2: number): number {
  const gross = household === "couple" ? income1 + income2 : income1;
  return hemMonthly(household === "couple" ? "couple" : "single", gross, dependents);
}

/** Loan that a monthly P&I repayment can support. */
function loanFromRepayment(repayment: number, annualPercent: number, years: number): number {
  if (repayment <= 0 || years <= 0) return 0;
  const r = annualPercent / 12 / 100;
  const n = years * 12;
  if (r === 0) return repayment * n;
  const growth = Math.pow(1 + r, n);
  if (!Number.isFinite(growth)) return repayment / r;
  return (repayment * (growth - 1)) / (r * growth);
}

/** Monthly P&I repayment on a principal. */
function repaymentForLoan(principal: number, annualPercent: number, years: number): number {
  if (principal <= 0 || years <= 0) return 0;
  const r = annualPercent / 12 / 100;
  const n = years * 12;
  if (r === 0) return principal / n;
  const growth = Math.pow(1 + r, n);
  if (!Number.isFinite(growth)) return principal * r;
  return (principal * r * growth) / (growth - 1);
}

export type RepaymentPoint = { month: number; principal: number; owing: number };

/** Remaining principal, and total repayments still to be made, across the term. */
export function repaymentSeries(principal: number, annualPercent: number, years: number): RepaymentPoint[] {
  if (principal <= 0 || years <= 0) return [];
  const r = annualPercent / 12 / 100;
  const n = Math.round(years * 12);
  if (n <= 0) return [];
  const pmt = repaymentForLoan(principal, annualPercent, n / 12);
  const step = n > 480 ? Math.ceil(n / 360) : 1;
  const points: RepaymentPoint[] = [];
  for (let month = 0; month <= n; month += step) points.push(pointAt(principal, r, pmt, n, month));
  if (points[points.length - 1]?.month !== n) points.push(pointAt(principal, r, pmt, n, n));
  return points;
}

function pointAt(principal: number, r: number, pmt: number, n: number, month: number): RepaymentPoint {
  let balance = principal;
  if (month > 0) {
    if (r === 0) balance = principal - pmt * month;
    else {
      const growth = Math.pow(1 + r, month);
      balance = Number.isFinite(growth) ? principal * growth - (pmt * (growth - 1)) / r : 0;
    }
  }
  const remaining = Math.max(0, balance);
  const owing = Math.max(0, pmt * (n - month));
  return {
    month,
    principal: remaining < 1 ? 0 : remaining,
    owing: owing < 1 ? 0 : owing,
  };
}

function incomeTax2027(taxable: number): number {
  const income = nonNeg(taxable);
  if (income <= 18200) return 0;
  if (income <= 45000) return (income - 18200) * 0.15;
  if (income <= 135000) return 4020 + (income - 45000) * 0.3;
  if (income <= 190000) return 31020 + (income - 135000) * 0.37;
  return 51370 + (income - 190000) * 0.45;
}

/** Low income tax offset. Cuts out around $66,667. */
function lowIncomeOffset(taxable: number): number {
  const income = nonNeg(taxable);
  if (income <= 37500) return 700;
  if (income <= 45000) return 700 - (income - 37500) * 0.05;
  return Math.max(0, 325 - (income - 45000) * 0.015);
}

/** 2% Medicare levy, with the single low-income shade-in. */
function medicareLevy(taxable: number): number {
  const income = nonNeg(taxable);
  if (income <= MEDICARE_THRESHOLD) return 0;
  const full = income * MEDICARE_RATE;
  const shaded = (income - MEDICARE_THRESHOLD) * MEDICARE_SHADE;
  return Math.min(full, shaded);
}

function netAnnual(gross: number): number {
  const income = nonNeg(gross);
  if (income === 0) return 0;
  const tax = Math.max(0, incomeTax2027(income) - lowIncomeOffset(income));
  return Math.max(0, income - tax - medicareLevy(income));
}

/** Annual compulsory HELP repayment for 2026–27. Income is used as repayment income. */
function helpRepaymentAnnual(repaymentIncome: number): number {
  const income = nonNeg(repaymentIncome);
  if (income <= HELP_NIL_TO) return 0;
  if (income <= HELP_BAND_TO) return (income - HELP_NIL_TO) * 0.15;
  if (income <= HELP_TOP_FROM) return 9028.35 + (income - HELP_BAND_TO) * 0.17;
  return income * 0.1;
}

function limitLabel(limit: LimitKind): string {
  if (limit === "dti") return "Limited by 6× income";
  if (limit === "both") return "Limited by serviceability and 6× income";
  return "Limited by serviceability";
}

export function calculate(input: CapacityInput): CapacityResult {
  const base1 = nonNeg(input.income1);
  const base2 = nonNeg(input.income2);
  const variable1 = nonNeg(input.variable1 ?? 0);
  const variable2 = nonNeg(input.variable2 ?? 0);
  const shaded1 = variable1 * VARIABLE_KEEP;
  const shaded2 = variable2 * VARIABLE_KEEP;
  const income1 = base1 + shaded1;
  const income2 = base2 + shaded2;
  const gross = income1 + income2;
  const netMonthly = (netAnnual(income1) + netAnnual(income2)) / 12;
  const dependents = Math.min(10, Math.max(0, Math.round(nonNeg(input.dependents))));
  const household: Household = input.household === "couple" ? "couple" : "single";
  const floor = hemFloor(household, dependents, base1, base2);
  const declaredExpenses = nonNeg(input.livingExpenses);
  const assessedExpenses = Math.max(declaredExpenses, floor);
  const hemOverrode = floor > declaredExpenses;
  const otherRepayments = nonNeg(input.otherRepayments);
  const cardLimits = nonNeg(input.cardLimits);
  const cardAssessMonthly = cardLimits * CARD_MONTHLY_FRACTION;
  const hecsApplied = Boolean(input.hecs1) || Boolean(input.hecs2);
  const hecsAnnual =
    (input.hecs1 ? helpRepaymentAnnual(income1) : 0) + (input.hecs2 ? helpRepaymentAnnual(income2) : 0);
  const hecsMonthly = hecsAnnual / 12;
  const surplus = netMonthly - assessedExpenses - otherRepayments - cardAssessMonthly - hecsMonthly;

  const proposedRate = nonNeg(input.proposedRate);
  const buffer = APRA_BUFFER;
  const floorRate = ASSESSMENT_FLOOR;
  const bufferedRate = proposedRate + buffer;
  const assessmentRate = Math.max(bufferedRate, floorRate);
  const floorApplied = floorRate > bufferedRate;
  const termYears = nonNeg(input.termYears);

  const maxLoanService = dollars(surplus <= 0 ? 0 : loanFromRepayment(surplus, assessmentRate, termYears));
  const dtiCap = dollars(Math.max(0, DTI_MULTIPLE * gross - cardLimits));
  const maxLoan = Math.min(maxLoanService, dtiCap);
  const limit: LimitKind = maxLoanService === dtiCap ? "both" : maxLoanService < dtiCap ? "serviceability" : "dti";

  return {
    gross,
    baseGross: dollars(base1 + base2),
    variablePay: dollars(variable1 + variable2),
    shadedPay: dollars(shaded1 + shaded2),
    netMonthly: dollars(netMonthly),
    hemFloor: floor,
    declaredExpenses: dollars(declaredExpenses),
    assessedExpenses: dollars(assessedExpenses),
    hemOverrode,
    cardAssessMonthly: dollars(cardAssessMonthly),
    hecsMonthly: dollars(hecsMonthly),
    hecsApplied,
    otherRepayments: dollars(otherRepayments),
    surplus: dollars(surplus),
    proposedRate,
    buffer,
    floorRate,
    bufferedRate,
    assessmentRate,
    floorApplied,
    termYears,
    maxLoanService,
    dtiCap,
    maxLoan,
    limit,
    limitLabel: limitLabel(limit),
    repaymentProposed: dollars(repaymentForLoan(maxLoan, proposedRate, termYears)),
    repaymentStressed: dollars(repaymentForLoan(maxLoan, assessmentRate, termYears)),
  };
}

export function parseAmount(raw: string): number {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned || cleaned === ".") return 0;
  const n = Number(cleaned);
  return nonNeg(n);
}

export function sanitizeAmount(raw: string): string {
  const stripped = raw.replace(/[^\d.]/g, "");
  const dot = stripped.indexOf(".");
  if (dot === -1) return stripped.replace(/^0+(?=\d)/, "");
  const whole = stripped.slice(0, dot).replace(/^0+(?=\d)/, "");
  const frac = stripped.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${whole || "0"}.${frac}`;
}

export function sanitizeInteger(raw: string): string {
  return raw.replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
}

export function formatAud(value: number): string {
  const negative = value < 0;
  const body = Math.abs(Math.round(Number.isFinite(value) ? value : 0))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}$${body}`;
}

/** Top of the band is the calculated loan. The bottom is 5% under it, and no wider. */
export function capacityBand(maxLoan: number): { low: number; high: number } {
  const high = Math.max(0, Math.round(Number.isFinite(maxLoan) ? maxLoan : 0));
  return { low: Math.round(high * 0.95), high };
}

export function formatCapacityBand(maxLoan: number): string {
  const { low, high } = capacityBand(maxLoan);
  if (low === high) return formatAud(high);
  return `${formatAud(low)} – ${formatAud(high)}`;
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return "0.00%";
  return `${value.toFixed(2)}%`;
}
