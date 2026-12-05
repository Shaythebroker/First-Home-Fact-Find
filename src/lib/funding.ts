export type StateCode = "NSW" | "VIC" | "QLD" | "WA" | "SA" | "TAS" | "ACT" | "NT";

export type PropertyKind = "existing" | "new" | "construction";

export type Scheme = "none" | "five" | "two";

export const STATES: { code: StateCode; label: string }[] = [
  { code: "NSW", label: "New South Wales" },
  { code: "VIC", label: "Victoria" },
  { code: "QLD", label: "Queensland" },
  { code: "WA", label: "Western Australia" },
  { code: "SA", label: "South Australia" },
  { code: "TAS", label: "Tasmania" },
  { code: "ACT", label: "Australian Capital Territory" },
  { code: "NT", label: "Northern Territory" },
];

/** Capital-city and major-regional caps for the 5% and 2% deposit schemes. */
const SCHEME_CAPS: Record<StateCode, number> = {
  NSW: 1_500_000,
  VIC: 950_000,
  QLD: 1_000_000,
  WA: 850_000,
  SA: 900_000,
  TAS: 700_000,
  ACT: 1_000_000,
  NT: 750_000,
};

export const CONVEYANCER_FEE = 2000;
export const INSPECTION_FEE = 700;

export type FundingInput = {
  capacity: number;
  price: number;
  state: StateCode;
  property: PropertyKind;
  scheme: Scheme;
};

export type FundingResult = {
  price: number;
  capacity: number;
  loan: number;
  deposit: number;
  lvr: number;
  schemeApplied: boolean;
  schemeBlocked: boolean;
  schemeCap: number;
  stampDuty: number;
  dutyNote: string;
  transferFee: number;
  mortgageFee: number;
  lmi: number;
  lmiNote: string;
  conveyancer: number;
  inspection: number;
  costs: number;
  fundsToComplete: number;
  grant: number;
  grantNote: string;
};

