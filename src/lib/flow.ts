import type { StateCode } from "@/lib/funding";

export const FLOW_KEY = "simpli-flow-start";

export const STEPS = ["Your income", "Your debts", "Your deposit", "Your price range"] as const;

export const EMPLOYMENT = ["permanent", "casual", "self-employed"] as const;

export type Employment = (typeof EMPLOYMENT)[number];

export type FlowStart = {
  income: string;
  partner: string;
  partnerOpen: boolean;
  employment: Employment;
  partnerEmployment: Employment;
  dependents: number;
  cards: string;
  repayments: string;
  hecs1: boolean;
  hecs2: boolean;
  deposit: string;
  state: StateCode;
  schemeFive: boolean;
};

const EMPTY: FlowStart = {
  income: "100000",
  partner: "",
  partnerOpen: false,
  employment: "permanent",
  partnerEmployment: "permanent",
  dependents: 0,
  cards: "0",
  repayments: "0",
  hecs1: false,
  hecs2: false,
  deposit: "",
  state: "NSW",
  schemeFive: true,
};

function isState(value: unknown): value is StateCode {
  return (
    value === "NSW" ||
    value === "VIC" ||
    value === "QLD" ||
    value === "WA" ||
    value === "SA" ||
    value === "TAS" ||
    value === "ACT" ||
    value === "NT"
  );
}

function employmentOf(value: unknown): Employment {
  return value === "casual" || value === "self-employed" || value === "permanent" ? value : "permanent";
}

export function readFlow(): FlowStart {
  if (typeof sessionStorage === "undefined") return EMPTY;
  try {
    const raw = sessionStorage.getItem(FLOW_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return EMPTY;
    const saved = parsed as Partial<FlowStart>;
    const partner = typeof saved.partner === "string" ? saved.partner : "";
    return {
      income: typeof saved.income === "string" && saved.income !== "" ? saved.income : EMPTY.income,
      partner,
      partnerOpen: typeof saved.partnerOpen === "boolean" ? saved.partnerOpen : partner !== "" && partner !== "0",
      employment: employmentOf(saved.employment),
      partnerEmployment: employmentOf(saved.partnerEmployment),
      dependents:
        typeof saved.dependents === "number" && saved.dependents >= 0 && saved.dependents <= 4
          ? Math.round(saved.dependents)
          : 0,
      cards: typeof saved.cards === "string" ? saved.cards : "0",
      repayments: typeof saved.repayments === "string" ? saved.repayments : "0",
      hecs1: saved.hecs1 === true,
      hecs2: saved.hecs2 === true,
      deposit: typeof saved.deposit === "string" ? saved.deposit : "",
      state: isState(saved.state) ? saved.state : "NSW",
      schemeFive: typeof saved.schemeFive === "boolean" ? saved.schemeFive : true,
    };
  } catch {
    return EMPTY;
  }
}

export function writeFlow(next: FlowStart) {
  try {
    sessionStorage.setItem(FLOW_KEY, JSON.stringify(next));
  } catch {
    /* Private mode should not block the question. */
  }
}
