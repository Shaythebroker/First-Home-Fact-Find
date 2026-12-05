import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { QuestionFrame } from "@/components/question-frame";
import { parseAmount, sanitizeAmount } from "@/lib/capacity";
import { readFlow, writeFlow } from "@/lib/flow";

const SLIDER_MAX = 200_000;

export const Route = createFileRoute("/deposit")({
  head: () => ({
    meta: [{ title: "Your deposit" }],
  }),
  component: DepositStep,
});

function DepositStep() {
  const navigate = useNavigate();
  const [deposit, setDeposit] = useState("0");
  const [error, setError] = useState("");

  useEffect(() => {
    const savedDeposit = readFlow().deposit;
    setDeposit(savedDeposit === "" ? "0" : savedDeposit);
  }, []);

  function continueNext() {
    if (deposit.trim() === "") {
      setError("Enter the deposit you have saved, or 0 if you are still saving.");
      return;
    }
    const savedFlow = readFlow();
    writeFlow({ ...savedFlow, deposit });
    setError("");
    void navigate({ to: "/result" });
  }

  const amount = parseAmount(deposit);
  const sliderValue = Math.min(SLIDER_MAX, Math.max(0, amount));
  const fill = (sliderValue / SLIDER_MAX) * 100;

  return (
    <QuestionFrame
      step={3}
      title="What deposit do you have?"
      lede="How much do you have saved, or invested?"
      footer={
        <>
          {error ? (
            <p className="mt-4 text-sm font-medium text-negative" role="alert">
              {error}
            </p>
          ) : null}
          <button type="button" onClick={continueNext} className="step-next mt-8">
            <span>See your price range</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Four short steps. Government fees come off on the last page.
          </p>
          <Link to="/debts" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to debts
          </Link>
        </>
      }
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
        <input
          type="range"
          min={0}
          max={SLIDER_MAX}
          step={1000}
          value={sliderValue}
          aria-label="Deposit saved slider"
          onChange={(event) => {
            setDeposit(event.target.value);
            setError("");
          }}
          className="income-range mt-4"
          style={{
            background: `linear-gradient(90deg, #ff9a2e 0%, #ee3d96 ${fill}%, #e8e8ed ${fill}%)`,
          }}
        />
        <div className="mt-1.5 flex justify-between text-xs font-medium text-muted">
          <span>$0</span>
          <span>$200k+</span>
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">Slide up to $200k, or type more. Enter 0 if you are still saving.</p>
      </div>
    </QuestionFrame>
  );
}
