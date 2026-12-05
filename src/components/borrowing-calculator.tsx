import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, Minus, Plus, User, Users } from "lucide-react";
import { RepaymentChart } from "@/components/repayment-chart";
import {
  calculate,
  formatAud,
  formatCapacityBand,
  formatPercent,
  parseAmount,
  sanitizeAmount,
  sanitizeInteger,
  type Household,
} from "@/lib/capacity";

const DISCLAIMER =
  "This is an estimate only for education. It is not a loan offer, pre-approval or credit assessment. Lenders use their own income shading, HEM tables, policy and verification. The 3% assessment buffer reflects APRA guidance for banks; actual lender results differ. Talk to a broker before you make an offer.";

type Fields = {
  income1: string;
  income2: string;
  variable1: string;
  variable2: string;
  variableOpen1: boolean;
  variableOpen2: boolean;
  dependents: number;
  household: Household;
  householdTouched: boolean;
  expenses: string;
  expensesTouched: boolean;
  otherRepayments: string;
  cardLimits: string;
  hecs1: boolean;
  hecs2: boolean;
  proposedRate: string;
  termYears: string;
};

const INITIAL: Fields = expensesMatchingFloor({
  income1: "100000",
  income2: "0",
  variable1: "0",
  variable2: "0",
  variableOpen1: false,
  variableOpen2: false,
  dependents: 0,
  household: "single",
  householdTouched: false,
  expenses: "0",
  expensesTouched: false,
  otherRepayments: "0",
  cardLimits: "0",
  hecs1: false,
  hecs2: false,
  proposedRate: "6.75",
  termYears: "30",
});

const STORAGE_KEY = "simpli-borrowing-fields";
const CAPACITY_KEY = "simpli-borrowing-capacity";

let savedFields: Fields | null = null;
let savedCapacity: number | undefined;

export function rememberedCapacity(): number | undefined {
  return savedCapacity;
}

function isFields(value: unknown): value is Fields {
  if (!value || typeof value !== "object") return false;
  const fields = value as Fields;
  return (
    typeof fields.income1 === "string" &&
    typeof fields.income2 === "string" &&
    typeof fields.dependents === "number" &&
    (fields.household === "single" || fields.household === "couple") &&
    typeof fields.householdTouched === "boolean" &&
    typeof fields.expenses === "string" &&
    typeof fields.expensesTouched === "boolean" &&
    typeof fields.otherRepayments === "string" &&
    typeof fields.cardLimits === "string" &&
    typeof fields.hecs1 === "boolean" &&
    typeof fields.hecs2 === "boolean" &&
    typeof fields.proposedRate === "string" &&
    typeof fields.termYears === "string"
  );
}

function completeFields(fields: Fields): Fields {
  const stored = fields as Fields & {
    overtime1?: string;
    bonus1?: string;
    overtime2?: string;
    bonus2?: string;
  };
  const legacy1 = parseAmount(stored.overtime1 ?? "0") + parseAmount(stored.bonus1 ?? "0");
  const legacy2 = parseAmount(stored.overtime2 ?? "0") + parseAmount(stored.bonus2 ?? "0");
  const variable1 = typeof fields.variable1 === "string" ? fields.variable1 : legacy1 > 0 ? String(legacy1) : "0";
  const variable2 = typeof fields.variable2 === "string" ? fields.variable2 : legacy2 > 0 ? String(legacy2) : "0";
  return {
    ...fields,
    variable1,
    variable2,
    variableOpen1: typeof fields.variableOpen1 === "boolean" ? fields.variableOpen1 : parseAmount(variable1) > 0,
    variableOpen2: typeof fields.variableOpen2 === "boolean" ? fields.variableOpen2 : parseAmount(variable2) > 0,
    proposedRate:
      fields.proposedRate === "6.35" || fields.proposedRate === "6.55" ? "6.75" : fields.proposedRate,
  };
}

function readStoredFields(): Fields | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isFields(parsed)) return null;
    return completeFields({
      ...parsed,
      dependents: Math.min(6, Math.max(0, Math.round(parsed.dependents))),
    });
  } catch {
    return null;
  }
}

