import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { formatAud, formatCapacityBand, formatPercent, parseAmount, sanitizeAmount } from "@/lib/capacity";
import {
  STATES,
  calculateFunding,
  defaultPurchasePrice,
  type PropertyKind,
  type Scheme,
  type StateCode,
} from "@/lib/funding";

type FundingSearch = {
  capacity?: number;
};

export const Route = createFileRoute("/funding")({
  head: () => ({
    meta: [{ title: "Property Funding Calculator" }],
  }),
  validateSearch: (search: Record<string, unknown>): FundingSearch => {
    const raw = Number(search.capacity);
    return { capacity: Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : undefined };
  },
  component: FundingCalculator,
});

function FundingCalculator() {
  const { capacity } = Route.useSearch();
  const locked = capacity !== undefined;
  const [state, setState] = useState<StateCode>("NSW");
  const [property, setProperty] = useState<PropertyKind>("existing");
  const [scheme, setScheme] = useState<Scheme>("five");
  const [price, setPrice] = useState(() => String(defaultPurchasePrice(capacity ?? 0)));
  const [trial, setTrial] = useState(() => (capacity !== undefined ? String(capacity) : ""));
  const trialAmount = parseAmount(trial);
  const hasTrial = trial.trim() !== "";
  const usedCapacity = hasTrial ? trialAmount : locked ? (capacity ?? 0) : Math.max(parseAmount(price), 0);

  const result = useMemo(
    () =>
      calculateFunding({
        capacity: usedCapacity,
        price: parseAmount(price),
        state,
        property,
        scheme,
      }),
    [usedCapacity, price, state, property, scheme],
  );

  function toggleScheme(next: Exclude<Scheme, "none">) {
    const resolved = scheme === next ? "none" : next;
    setScheme(resolved);
    if (locked && capacity) {
      setPrice(String(defaultPurchasePrice(capacity, resolved === "two" ? "two" : "five")));
    }
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-sm font-semibold text-muted">First home buyers</p>
        <h1 className="brand-text mt-2 w-fit font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
          Property Funding Calculator
        </h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-pretty text-muted">
          Type a purchase price to see the upfront funds, including duty, fees and whether a deposit
          scheme applies.
        </p>

        <div className="mt-8 flex flex-col gap-8">
          <div className="max-w-3xl rounded-card border border-line bg-surface p-5 sm:p-6">
            <p className="text-sm font-medium text-muted">Borrowing capacity</p>
            {locked ? (
              <>
                <p className="capacity-figure mt-1 text-4xl sm:text-5xl">{formatAud(capacity)}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Fixed from your circumstances. The calculator shows {formatCapacityBand(capacity)}. This
                  page uses the top of that range, and it is not edited here.
                </p>
                <Link to="/borrow" className="funding-cta mt-4">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Back to borrowing capacity</span>
                </Link>
              </>
            ) : (
              <>
                <p className="mt-1 font-display text-2xl font-extrabold tracking-tight">Not calculated yet</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  The loan and deposit use the borrowing figure under the purchase price. Leave it blank
                  to assume a {scheme === "two" ? "2%" : "5%"} deposit. If you do not know yours, work it
                  out first.
                </p>
                <Link to="/borrow" className="funding-cta mt-4">
                  <span>Work out your borrowing capacity</span>
                </Link>
              </>
            )}
          </div>

            <div className="max-w-3xl rounded-card border border-line bg-surface p-5 sm:p-6">
              <div className="flex flex-col gap-5">
                <SelectField
                  id="state"
                  label="State or territory"
                  value={state}
                  onChange={(value) => setState(value as StateCode)}
                  options={STATES.map((item) => ({ value: item.code, label: item.label }))}
                />
                <SelectField
                  id="property-kind"
                  label="What are you buying?"
                  value={property}
                  onChange={(value) => setProperty(value as PropertyKind)}
                  options={[
                    { value: "existing", label: "Established home" },
                    { value: "new", label: "Newly built home" },
                    { value: "construction", label: "Construction or house and land" },
                  ]}
                  hint="Grants usually need a new home or a build. Enter land plus build as one price."
                />
                <label className="block" htmlFor="purchase-price">
                  <span className="text-sm font-medium">Proposed purchase price</span>
                  <span className="mt-1.5 flex min-h-12 items-center rounded-control border border-line bg-paper focus-within:border-navy">
                    <span className="pl-3 text-muted" aria-hidden="true">
                      $
                    </span>
                    <input
                      id="purchase-price"
                      inputMode="decimal"
                      autoComplete="off"
                      spellCheck={false}
                      value={price}
                      onChange={(event) => setPrice(sanitizeAmount(event.target.value))}
                      className="w-full bg-transparent px-3 py-3 text-base tabular-nums outline-none"
                    />
                  </span>
                  <span className="mt-1.5 block text-sm leading-relaxed text-muted">
                    {locked
                      ? scheme === "two"
                        ? "Set from your borrowing capacity with a 2% deposit. You can type a different price."
                        : "Set from your borrowing capacity with a 5% deposit. You can type a different price."
                      : "Type the price you are looking at."}
                  </span>
                </label>
                <label className="block" htmlFor="trial-capacity">
                  <span className="text-sm font-medium">Borrowing capacity to test</span>
                  <span className="mt-1.5 flex min-h-12 items-center rounded-control border border-line bg-paper focus-within:border-navy">
                    <span className="pl-3 text-muted" aria-hidden="true">
                      $
                    </span>
                    <input
                      id="trial-capacity"
                      inputMode="decimal"
                      autoComplete="off"
                      spellCheck={false}
                      value={trial}
                      onChange={(event) => setTrial(sanitizeAmount(event.target.value))}
                      className="w-full bg-transparent px-3 py-3 text-base tabular-nums outline-none"
                    />
                  </span>
                  <span className="mt-1.5 block text-sm leading-relaxed text-muted">
                    {locked
                      ? "Change this to see the deposit and cash to complete if the loan were a different size. The figure above stays as calculated."
                      : "Type a figure to see what the deposit and cash to complete would be. Leave it blank to assume the scheme deposit."}
                  </span>
                </label>
                <Link to="/borrow" className="resource-link -mt-3 inline-block text-sm">
                  Back to borrowing capacity
                </Link>
              </div>
              <fieldset disabled={result.price > result.schemeCap} className="mt-5 border-t border-line pt-5">
                <legend className="text-sm font-medium">Deposit scheme</legend>
                <div className={`mt-3 flex flex-col gap-2 ${result.price > result.schemeCap ? "opacity-45" : ""}`}>
                  <SchemeTick
                    id="scheme-five"
                    checked={scheme === "five" && result.price <= result.schemeCap}
                    onChange={() => toggleScheme("five")}
                    label="5% deposit scheme"
                    hint={
                      result.price > result.schemeCap
                        ? `Unavailable. This price is over the ${formatAud(result.schemeCap)} cap for capital cities and major regional centres.`
                        : `No LMI with a 5% deposit, up to ${formatAud(result.schemeCap)} in the capital city and major regional centres.`
                    }
                  />
                  <SchemeTick
                    id="scheme-two"
                    checked={scheme === "two" && result.price <= result.schemeCap}
                    onChange={() => toggleScheme("two")}
                    label="2% deposit scheme"
                    hint={
                      result.price > result.schemeCap
                        ? `Unavailable above ${formatAud(result.schemeCap)}. Same price cap as the 5% scheme.`
                        : "For an eligible single parent or legal guardian. Also removes LMI, with the same price cap."
                    }
                  />
                </div>
                {result.schemeBlocked ? (
                  <p className="mt-3 text-sm font-medium text-negative">
                    This price is over the {formatAud(result.schemeCap)} scheme cap for {state}, so the
                    scheme is not applied.
                  </p>
                ) : null}
              </fieldset>
            </div>

            <div id="purchase-costs" className="flex flex-col-reverse overflow-hidden rounded-card border border-line bg-surface md:grid md:grid-cols-[minmax(0,1fr)_minmax(17rem,24rem)]">
              <table className="w-full text-left text-sm">
                <caption className="px-5 py-4 text-left text-base font-semibold sm:px-6">
                  Purchase costs
                </caption>
                <tbody>
                  <CostRow label="Purchase price" amount={result.price} />
                  <CostRow label="Stamp duty" amount={result.stampDuty} note={result.dutyNote} />
                  <CostRow
                    label="Land transfer fee"
                    amount={result.transferFee}
                    note="A guide to the titles-office lodgement fee. Your conveyancer confirms it."
                  />
                  <CostRow
                    label="Mortgage registration fee"
                    amount={result.mortgageFee}
                    note="A guide only."
                  />
                  <CostRow label="LMI, if it applies" amount={result.lmi} note={result.lmiNote} />
                  <CostRow
                    label="Solicitor or conveyancer"
                    amount={result.conveyancer}
                    mark={result.conveyancer > 0}
                    note="A conservative allowance of $2,000. Quotes are often lower, and the actual fee is confirmed by the solicitor."
                  />
                  <CostRow
                    label="Building and pest inspections"
                    amount={result.inspection}
                    note="A conservative allowance of $700 for both reports."
                  />
                </tbody>
              </table>
              <div
                id="funding-summary"
                className="scroll-mt-28 border-b border-ink px-5 py-5 sm:px-6 md:border-b-0 md:border-l"
              >
                <p className="text-sm font-medium text-muted">Upfront funds required</p>
                <div className="mt-1 flex items-start">
                  <p className="brand-text text-4xl sm:text-5xl" aria-describedby="upfront-note">
                    {formatAud(result.fundsToComplete)}
                  </p>
                  <a href="#upfront-note" className="capacity-mark" aria-label="Upfront funds note">
                    *
                  </a>
                </div>
                <p id="upfront-note" className="mt-2 text-sm leading-relaxed text-muted">
                  * A guide only. The total changes with the actual cost of each service, including
                  conveyancing, building and pest inspections, and other fees your solicitor or lender
                  confirms.
                </p>
                <dl className="mt-4 border-t border-line text-sm">
                  <SummaryItem label="Loan required" value={formatAud(result.loan)} />
                  <SummaryItem label="Minimum deposit" value={formatAud(result.deposit)} />
                  <SummaryItem label="Stamp duty" value={formatAud(result.stampDuty)} />
                  <SummaryItem
                    label="LVR"
                    value={result.price > 0 ? formatPercent(result.lvr * 100) : "—"}
                  />
                </dl>
              </div>
            </div>

            <div className="max-w-3xl rounded-control border border-line bg-surface px-4 py-4 sm:px-5">
              <h2 className="text-sm font-semibold">Possible grant</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">{result.grantNote}</p>
              {result.grant > 0 ? (
                <p className="mt-2 text-sm">
                  Shown as {formatAud(result.grant)}. It is not taken off the funds to complete,
                  because payment timing depends on the state and the lender.
                </p>
              ) : null}
            </div>

            <p className="max-w-3xl text-xs leading-relaxed text-muted">
              This is an estimate for education, not a stamp-duty assessment, scheme approval or loan
              offer. Duty, lodgement fees, grants and price caps change, and regional scheme caps are
              lower than the capital-city caps used here. Lenders mortgage insurance is a guide only.
              Talk to a broker before you make an offer.
            </p>

            <Link
              to="/borrow"
              hash="enquire"
              className="brand-text font-display inline-block max-w-lg text-3xl leading-[1.1] sm:text-4xl"
            >
              Ready to buy your first property?
            </Link>
          </div>
      </section>
    </main>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
      <dt className="font-medium">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function CostRow({
  label,
  amount,
  note,
  mark = false,
}: {
  label: string;
  amount: number;
  note?: string;
  mark?: boolean;
}) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="px-5 py-3 align-top font-medium sm:px-6">
        {label}
        {note ? <span className="mt-1 block font-normal leading-relaxed text-muted">{note}</span> : null}
      </th>
      <td className="px-5 py-3 text-right align-top font-semibold tabular-nums sm:px-6">
        {formatAud(amount)}
        {mark ? <span className="text-muted">*</span> : null}
      </td>
    </tr>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  hint?: string;
}) {
  return (
    <label className="block" htmlFor={id}>
      <span className="text-sm font-medium">{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 min-h-12 w-full rounded-control border border-line bg-surface px-3 text-base"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? <span className="mt-1.5 block text-sm leading-relaxed text-muted">{hint}</span> : null}
    </label>
  );
}

function SchemeTick({
  id,
  checked,
  onChange,
  label,
  hint,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label htmlFor={id} className="flex items-start gap-3 rounded-control border border-line bg-surface px-3 py-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="mt-0.5 size-5 accent-navy"
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-sm leading-relaxed text-muted">{hint}</span>
      </span>
    </label>
  );
}