function money(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

function per100(amount: number, dollarsPerHundred: number): number {
  if (amount <= 0) return 0;
  return Math.ceil(amount / 100 - 1e-9) * dollarsPerHundred;
}

function nswDuty(value: number): number {
  if (value <= 18_000) return Math.max(20, per100(value, 1.25));
  if (value <= 38_000) return 225 + per100(value - 18_000, 1.5);
  if (value <= 103_000) return 525 + per100(value - 38_000, 1.75);
  if (value <= 387_000) return 1_662 + per100(value - 103_000, 3.5);
  if (value <= 1_290_000) return 11_602 + per100(value - 387_000, 4.5);
  if (value <= 3_870_000) return 52_237 + per100(value - 1_290_000, 5.5);
  return 194_137 + per100(value - 3_870_000, 7);
}

function vicDuty(value: number): number {
  if (value <= 25_000) return per100(value, 1.4);
  if (value <= 130_000) return 350 + per100(value - 25_000, 2.4);
  if (value <= 960_000) return 2_870 + per100(value - 130_000, 6);
  if (value <= 2_000_000) return value * 0.055;
  return 110_000 + per100(value - 2_000_000, 6.5);
}

function qldHome(value: number): number {
  if (value <= 350_000) return per100(value, 1);
  if (value <= 540_000) return 3_500 + per100(value - 350_000, 3.5);
  if (value <= 1_000_000) return 10_150 + per100(value - 540_000, 4.5);
  return 30_850 + per100(value - 1_000_000, 5.75);
}

function qldFirstHomeDeduction(value: number): number {
  if (value < 710_000) return 17_350;
  if (value >= 800_000) return 0;
  const steps = [15_615, 13_880, 12_145, 10_410, 8_675, 6_940, 5_205, 3_470, 1_735];
  const index = Math.min(steps.length - 1, Math.floor((value - 710_000) / 10_000));
  return steps[index];
}

function waDuty(value: number): number {
  if (value <= 120_000) return per100(value, 1.9);
  if (value <= 150_000) return 2_280 + per100(value - 120_000, 2.85);
  if (value <= 360_000) return 3_135 + per100(value - 150_000, 3.8);
  if (value <= 725_000) return 11_115 + per100(value - 360_000, 4.75);
  return 28_453 + per100(value - 725_000, 5.15);
}

function saDuty(value: number): number {
  if (value <= 12_000) return per100(value, 1);
  if (value <= 30_000) return 120 + per100(value - 12_000, 2);
  if (value <= 50_000) return 480 + per100(value - 30_000, 3);
  if (value <= 100_000) return 1_080 + per100(value - 50_000, 3.5);
  if (value <= 200_000) return 2_830 + per100(value - 100_000, 4);
  if (value <= 250_000) return 6_830 + per100(value - 200_000, 4.25);
  if (value <= 300_000) return 8_955 + per100(value - 250_000, 4.75);
  if (value <= 500_000) return 11_330 + per100(value - 300_000, 5);
  return 21_330 + per100(value - 500_000, 5.5);
}

function tasDuty(value: number): number {
  if (value <= 3_000) return 50;
  if (value <= 25_000) return 50 + per100(value - 3_000, 1.75);
  if (value <= 75_000) return 435 + per100(value - 25_000, 2.25);
  if (value <= 200_000) return 1_560 + per100(value - 75_000, 3.5);
  if (value <= 375_000) return 5_935 + per100(value - 200_000, 4);
  if (value <= 725_000) return 12_935 + per100(value - 375_000, 4.25);
  return 27_810 + per100(value - 725_000, 4.5);
}

function ntDuty(value: number): number {
  if (value <= 525_000) {
    const thousands = value / 1_000;
    return 0.06571441 * thousands * thousands + 15 * thousands;
  }
  return value * 0.0495;
}

function stampDuty(
  state: StateCode,
  property: PropertyKind,
  price: number,
): { duty: number; note: string } {
  if (price <= 0) return { duty: 0, note: "Enter a purchase price." };
  const fresh = property === "new" || property === "construction";

  if (state === "ACT") {
    return { duty: 0, note: "First home buyers in the ACT pay no stamp duty, with no price cap." };
  }

  if (state === "NSW") {
    if (price <= 800_000) return { duty: 0, note: "NSW first home exemption, up to $800,000." };
    if (price < 1_000_000) {
      return {
        duty: money(nswDuty(price) * ((price - 800_000) / 200_000)),
        note: "NSW first home concession between $800,000 and $1 million.",
      };
    }
    return { duty: money(nswDuty(price)), note: "Above $1 million, NSW first home assistance does not apply." };
  }

  if (state === "VIC") {
    if (price <= 600_000) return { duty: 0, note: "Victorian first home exemption, up to $600,000." };
    if (price < 750_000) {
      return {
        duty: money(vicDuty(price) * ((price - 600_000) / 150_000)),
        note: "Victorian first home concession between $600,000 and $750,000.",
      };
    }
    return { duty: money(vicDuty(price)), note: "Above $750,000, the Victorian first home concession has phased out." };
  }

  if (state === "QLD") {
    if (fresh) return { duty: 0, note: "Queensland first home buyers pay no duty on a new home or a build." };
    return {
      duty: money(Math.max(0, qldHome(price) - qldFirstHomeDeduction(price))),
      note:
        price < 800_000
          ? "Queensland first home concession on an established home."
          : "Above $800,000, only the Queensland home concession applies.",
    };
  }

  if (state === "WA") {
    if (price <= 600_000) return { duty: 0, note: "WA first home exemption, up to $600,000." };
    if (price <= 800_000) {
      return {
        duty: money(per100(price - 600_000, 16.15)),
        note: "WA first home concession between $600,000 and $800,000.",
      };
    }
    return { duty: money(waDuty(price)), note: "Above $800,000, standard WA duty applies." };
  }

  if (state === "SA") {
    if (fresh) return { duty: 0, note: "South Australia charges no duty on an eligible new home or build." };
    return { duty: money(saDuty(price)), note: "Established homes in South Australia do not get a first home duty exemption." };
  }

  if (state === "TAS") {
    return {
      duty: money(tasDuty(price)),
      note: "Tasmania’s first home duty exemption ended on 30 June 2026. Standard duty is shown.",
    };
  }

  return { duty: money(ntDuty(price)), note: "The Northern Territory does not exempt first home buyers from stamp duty." };
}

function lodgement(state: StateCode, price: number): { transfer: number; mortgage: number } {
  if (price <= 0) return { transfer: 0, mortgage: 0 };
  if (state === "NSW") return { transfer: 183, mortgage: 183 };
  if (state === "VIC") {
    return { transfer: Math.min(3_614, money(104 + 2.34 * (price / 1_000))), mortgage: 129 };
  }
  if (state === "QLD") {
    const extra = price <= 180_000 ? 0 : Math.ceil((price - 180_000) / 10_000) * 41;
    return { transfer: 248 + extra, mortgage: 248 };
  }
  if (state === "SA") {
    const extra = price <= 40_000 ? 0 : Math.ceil((price - 40_000) / 10_000) * 89;
    return { transfer: 197 + extra, mortgage: 197 };
  }
  if (state === "WA") {
    const extra = price <= 200_000 ? 0 : Math.ceil((price - 200_000) / 100_000) * 30;
    return { transfer: 210 + extra, mortgage: 203 };
  }
  if (state === "TAS") return { transfer: 240, mortgage: 160 };
  if (state === "ACT") return { transfer: 445, mortgage: 173 };
  return { transfer: 173, mortgage: 173 };
}

function lmiPremium(loan: number, lvr: number): number {
  if (loan <= 0 || lvr <= 0.8 + 1e-9) return 0;
  let rate: number;
  if (lvr <= 0.85) rate = 0.006 + ((lvr - 0.8) / 0.05) * 0.009;
  else if (lvr <= 0.9) rate = 0.015 + ((lvr - 0.85) / 0.05) * 0.012;
  else if (lvr <= 0.95) rate = 0.027 + ((lvr - 0.9) / 0.05) * 0.016;
  else rate = 0.043 + Math.min(0.03, lvr - 0.95) * 0.3;
  return loan * rate;
}

function grantFor(state: StateCode, property: PropertyKind, price: number): { amount: number; note: string } {
  if (price <= 0) return { amount: 0, note: "Enter a purchase price to see whether a grant may apply." };
  const fresh = property === "new" || property === "construction";
  const build = property === "construction";

  if (state === "NSW") {
    if (!fresh) return { amount: 0, note: "The NSW $10,000 First Home Owner Grant is for a new home, not an established one." };
    const cap = build ? 750_000 : 600_000;
    if (price > cap) {
      return {
        amount: 0,
        note: build
          ? "The NSW grant for a house-and-land or build is capped at $750,000."
          : "The NSW grant for a new home is capped at $600,000.",
      };
    }
    return { amount: 10_000, note: "NSW First Home Owner Grant of $10,000 may be available on this new home or build." };
  }

  if (state === "VIC") {
    if (!fresh) return { amount: 0, note: "Victoria’s $10,000 First Home Owner Grant is for a new home." };
    if (price > 750_000) return { amount: 0, note: "The Victorian grant is capped at $750,000." };
    return { amount: 10_000, note: "Victorian First Home Owner Grant of $10,000 may be available." };
  }

  if (state === "QLD") {
    if (!fresh) return { amount: 0, note: "The Queensland grant is for a new home, not an established one." };
    if (price >= 750_000) return { amount: 0, note: "The Queensland grant applies to a new home valued under $750,000." };
    return {
      amount: 30_000,
      note: "Queensland’s $30,000 new-home grant may apply. Eligibility also depends on contract date and residency.",
    };
  }

  if (state === "WA") {
    if (!fresh) return { amount: 0, note: "The WA $10,000 grant is for a new home only." };
    if (price > 800_000) {
      return { amount: 0, note: "The WA grant cap used here is $800,000. North of the 26th parallel the cap is higher." };
    }
    return { amount: 10_000, note: "WA First Home Owner Grant of $10,000 may be available on a new home." };
  }

  if (state === "SA") {
    if (!fresh) return { amount: 0, note: "The SA $15,000 grant is for a new home, not an established one." };
    return { amount: 15_000, note: "South Australia’s $15,000 First Home Owner Grant may be available. There is no price cap." };
  }

  if (state === "TAS") {
    if (!fresh) return { amount: 0, note: "The Tasmanian $30,000 grant is for a new home." };
    return { amount: 30_000, note: "Tasmania’s $30,000 First Home Owner Grant may be available on a new home." };
  }

  if (state === "ACT") {
    return { amount: 0, note: "The ACT does not pay a First Home Owner Grant. First home buyers are exempt from stamp duty instead." };
  }

  if (!fresh) {
    return { amount: 10_000, note: "An established home in the NT may qualify for a $10,000 grant. A new home can be higher." };
  }
  return { amount: 50_000, note: "A new home in the NT may qualify for a grant of up to $50,000." };
}

export type PriceBreakdown = {
  price: number;
  duty: number;
  note: string;
  transfer: number;
  mortgage: number;
  lmi: number;
};

function costsAt(
  state: StateCode,
  price: number,
  deposit: number,
  includeLmi: boolean,
): { duty: number; note: string; transfer: number; mortgage: number; lmi: number; total: number } {
  const duty = stampDuty(state, "existing", price);
  const fees = lodgement(state, price);
  const gov = duty.duty + fees.transfer + fees.mortgage;
  let lmi = 0;
  if (includeLmi && price > 0) {
    for (let pass = 0; pass < 8; pass += 1) {
      const loan = Math.max(0, price + gov + lmi - deposit);
      const next = lmiPremium(loan, loan / price);
      if (Math.abs(next - lmi) < 1) {
        lmi = next;
        break;
      }
      lmi = next;
    }
  }
  return {
    duty: money(duty.duty),
    note: duty.note,
    transfer: fees.transfer,
    mortgage: fees.mortgage,
    lmi: money(lmi),
    total: money(gov + lmi),
  };
}

/** Highest purchase price whose price, duty, lodgement and any LMI still fit the budget. */
export function priceBreakdown(
  budget: number,
  deposit: number,
  state: StateCode,
  includeLmi: boolean,
): PriceBreakdown {
  const cash = money(budget);
  const saved = money(deposit);
  if (cash <= 0) return { price: 0, duty: 0, note: "", transfer: 0, mortgage: 0, lmi: 0 };
  let low = 0;
  let high = cash;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (mid + costsAt(state, mid, saved, includeLmi).total <= cash) low = mid;
    else high = mid - 1;
  }
  let price = Math.floor(low / 1000) * 1000;
  if (price <= 0 || price + costsAt(state, price, saved, includeLmi).total > cash) price = low;
  const costs = costsAt(state, price, saved, includeLmi);
  return {
    price,
    duty: costs.duty,
    note: costs.note,
    transfer: costs.transfer,
    mortgage: costs.mortgage,
    lmi: costs.lmi,
  };
}

