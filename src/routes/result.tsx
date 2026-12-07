import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { preloadCalendly } from "@/components/calendly-embed";
import { QuestionFrame } from "@/components/question-frame";
import { ReviewDialog } from "@/components/review-dialog";
import { calculate, capacityBand, formatAud, parseAmount } from "@/lib/capacity";
import { readFlow, writeFlow } from "@/lib/flow";
import {
  STATES,
  priceAtFivePercent,
  priceBreakdownWithScheme,
  schemeCap,
  type StateCode,
} from "@/lib/funding";

export const Route = createFileRoute("/result")({
  head: () => ({
    meta: [{ title: "You Could Buy a Home" }],
    links: [
      { rel: "preconnect", href: "https://assets.calendly.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://calendly.com", crossOrigin: "anonymous" },
      { rel: "dns-prefetch", href: "https://assets.calendly.com" },
      { rel: "dns-prefetch", href: "https://calendly.com" },
      {
        rel: "preload",
        as: "script",
        href: "https://assets.calendly.com/assets/external/widget.js",
        crossOrigin: "anonymous",
      },
    ],
  }),
  component: ResultStep,
});

function band(low: number, high: number): string {
  if (low === high) return formatAud(high);
  return `${formatAud(Math.min(low, high))} – ${formatAud(Math.max(low, high))}`;
}

function buyBetweenHeadline(low: number, high: number) {
  const min = Math.min(low, high);
  const max = Math.max(low, high);
  if (min === max) {
    return (
      <>
        You Could Buy a Home for <span className="brand-text">{formatAud(max)}</span>
      </>
    );
  }
  return (
    <>
      You Could Buy a Home Between{" "}
      <span className="brand-text">
        {formatAud(min)} - {formatAud(max)}
      </span>
    </>
  );
}

function ResultStep() {
  const [income, setIncome] = useState(100_000);
  const [partner, setPartner] = useState(0);
  const [deposit, setDeposit] = useState(0);
  const [cards, setCards] = useState(0);
  const [repayments, setRepayments] = useState(0);
  const [hecs1, setHecs1] = useState(false);
  const [hecs2, setHecs2] = useState(false);
  const [dependents, setDependents] = useState(0);
  const [state, setState] = useState<StateCode>("NSW");
  const [schemeFive, setSchemeFive] = useState(true);
  const [reviewOpen, setReviewOpen] = useState(false);

  useEffect(() => {
    const saved = readFlow();
    setIncome(parseAmount(saved.income));
    setPartner(saved.partnerOpen ? parseAmount(saved.partner) : 0);
    setCards(parseAmount(saved.cards));
    setRepayments(parseAmount(saved.repayments));
    setHecs1(saved.hecs1);
    setHecs2(saved.partnerOpen && saved.hecs2);
    setDependents(saved.dependents);
    setDeposit(parseAmount(saved.deposit));
    setState(saved.state);
    setSchemeFive(saved.schemeFive);
  }, []);

  useEffect(() => {
    const warm = () => {
      void preloadCalendly();
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warm, 400);
    return () => window.clearTimeout(timer);
  }, []);

  const figures = useMemo(() => {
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
  }, [income, partner, deposit, state, schemeFive, cards, repayments, hecs1, hecs2, dependents]);

  function chooseState(next: StateCode) {
    setState(next);
    writeFlow({ ...readFlow(), state: next });
  }

  function chooseScheme(next: boolean) {
    setSchemeFive(next);
    writeFlow({ ...readFlow(), schemeFive: next });
  }

  const cap = schemeCap(state);
  const overCap = schemeFive && (figures.schemeBlocked || figures.upper.price > cap);
  const shortOfFive = figures.assumesFive;

  return (
    <>
    <QuestionFrame
      step={4}
      title={buyBetweenHeadline(figures.lower.price, figures.upper.price)}
      lede="Your estimate is based on what you told us. On a 15-minute call, we will confirm your numbers, match you to the right lenders, and outline your next step."
      backTo="/deposit"
      backLabel="Back to deposit"
      footer={
        <p className="mt-8 text-sm leading-relaxed text-muted">
          An estimate only, not a loan offer. Fees are for an established home. Lenders use their own checks, and the
          rate you are offered is subject to a formal credit assessment.
        </p>
      }
    >
      {shortOfFive ? null : (
        <button
          type="button"
          className="step-next step-next-shine booking-cta"
          onClick={() => setReviewOpen(true)}
        >
          <span className="step-next-shine-glint" aria-hidden="true" />
          <span>Book My Free Review</span>
        </button>
      )}
      {shortOfFive ? (
        <div>
          <p className="text-sm font-semibold text-negative">
            Still needed for a 5% deposit:{" "}
            {figures.gapLow > 0 ? band(figures.gapLow, figures.gapHigh) : formatAud(figures.gapHigh)}
          </p>
          <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-ink">
            <li>See if a family member is willing to provide a gift to cover your deposit.</li>
            <li>See if a family member is willing to participate as a guarantor on the property.</li>
          </ol>
        </div>
      ) : null}
      <div>
        <h2 className="text-sm font-semibold">Further details</h2>
        <table className="result-table mt-2">
          <tbody>
            <tr>
              <th scope="row">Borrowing capacity</th>
              <td>{band(figures.low, figures.high)}</td>
            </tr>
            <tr className="result-note">
              <td colSpan={2}>
                Borrowing capacity depends on the lender, and the lender that suits you comes down to your
                circumstances.
              </td>
            </tr>
            <tr>
              <th scope="row">Deposit</th>
              <td>{formatAud(deposit)}</td>
            </tr>
            <tr>
              <th scope="row">Stamp duty</th>
              <td>{band(figures.lower.duty, figures.upper.duty)}</td>
            </tr>
            <tr className="result-note">
              <td colSpan={2}>
                <label className="duty-state">
                  <span>A waiver or discount depends on the state</span>
                  <select
                    value={state}
                    aria-label="Where are you buying?"
                    onChange={(event) => chooseState(event.target.value as StateCode)}
                  >
                    {STATES.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="mt-2">Select your state for a more accurate stamp duty figure.</p>
              </td>
            </tr>
            <tr>
              <th scope="row">Transfer and mortgage fees</th>
              <td>
                {band(
                  figures.lower.transfer + figures.lower.mortgage,
                  figures.upper.transfer + figures.upper.mortgage,
                )}
              </td>
            </tr>
            <tr>
              <th scope="row">
                <span className="inline-flex items-center gap-2">
                  LMI
                  <label className="scheme-tick">
                    <input
                      type="checkbox"
                      checked={schemeFive}
                      onChange={(event) => chooseScheme(event.target.checked)}
                    />
                    5% scheme
                  </label>
                </span>
              </th>
              <td>{band(figures.lower.lmi, figures.upper.lmi)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {figures.upper.note}
          {overCap
            ? ` The top of this range is over the ${formatAud(cap)} cap for the 5% scheme in this location, so LMI is estimated again.`
            : ""}
        </p>
      </div>
    </QuestionFrame>
    {reviewOpen ? <ReviewDialog onClose={() => setReviewOpen(false)} /> : null}
    </>
  );
}
