import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { AmountRange } from "@/components/amount-range";
import { DotsLoader } from "@/components/dots-loader";
import { QuestionFrame } from "@/components/question-frame";
import { parseAmount, sanitizeAmount } from "@/lib/capacity";
import { readFlow, writeFlow } from "@/lib/flow";

const SLIDER_MAX = 200_000;

export const Route = createFileRoute("/deposit")({
  head: () => ({
    meta: [{ title: "How Much Have You Saved So Far?" }],
  }),
  component: DepositStep,
});

function DepositStep() {
  const navigate = useNavigate();
  const [deposit, setDeposit] = useState("0");
  const [error, setError] = useState("");
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    const savedDeposit = readFlow().deposit;
    setDeposit(savedDeposit === "" ? "0" : savedDeposit);
  }, []);

  function continueNext() {
    if (navigating) return;
    if (deposit.trim() === "") {
      setError("Enter the deposit you have saved, or 0 if you are still saving.");
      return;
    }
    const savedFlow = readFlow();
    writeFlow({ ...savedFlow, deposit });
    setError("");
    setNavigating(true);
    void navigate({ to: "/result" });
  }

  const amount = parseAmount(deposit);
  const sliderValue = Math.min(SLIDER_MAX, Math.max(0, amount));

  return (
    <QuestionFrame
      step={3}
      title="How Much Have You Saved So Far?"
      lede="Slide to what you've saved or invested so far. Enter 0 if you are still saving."
      footer={
        <>
          {error ? (
            <p className="mt-4 text-sm font-medium text-negative" role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={continueNext}
            className="step-next step-next-shine mt-8"
            disabled={navigating}
          >
            <span className="step-next-shine-glint" aria-hidden="true" />
            {navigating ? (
              <DotsLoader label="Loading your price range" />
            ) : (
              <>
                <span>See your price range</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Four short steps. Government fees come off on the last page.
          </p>
        </>
      }
      backTo="/debts"
      backLabel="Back to debts"
    >
      <div>
        <label htmlFor="deposit" className="text-sm font-medium">
          Deposit saved
        </label>
        <div className="mt-1.5 flex min-h-14 items-center rounded-control border border-line bg-surface focus-within:border-navy">
          <span className="pl-4 text-muted" aria-hidden="true">
            $
          </span>
          <input
            id="deposit"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            maxLength={12}
            value={deposit}
            onChange={(event) => {
              setDeposit(sanitizeAmount(event.target.value));
              setError("");
            }}
            className="w-full bg-transparent px-3 py-4 text-lg tabular-nums outline-none"
          />
        </div>
        <AmountRange
          min={0}
          max={SLIDER_MAX}
          step={1000}
          value={sliderValue}
          aria-label="Deposit saved slider"
          className="amount-range-narrow"
          onChange={(next) => {
            setDeposit(String(next));
            setError("");
          }}
        />
        <div className="amount-range-narrow-labels mt-1.5 flex justify-between text-xs font-medium text-muted">
          <span>$0</span>
          <span>$200k+</span>
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">Slide up to $200k, or type more. Enter 0 if you are still saving.</p>
      </div>
    </QuestionFrame>
  );
}