/**
 * Price with the 5% scheme (no LMI) when under the state cap; otherwise re-run with LMI,
 * because the scheme cannot waive insurance above the cap.
 */
export function priceBreakdownWithScheme(
  budget: number,
  deposit: number,
  state: StateCode,
  schemeFive: boolean,
): PriceBreakdown & { schemeBlocked: boolean } {
  if (!schemeFive) {
    return { ...priceBreakdown(budget, deposit, state, true), schemeBlocked: false };
  }
  const withoutLmi = priceBreakdown(budget, deposit, state, false);
  const cap = schemeCap(state);
  if (withoutLmi.price <= cap) {
    return { ...withoutLmi, lmi: 0, schemeBlocked: false };
  }
  return { ...priceBreakdown(budget, deposit, state, true), schemeBlocked: true };
}

/** Purchase price if the loan is 95% of the price and lenders mortgage insurance is not charged. */
export function priceAtFivePercent(capacity: number, state: StateCode): PriceBreakdown {
  const loan = money(capacity);
  if (loan <= 0) return { price: 0, duty: 0, note: "", transfer: 0, mortgage: 0, lmi: 0 };
  const price = Math.floor(loan / 0.95 / 1000) * 1000;
  const costs = costsAt(state, price, price * 0.05, false);
  return {
    price,
    duty: costs.duty,
    note: costs.note,
    transfer: costs.transfer,
    mortgage: costs.mortgage,
    lmi: 0,
  };
}

