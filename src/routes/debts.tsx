import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { DotsLoader } from "@/components/dots-loader";
import { QuestionFrame } from "@/components/question-frame";
import { sanitizeAmount } from "@/lib/capacity";
import { readFlow, writeFlow } from "@/lib/flow";

export const Route = createFileRoute("/debts")({
  head: () => ({
    meta: [{ title: "Your debts" }],
  }),
  component: DebtsStep,
});

function MoneyField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="mt-1.5 flex min-h-14 items-center rounded-control border border-line bg-surface focus-within:border-navy">
        <span className="pl-4 text-muted" aria-hidden="true">
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          maxLength={12}
          value={value}
          onChange={(event) => onChange(sanitizeAmount(event.target.value))}
          className="w-full bg-transparent px-3 py-4 text-lg tabular-nums outline-none"
        />
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

function DebtsStep() {
  const navigate = useNavigate();
  const [cards, setCards] = useState("0");
  const [repayments, setRepayments] = useState("0");
  const [hecs1, setHecs1] = useState(false);
  const [hecs2, setHecs2] = useState(false);
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    const saved = readFlow();
    setCards(saved.cards === "" ? "0" : saved.cards);
    setRepayments(saved.repayments === "" ? "0" : saved.repayments);
    setHecs1(saved.hecs1);
    setHecs2(saved.hecs2);
    setPartnerOpen(saved.partnerOpen);
  }, []);

  function continueNext() {
    if (navigating) return;
    const saved = readFlow();
    writeFlow({
      ...saved,
      cards: cards.trim() === "" ? "0" : cards,
      repayments: repayments.trim() === "" ? "0" : repayments,
      hecs1,
      hecs2: partnerOpen ? hecs2 : false,
    });
    setNavigating(true);
    void navigate({ to: "/deposit" });
  }

  return (
    <QuestionFrame
      step={2}
      title="Any debts to allow for?"
      lede="These reduce how much a lender will let you borrow. Leave a field at $0 if it doesn't apply."
      backTo="/"
      backLabel="Back to income"
      footer={
        <>
          <button type="button" onClick={continueNext} className="step-next mt-8" disabled={navigating}>
            {navigating ? (
              <DotsLoader label="Loading next step" />
            ) : (
              <>
                <span>Next: your deposit</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>
          <p className="mt-3 text-sm leading-relaxed text-muted">Four short steps. Your price range comes at the end.</p>
        </>
      }
    >
      <MoneyField
        id="cards"
        label="Credit card limits"
        hint="The limit, not the balance. Lenders usually count 3.8% of the limit each month."
        value={cards}
        onChange={setCards}
      />
      <MoneyField
        id="repayments"
        label="Other loan repayments, each month"
        hint="Car loans, personal loans and buy now, pay later."
        value={repayments}
        onChange={setRepayments}
      />
      <div className="flex flex-col gap-3">
        <label className="scheme-tick scheme-tick-lg">
          <input type="checkbox" checked={hecs1} onChange={(event) => setHecs1(event.target.checked)} />
          {partnerOpen ? "Your HECS-HELP debt" : "HECS-HELP debt"}
        </label>
        {partnerOpen ? (
          <label className="scheme-tick scheme-tick-lg">
            <input type="checkbox" checked={hecs2} onChange={(event) => setHecs2(event.target.checked)} />
            Applicant 2 HECS-HELP debt
          </label>
        ) : null}
        <p className="text-sm leading-relaxed text-muted">
          Tick this if a study debt is still owing. The repayment is worked out from your income.
        </p>
      </div>
    </QuestionFrame>
  );
}
