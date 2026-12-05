import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Minus, Plus } from "lucide-react";
import { DotsLoader } from "@/components/dots-loader";
import { IncomeSlider } from "@/components/income-slider";
import { QuestionFrame } from "@/components/question-frame";
import { SlidingGroup } from "@/components/sliding-group";
import { parseAmount } from "@/lib/capacity";
import { readFlow, writeFlow, type Employment } from "@/lib/flow";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ title: "Find Out What You Could Actually Afford to Buy" }],
  }),
  component: IncomeStep,
});

function IncomeStep() {
  const navigate = useNavigate();
  const [income, setIncome] = useState("100000");
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [partner, setPartner] = useState("");
  const [employment, setEmployment] = useState<Employment>("permanent");
  const [partnerEmployment, setPartnerEmployment] = useState<Employment>("permanent");
  const [dependents, setDependents] = useState(0);
  const [error, setError] = useState("");
  const [navigating, setNavigating] = useState(false);
  const partnerSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = readFlow();
    setIncome(saved.income);
    setPartner(saved.partner);
    setPartnerOpen(saved.partnerOpen);
    setEmployment(saved.employment);
    setPartnerEmployment(saved.partnerEmployment);
    setDependents(saved.dependents);
  }, []);

  useEffect(() => {
    if (!partnerOpen) return;
    const node = partnerSectionRef.current;
    if (!node) return;
    const narrow = window.matchMedia("(max-width: 640px)").matches;
    if (!narrow) return;
    const frame = window.requestAnimationFrame(() => {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [partnerOpen]);

  function continueNext() {
    if (navigating) return;
    if (parseAmount(income) <= 0) {
      setError("Enter your gross annual income.");
      return;
    }
    const saved = readFlow();
    writeFlow({
      ...saved,
      income,
      partner: partnerOpen ? partner || "0" : "0",
      partnerOpen,
      employment,
      partnerEmployment,
      dependents,
    });
    setNavigating(true);
    void navigate({ to: "/debts" });
  }

  return (
    <QuestionFrame
      step={1}
      title="Find Out What You Could Actually Afford to Buy"
      titleClassName="brand-text question-title-hero"
      lede="Answer a few quick questions about your income and situation. Your personalised purchase estimate is ready at the end."
      footer={
        <>
          {error ? (
            <p className="mt-4 text-sm font-medium text-negative" role="alert">
              {error}
            </p>
          ) : null}
          <button type="button" onClick={continueNext} className="step-next mt-8" disabled={navigating}>
            {navigating ? (
              <DotsLoader label="Loading next step" />
            ) : (
              <>
                <span>Next: your debts</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Four short steps. Your price range comes at the end.
          </p>
        </>
      }
    >
      <div>
        <p className="text-sm font-medium text-ink">Start with your income. It takes about 60 seconds.</p>
        <div className="mt-3">
          <IncomeSlider
            id="income"
            label="Your gross annual income"
            value={income}
            employment={employment}
            onChange={(value) => {
              setIncome(value);
              setError("");
            }}
            onEmployment={setEmployment}
          />
        </div>
      </div>

      {partnerOpen ? (
        <div ref={partnerSectionRef}>
          <IncomeSlider
            id="partner-income"
            label="Applicant 2 gross annual income"
            value={partner}
            employment={partnerEmployment}
            onChange={setPartner}
            onEmployment={setPartnerEmployment}
            showSelfEmployedNote={employment !== "self-employed"}
          />
          <button
            type="button"
            className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
            onClick={() => {
              setPartnerOpen(false);
              setPartner("");
            }}
          >
            <span className="grid size-8 place-items-center rounded-full border border-line bg-surface">
              <Minus className="size-4" aria-hidden="true" />
            </span>
            Remove applicant
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setPartnerOpen(true)}
          className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold"
        >
          <span className="grid size-8 place-items-center rounded-full border border-line bg-surface">
            <Plus className="size-4" aria-hidden="true" />
          </span>
          Add applicant
        </button>
      )}
      <div>
        <p className="text-sm font-medium">Dependants</p>
        <SlidingGroup selection={dependents} className="dependant-bar mt-3" role="radiogroup" aria-label="Dependants">
          {[0, 1, 2, 3, 4].map((count) => (
            <button
              key={count}
              type="button"
              role="radio"
              aria-checked={dependents === count}
              onClick={() => setDependents(count)}
            >
              <span className="choice-label">{count === 4 ? "4+" : count}</span>
            </button>
          ))}
        </SlidingGroup>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Dependants are children of the applicants under the age of 18.
        </p>
      </div>
    </QuestionFrame>
  );
}