export function defaultPurchasePrice(capacity: number, scheme: Scheme = "five"): number {
  if (!Number.isFinite(capacity) || capacity <= 0) return 650_000;
  const lvr = scheme === "two" ? 0.98 : 0.95;
  return Math.max(50_000, Math.round(capacity / lvr / 1_000) * 1_000);
}

export function schemeCap(state: StateCode): number {
  return SCHEME_CAPS[state];
}

export function calculateFunding(input: FundingInput): FundingResult {
  const price = money(input.price);
  const capacity = money(input.capacity);
  const cap = SCHEME_CAPS[input.state];
  const schemeBlocked = input.scheme !== "none" && price > cap;
  const schemeApplied = input.scheme !== "none" && !schemeBlocked && price > 0;
  const maxLvr = schemeApplied && input.scheme === "two" ? 0.98 : 0.95;
  const loan = price <= 0 ? 0 : Math.min(capacity, price * maxLvr);
  const deposit = money(Math.max(0, price - loan));
  const lvr = price > 0 ? loan / price : 0;
  const duty = stampDuty(input.state, input.property, price);
  const fees = lodgement(input.state, price);
  const lmiRaw = schemeApplied ? 0 : lmiPremium(loan, lvr);
  const lmi = money(lmiRaw);
  const grant = grantFor(input.state, input.property, price);
  const costs = money(duty.duty + fees.transfer + fees.mortgage + lmi + CONVEYANCER_FEE + INSPECTION_FEE);

  let lmiNote = "A rough premium where the loan is above 80% of the price. Lender quotes differ.";
  if (schemeApplied && input.scheme === "five") lmiNote = "No LMI. The 5% deposit scheme is ticked and the price is within the cap.";
  if (schemeApplied && input.scheme === "two") lmiNote = "No LMI. The 2% deposit scheme is ticked and the price is within the cap.";
  if (schemeBlocked) lmiNote = "The scheme is ticked, but this price is over the capital-city cap, so LMI is estimated again.";
  if (!schemeApplied && !schemeBlocked && lvr <= 0.8) lmiNote = "No LMI. The loan is 80% of the price or less.";
  if (price <= 0) lmiNote = "Enter a purchase price.";

  return {
    price,
    capacity,
    loan: money(loan),
    deposit,
    lvr,
    schemeApplied,
    schemeBlocked,
    schemeCap: cap,
    stampDuty: money(duty.duty),
    dutyNote: duty.note,
    transferFee: fees.transfer,
    mortgageFee: fees.mortgage,
    lmi,
    lmiNote,
    conveyancer: price > 0 ? CONVEYANCER_FEE : 0,
    inspection: price > 0 ? INSPECTION_FEE : 0,
    costs: price > 0 ? costs : 0,
    fundsToComplete: price > 0 ? deposit + costs : 0,
    grant: grant.amount,
    grantNote: grant.note,
  };
}