function rememberFields(fields: Fields) {
  savedFields = fields;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(fields));
  } catch {
    /* Private mode or a full store should not block the calculator. */
  }
}

type Enquiry = {
  name: string;
  mobile: string;
  email: string;
};

type EnquiryErrors = Partial<Record<keyof Enquiry, string>>;

export function BorrowingCalculator() {
  const [fields, setFields] = useState<Fields>(() => completeFields(savedFields ?? INITIAL));
  const [enquiry, setEnquiry] = useState<Enquiry>({ name: "", mobile: "", email: "" });
  const [errors, setErrors] = useState<EnquiryErrors>({});
  const [submitted, setSubmitted] = useState<null | { name: string; capacity: number; summary: string }>(
    null,
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (savedFields) return;
    const stored = readStoredFields();
    if (!stored) return;
    savedFields = completeFields(stored);
    setFields(stored);
  }, []);

  const result = useMemo(
    () =>
      calculate({
        income1: parseAmount(fields.income1),
        income2: parseAmount(fields.income2),
        variable1: fields.variableOpen1 ? parseAmount(fields.variable1) : 0,
        variable2: fields.variableOpen2 ? parseAmount(fields.variable2) : 0,
        dependents: fields.dependents,
        household: fields.household,
        livingExpenses: parseAmount(fields.expenses),
        otherRepayments: parseAmount(fields.otherRepayments),
        cardLimits: parseAmount(fields.cardLimits),
        hecs1: fields.hecs1,
        hecs2: fields.hecs2 && parseAmount(fields.income2) > 0,
        proposedRate: parseAmount(fields.proposedRate),
        termYears: parseAmount(fields.termYears),
      }),
    [fields],
  );

  useEffect(() => {
    if (!Number.isFinite(result.maxLoan)) return;
    savedCapacity = result.maxLoan;
    try {
      sessionStorage.setItem(CAPACITY_KEY, String(Math.round(result.maxLoan)));
    } catch {
      /* The tab can still use the in-memory figure. */
    }
  }, [result.maxLoan]);

  function patch(partial: Partial<Fields>) {
    setFields((prev) => {
      const next = expensesMatchingFloor({ ...prev, ...partial });
      rememberFields(next);
      return next;
    });
  }

  function onIncome2(value: string) {
    const income2 = sanitizeAmount(value);
    setFields((prev) => {
      const next = { ...prev, income2 };
      if (parseAmount(income2) > 0) next.household = "couple";
      const resolved = expensesMatchingFloor(next);
      rememberFields(resolved);
      return resolved;
    });
  }

  function scrollToEnquiry() {
    guideTo("enquire");
  }

  function guideTo(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top < Math.min(window.innerHeight * 0.42, 320)) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = validateEnquiry(enquiry);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setCopied(false);
    setSubmitted({
      name: enquiry.name,
      capacity: result.maxLoan,
      summary: summaryText(enquiry, result, result.maxLoan),
    });
  }

  const surplusClass =
    result.surplus > 0 ? "text-positive" : result.surplus < 0 ? "text-negative" : "text-ink";
  const surplusBg =
    result.surplus > 0 ? "bg-positive/10" : result.surplus < 0 ? "bg-negative/10" : "bg-paper";

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="mx-auto max-w-6xl px-4 pt-12 pb-2 sm:px-6 sm:pt-16">
        <p className="text-sm font-semibold text-muted">First home buyers</p>
        <h1 className="brand-text mt-2 max-w-3xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
          How much can I borrow?
        </h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-pretty text-muted">
          An indicative owner-occupier loan, updated as you type. Principal and interest, in
          Australian dollars.
        </p>
      </div>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-2 lg:items-start lg:gap-12 lg:py-10">
        <section aria-label="Your figures" className="flex flex-col gap-8">
          <Group id="section-income" title="Income">
            <MoneyField
              id="income-1"
              label="Applicant 1 gross annual income"
              value={fields.income1}
              onChange={(value) => patch({ income1: sanitizeAmount(value) })}
            />
            <VariablePay
              id="variable-1"
              open={fields.variableOpen1}
              value={fields.variable1}
              onOpen={() => patch({ variableOpen1: true })}
              onChange={(value) => patch({ variable1: sanitizeAmount(value) })}
              onClose={() => patch({ variableOpen1: false, variable1: "0" })}
            />
            <MoneyField
              id="income-2"
              label="Applicant 2 gross annual income"
              value={fields.income2}
              onChange={onIncome2}
              onBlur={() => guideTo("section-household")}
              hint="Leave at $0 if you are applying on your own."
            />
            <VariablePay
              id="variable-2"
              open={fields.variableOpen2}
              value={fields.variable2}
              onOpen={() => patch({ variableOpen2: true })}
              onChange={(value) => {
                const variable2 = sanitizeAmount(value);
                patch({
                  variable2,
                  ...(parseAmount(variable2) > 0
                    ? { household: "couple" as const, householdTouched: true }
                    : {}),
                });
              }}
              onClose={() => patch({ variableOpen2: false, variable2: "0" })}
            />
          </Group>

          <Group id="section-household" title="Household">
            <div>
              <p id="household-label" className="text-sm font-medium">
                Household type
              </p>
              <div
                role="radiogroup"
                aria-labelledby="household-label"
                className="mt-1.5 grid grid-cols-2 gap-2"
              >
                <HouseholdOption
                  selected={fields.household === "single"}
                  label="Single"
                  icon={<User className="size-4" aria-hidden="true" />}
                  onSelect={() => {
                    patch({
                      household: "single",
                      householdTouched: true,
                      income2: "0",
                      variable2: "0",
                      variableOpen2: false,
                      hecs2: false,
                    });
                    guideTo("section-dependants");
                  }}
                />
                <HouseholdOption
                  selected={fields.household === "couple"}
                  label="Couple"
                  icon={<Users className="size-4" aria-hidden="true" />}
                  onSelect={() => {
                    patch({ household: "couple", householdTouched: true });
                    guideTo("section-dependants");
                  }}
                />
              </div>
              <p className="mt-1.5 text-sm text-muted">
                Switches to couple when applicant 2 has an income. Choosing single clears that income.
              </p>
            </div>
            <div id="section-dependants" className="scroll-mt-36">
              <Dependants
                value={fields.dependents}
                onChange={(dependents) => {
                  patch({ dependents });
                  guideTo("section-expenses");
                }}
              />
            </div>
            <div id="section-expenses" className="scroll-mt-36">
              <MoneyField
                id="expenses"
                label="Declared monthly living expenses"
                value={fields.expenses}
                onChange={(value) => patch({ expenses: sanitizeAmount(value), expensesTouched: true })}
                onBlur={() => guideTo("section-commitments")}
              hint={
                `${
                  !fields.expensesTouched
                    ? `Filled with a guide floor for this income, ${formatAud(result.hemFloor)}.`
                    : result.hemOverrode
                      ? `The floor of ${formatAud(result.hemFloor)} is being used.`
                      : `Your figure is used because it is above the floor of ${formatAud(result.hemFloor)}.`
                } Lenders apply their own expenses floor, based on median household expenses for that household income. An amount below the floor does not increase borrowing capacity.`
              }
            />
            </div>
          </Group>

          <Group id="section-commitments" title="Commitments">
            <MoneyField
              id="other-loans"
              label="Monthly other loan repayments"
              value={fields.otherRepayments}
              onChange={(value) => patch({ otherRepayments: sanitizeAmount(value) })}
              hint="Car, personal and other loans. Not the new home loan."
            />
            <MoneyField
              id="cards"
              label="Credit card limits total"
              value={fields.cardLimits}
              onChange={(value) => patch({ cardLimits: sanitizeAmount(value) })}
              onBlur={() => guideTo("section-hecs")}
              hint="Assessed at 3.8% of the limit each month, even if you pay it off."
            />
            <div id="section-hecs" className="scroll-mt-36">
              <HecsFields
                secondIncome={parseAmount(fields.income2) > 0}
                hecs1={fields.hecs1}
                hecs2={fields.hecs2}
                monthly={result.hecsMonthly}
                onHecs1={(hecs1) => {
                  patch({ hecs1 });
                  guideTo("section-loan");
                }}
                onHecs2={(hecs2) => {
                  patch({ hecs2 });
                  guideTo("section-loan");
                }}
              />
            </div>
          </Group>

          <Group id="section-loan" title="The loan">
            <PercentField
              id="rate"
              label="Proposed interest rate"
              value={fields.proposedRate}
              onChange={(value) => patch({ proposedRate: sanitizeAmount(value) })}
              hint="The default first home buyer rate is sitting around 6.75%. Treat it as a relevant but rough indicator. The rate you are offered is subject to a formal credit assessment."
            />
            <IntegerField
              id="term"
              label="Loan term"
              suffix="years"
              value={fields.termYears}
              onChange={(value) => patch({ termYears: sanitizeInteger(value) })}
              onBlur={() => guideTo("section-result")}
            />
          </Group>

          <HowItWorks />
        </section>

        <aside id="section-result" className="results-panel scroll-mt-36" aria-label="Estimate">
          <div className="flex flex-col gap-6 p-5 sm:p-6">
            <div>
              <p className="text-sm font-medium text-muted">Estimated borrowing capacity</p>
              <div className="mt-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
                <div className="flex items-start">
                  <p
                    className="hero-figure hero-range"
                    data-testid="borrowing-capacity"
                    aria-live="polite"
                    aria-describedby="capacity-note"
                  >
                    {formatCapacityBand(result.maxLoan)}
                  </p>
                  <a href="#capacity-note" className="capacity-mark" aria-label="Capacity disclaimer">
                    *
                  </a>
                </div>
              </div>
              <Link to="/funding" search={{ capacity: result.maxLoan }} className="funding-cta mt-4">
                <span>Property Funding Calculator</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <p id="capacity-note" className="mt-3 text-sm leading-relaxed text-pretty text-muted">
                * A 5% band under the calculated figure, up to that figure and no higher. Borrowing
                capacity varies by lender and is subject to a loan assessment. It is only a rough
                indicator of what you could borrow based on today’s circumstances.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-pretty text-muted">
                Not all income is treated the same. Casual or contract work, a new permanent role, or
                pay that leans on overtime, bonuses, commission or allowances can lift this figure or
                pull it back, depending on the lender. It is a rough guide only.{" "}
                <a href="#enquire" className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2">
                  Have a chat with me
                </a>{" "}
                and we can look at how your employment affects what you qualify for, whether that
                helps or holds it back.
              </p>
              <p className="mt-3 font-display text-2xl tracking-tight" data-testid="limit-label">
                {result.limitLabel}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-pretty text-muted">
                {result.floorApplied
                  ? `Includes a fixed 3% APRA buffer. Tested at ${formatPercent(result.assessmentRate)} over ${formatTerm(result.termYears)}.`
                  : `Includes a fixed 3% APRA buffer. Tested at ${formatPercent(result.assessmentRate)} (${formatPercent(result.proposedRate)} plus 3%) over ${formatTerm(result.termYears)}.`}
              </p>
              {result.surplus < 0 ? (
                <p className="mt-3 text-sm font-medium text-negative">
                  Costs are {formatAud(Math.abs(result.surplus))} a month above indicative take-home
                  pay, so the serviceability loan is nil.
                </p>
              ) : null}
            </div>

            <div>
              <h2 className="text-sm font-semibold">Repayments on this loan</h2>
              <div className="mt-2 grid grid-cols-2 divide-x divide-line overflow-hidden rounded-control border border-line">
                <Repayment
                  title="Repayment now"
                  amount={result.repaymentProposed}
                  detail={`at ${formatPercent(result.proposedRate)}`}
                  accent
                />
                <Repayment
                  title="At assessment rate"
                  amount={result.repaymentStressed}
                  detail={`at ${formatPercent(result.assessmentRate)}`}
                />
              </div>
              <RepaymentChart loan={result.maxLoan} annualRate={result.proposedRate} years={result.termYears} />
            </div>

            <div>
              <h2 className="text-sm font-semibold">Monthly picture</h2>
              <p className="mt-1 text-sm text-muted">
                Indicative after-tax income (2026–27 tax scale plus the 2% Medicare levy, worked out
                separately for each applicant). Combined income used {formatAud(result.gross)} a year
                {result.variablePay > 0
                  ? `, after shading ${formatAud(result.variablePay)} of overtime, bonus and commission down to ${formatAud(result.shadedPay)}`
                  : ""}
                .
              </p>
              <dl className="mt-2">
                <BreakdownRow label="Indicative net income" value={formatAud(result.netMonthly)} />
                <BreakdownRow
                  label="Living expenses used"
                  value={formatAud(result.assessedExpenses)}
                  note={
                    result.hemOverrode
                      ? `Floor replaced your ${formatAud(result.declaredExpenses)}${
                          result.variablePay > 0 ? ". Overtime, bonus and commission are not in this floor" : ""
                        }`
                      : `Your figure, above the ${formatAud(result.hemFloor)} floor${
                          result.variablePay > 0 ? ". Overtime, bonus and commission are not in this floor" : ""
                        }`
                  }
                />
                <BreakdownRow label="Other loan repayments" value={formatAud(result.otherRepayments)} />
                <BreakdownRow label="Credit card assessment" value={formatAud(result.cardAssessMonthly)} />
                {result.hecsApplied ? (
                  <BreakdownRow
                    label="HECS-HELP repayment"
                    value={formatAud(result.hecsMonthly)}
                    note={
                      result.hecsMonthly > 0
                        ? "2026–27 compulsory repayment"
                        : "No compulsory repayment under $69,528"
                    }
                  />
                ) : null}
                <div
                  className={`mt-2 flex items-baseline justify-between gap-4 rounded-control px-3 py-3 ${surplusBg}`}
                  data-testid="surplus"
                >
                  <dt className="text-sm font-medium">Monthly surplus</dt>
                  <dd className={`font-display text-2xl tabular-nums ${surplusClass}`}>
                    {formatAud(result.surplus)}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-sm leading-relaxed text-pretty text-muted">
                Serviceability allows {formatAud(result.maxLoanService)}. The 6× income cap allows{" "}
                {formatAud(result.dtiCap)}
                {parseAmount(fields.cardLimits) > 0
                  ? ` after subtracting ${formatAud(parseAmount(fields.cardLimits))} of card limits`
                  : ""}
                . The estimate is the lower of the two.
              </p>
            </div>

            <button
              type="button"
              onClick={scrollToEnquiry}
              className="min-h-12 rounded-control bg-navy px-4 py-3 text-base font-semibold text-on-navy transition-colors duration-200 hover:bg-navy/90 motion-reduce:transition-none"
            >
              Get a broker to check this
            </button>
          </div>
          <p className="disclaimer sticky bottom-0 px-5 py-4 sm:px-6">{DISCLAIMER}</p>
        </aside>
      </main>

      <section id="enquire" className="mx-auto max-w-6xl scroll-mt-32 px-4 pb-16 sm:px-6">
        <div className="rounded-card border border-line bg-surface p-5 sm:p-6">
          <h2 className="font-display text-3xl tracking-tight">Get a broker to check this</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pretty text-muted">
            Leave your details with the estimate. Nothing is emailed from this page — it stays in your
            browser so you can copy it and talk it through with a broker.
          </p>
          {submitted ? (
            <Submitted
              name={submitted.name}
              capacity={submitted.capacity}
              summary={submitted.summary}
              copied={copied}
              onCopy={async (text) => {
                try {
                  await navigator.clipboard.writeText(text);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
              onEdit={() => setSubmitted(null)}
            />
          ) : (
            <form className="mt-5 grid gap-4" onSubmit={onSubmit} noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  id="enquiry-name"
                  label="Name"
                  autoComplete="name"
                  value={enquiry.name}
                  error={errors.name}
                  onChange={(name) => setEnquiry((prev) => ({ ...prev, name }))}
                />
                <TextField
                  id="enquiry-mobile"
                  label="Mobile"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="0412 345 678"
                  value={enquiry.mobile}
                  error={errors.mobile}
                  onChange={(mobile) => setEnquiry((prev) => ({ ...prev, mobile }))}
                />
              </div>
              <TextField
                id="enquiry-email"
                label="Email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={enquiry.email}
                error={errors.email}
                onChange={(email) => setEnquiry((prev) => ({ ...prev, email }))}
              />
              <div>
                <label htmlFor="enquiry-capacity" className="text-sm font-medium">
                  Estimated capacity
                </label>
                <input
                  id="enquiry-capacity"
                  readOnly
                  value={formatCapacityBand(result.maxLoan)}
                  className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base tabular-nums"
                />
                <p className="mt-1.5 text-sm text-muted">
                  Filled from the estimate above. It updates as you change the inputs.
                </p>
              </div>
              <button
                type="submit"
                className="min-h-12 rounded-control bg-navy px-4 py-3 text-base font-semibold text-on-navy transition-colors duration-200 hover:bg-navy/90 motion-reduce:transition-none sm:w-fit"
              >
                Submit enquiry
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}

function Group({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-36 flex-col gap-4 border-t border-line pt-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function MoneyField({
  id,
  label,
  value,
  onChange,
  onBlur,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  hint?: string;
}) {
  return (
    <FieldShell id={id} label={label} hint={hint}>
      <span className="pl-3 text-muted" aria-hidden="true">
        $
      </span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        maxLength={12}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="w-full bg-transparent px-3 py-3 text-base tabular-nums outline-none"
      />
    </FieldShell>
  );
}

function VariablePay({
  id,
  open,
  value,
  onOpen,
  onChange,
  onClose,
}: {
  id: string;
  open: boolean;
  value: string;
  onOpen: () => void;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
      >
        <span className="grid size-8 place-items-center rounded-full border border-line bg-surface">
          <Plus className="size-4" aria-hidden="true" />
        </span>
        Overtime, bonus and commission
      </button>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          Overtime, bonus and commission
        </label>
        <button
          type="button"
          onClick={onClose}
          className="grid size-8 place-items-center rounded-full border border-line bg-surface"
          aria-label="Remove overtime, bonus and commission"
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1.5 flex min-h-12 items-center rounded-control border border-line bg-surface focus-within:border-navy">
        <span className="pl-3 text-muted" aria-hidden="true">
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          maxLength={12}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full bg-transparent px-3 py-3 text-base tabular-nums outline-none"
        />
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        One annual figure for all three. Shaded by 20%. Not used for the expenses floor.
      </p>
    </div>
  );
}

function PercentField({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  return (
    <FieldShell id={id} label={label} hint={hint}>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        maxLength={6}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full bg-transparent px-3 py-3 text-base tabular-nums outline-none"
      />
      <span className="pr-3 text-muted" aria-hidden="true">
        %
      </span>
    </FieldShell>
  );
}

function IntegerField({
  id,
  label,
  value,
  onChange,
  onBlur,
  suffix,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  suffix: string;
}) {
  return (
    <FieldShell id={id} label={label}>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        maxLength={2}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="w-full bg-transparent px-3 py-3 text-base tabular-nums outline-none"
      />
      <span className="pr-3 text-sm text-muted">{suffix}</span>
    </FieldShell>
  );
}

function FieldShell({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="mt-1.5 flex min-h-12 items-center rounded-control border border-line bg-surface focus-within:border-navy">
        {children}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm leading-relaxed text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function HouseholdOption({
  selected,
  label,
  icon,
  onSelect,
}: {
  selected: boolean;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-control border text-sm font-semibold ${
        selected ? "border-navy bg-navy text-on-navy" : "border-line bg-surface text-ink hover:border-navy"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function Dependants({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface px-3 py-2">
        <div>
          <p id="dependants-label" className="text-sm font-medium">
            Number of dependants
          </p>
          <p className="text-sm text-muted">0 to 6. Adds $600 to the floor each.</p>
        </div>
        <div className="flex items-center gap-2" role="group" aria-labelledby="dependants-label">
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full border border-line bg-paper disabled:opacity-40"
            onClick={() => onChange(Math.max(0, value - 1))}
            disabled={value <= 0}
            aria-label="Fewer dependants"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span className="w-6 text-center font-display text-2xl tabular-nums" aria-live="polite">
            {value}
          </span>
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full border border-line bg-paper disabled:opacity-40"
            onClick={() => onChange(Math.min(6, value + 1))}
            disabled={value >= 6}
            aria-label="More dependants"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        Dependants are defined as any number of children of the applicants under the age of 18.
      </p>
    </div>
  );
}

function HecsFields({
  secondIncome,
  hecs1,
  hecs2,
  monthly,
  onHecs1,
  onHecs2,
}: {
  secondIncome: boolean;
  hecs1: boolean;
  hecs2: boolean;
  monthly: number;
  onHecs1: (value: boolean) => void;
  onHecs2: (value: boolean) => void;
}) {
  const hint = !(hecs1 || (secondIncome && hecs2))
    ? "Tick if there is still a HECS-HELP debt. Lenders use the compulsory repayment, which is nil at $69,528 or below."
    : monthly > 0
      ? `Counted as ${formatAud(monthly)} a month from the 2026–27 compulsory repayment.`
      : "No compulsory repayment yet. It starts once that income is over $69,528.";
  return (
    <div>
      {secondIncome ? (
        <>
          <p id="hecs-label" className="text-sm font-medium">
            HECS-HELP debt
          </p>
          <div className="mt-1.5 flex flex-col gap-2" role="group" aria-labelledby="hecs-label">
            <HecsTick id="hecs-1" label="Applicant 1" checked={hecs1} onChange={onHecs1} />
            <HecsTick id="hecs-2" label="Applicant 2" checked={hecs2} onChange={onHecs2} />
          </div>
        </>
      ) : (
        <HecsTick id="hecs-1" label="HECS-HELP debt" checked={hecs1} onChange={onHecs1} />
      )}
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

function HecsTick({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-control border border-line bg-surface px-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5 accent-navy"
      />
      <span className="text-sm font-medium">{label}</span>
    </label>
  );
}

function HowItWorks() {
  return (
    <section className="border-t border-line pt-5">
      <h2 className="text-base font-semibold">How this works</h2>
      <div className="mt-2">
        <Details title="The 3% buffer">
          Banks test whether you could still pay if rates rise. APRA’s guidance for banks is to add 3
          percentage points to the actual rate. This estimate always does that. The buffer is not
          something you can change.
        </Details>
        <Details title="Higher of your expenses or a floor">
          Declared living costs are compared with a floor from gross income. One applicant starts at
          $1,390 a month from $27,000, and $90,000 is $2,090. A couple uses combined income, so any
          split of the same total shares one floor: $90,000 combined is $3,350, and it keeps rising
          through the higher steps. Each dependant adds $600. The higher of your figure and this floor
          is the one that counts.
        </Details>
        <Details title="Overtime, bonus and commission">
          Add one annual figure under an applicant if you want it included. Twenty per cent is taken
          off before the remainder is taxed and counted in the 6× cap. The expenses floor uses base
          pay only, so this income does not raise it.
        </Details>
        <Details title="HECS-HELP">
          Tick a HECS-HELP debt and the compulsory repayment for 2026–27 is taken off the monthly
          surplus. It is worked out on the income used for servicing, after the 20% shade on overtime,
          bonus and commission, not on the balance. There is no
          repayment at $69,528 or below. Above that, it is 15 cents per dollar over the threshold, then
          a higher band.
        </Details>
        <Details title="6× income as a second cap">
          Even with surplus income, borrowing is capped at six times combined gross income, minus
          credit card limits. The estimate is the lower of that cap and the loan the monthly surplus
          can support. Other loan repayments reduce the surplus. Card limits do both: they shrink the
          6× cap, and 3.8% of the limit is counted as a monthly repayment.
        </Details>
      </div>
    </section>
  );
}

function Details({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex items-center justify-between gap-3 py-3 text-sm font-medium">
        <span>{title}</span>
        <ChevronDown
          className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <p className="pb-3 text-sm leading-relaxed text-pretty text-muted">{children}</p>
    </details>
  );
}

function Repayment({
  title,
  amount,
  detail,
  accent = false,
}: {
  title: string;
  amount: number;
  detail: string;
  accent?: boolean;
}) {
  return (
    <div className="min-w-0 p-3 sm:p-4">
      <p className={`text-sm ${accent ? "font-semibold text-ink" : "text-muted"}`}>{title}</p>
      <p
        className={`mt-1 font-display text-2xl tracking-tight tabular-nums sm:text-3xl ${accent ? "brand-text font-extrabold" : ""}`}
      >
        {formatAud(amount)}
      </p>
      <p className="text-sm text-muted">a month, {detail}</p>
    </div>
  );
}

function BreakdownRow({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
      <dt className="text-sm">
        {label}
        {note ? <span className="mt-0.5 block text-sm text-muted">{note}</span> : null}
      </dt>
      <dd className="shrink-0 font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  type = "text",
  autoComplete,
  inputMode,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  autoComplete?: string;
  inputMode?: "text" | "tel" | "email";
  placeholder?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        inputMode={inputMode}
        placeholder={placeholder}
        value={value}
        maxLength={120}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-1.5 w-full rounded-control border bg-surface px-3 py-3 text-base outline-none ${
          error ? "border-negative" : "border-line focus:border-navy"
        }`}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-negative">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Submitted({
  name,
  capacity,
  summary,
  copied,
  onCopy,
  onEdit,
}: {
  name: string;
  capacity: number;
  summary: string;
  copied: boolean;
  onCopy: (text: string) => void;
  onEdit: () => void;
}) {
  return (
    <div className="mt-5">
      <p className="text-base leading-relaxed text-pretty">
        Thanks, {name.trim().split(/\s+/)[0]}. Your estimate of{" "}
        <span className="font-semibold tabular-nums">{formatAud(capacity)}</span> is ready to take to a
        broker. This page has not sent your details anywhere.
      </p>
      <pre className="mt-4 overflow-x-auto rounded-control bg-paper p-4 text-sm leading-relaxed whitespace-pre-wrap">
        {summary}
      </pre>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => onCopy(summary)}
          className="min-h-11 rounded-control bg-navy px-4 text-sm font-semibold text-on-navy"
        >
          {copied ? "Copied" : "Copy summary"}
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="min-h-11 rounded-control border border-line bg-surface px-4 text-sm font-semibold"
        >
          Edit details
        </button>
      </div>
    </div>
  );
}

function expensesMatchingFloor(fields: Fields): Fields {
  if (fields.expensesTouched) return fields;
  const floor = calculate({
    income1: parseAmount(fields.income1),
    income2: parseAmount(fields.income2),
    dependents: fields.dependents,
    household: fields.household,
    livingExpenses: 0,
    otherRepayments: 0,
    cardLimits: 0,
    hecs1: false,
    hecs2: false,
    proposedRate: 0,
    termYears: 30,
  }).hemFloor;
  return { ...fields, expenses: String(floor) };
}

function formatTerm(years: number): string {
  if (!Number.isFinite(years) || years <= 0) return "an unset term";
  const rounded = Math.round(years);
  return `${rounded} ${rounded === 1 ? "year" : "years"}`;
}

function validateEnquiry(enquiry: Enquiry): EnquiryErrors {
  const errors: EnquiryErrors = {};
  if (enquiry.name.trim().length < 2) errors.name = "Enter your name.";
  const phone = enquiry.mobile.replace(/[\s()-]/g, "");
  if (!/^(?:\+?61|0)4\d{8}$/.test(phone)) errors.mobile = "Enter an Australian mobile, like 0412 345 678.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enquiry.email.trim())) errors.email = "Enter a valid email address.";
  return errors;
}

function summaryText(
  enquiry: Enquiry,
  result: ReturnType<typeof calculate>,
  capacity: number,
): string {
  return [
    "How much can I borrow? — estimate",
    `Name: ${enquiry.name.trim()}`,
    `Mobile: ${enquiry.mobile.trim()}`,
    `Email: ${enquiry.email.trim()}`,
    `Estimated capacity: ${formatCapacityBand(capacity)}`,
    `Limit: ${result.limitLabel}`,
    `Repayment now: ${formatAud(result.repaymentProposed)} a month`,
    `Repayment at assessment rate: ${formatAud(result.repaymentStressed)} a month`,
    result.hecsApplied
      ? `HECS-HELP: ${result.hecsMonthly > 0 ? `${formatAud(result.hecsMonthly)} a month` : "ticked, no compulsory repayment yet"}`
      : "",
    "Estimate only. Not a loan offer or pre-approval.",
  ]
    .filter(Boolean)
    .join("\n");
}
