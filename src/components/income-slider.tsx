import { AmountRange } from "@/components/amount-range";
import { SlidingGroup } from "@/components/sliding-group";
import { parseAmount, sanitizeAmount } from "@/lib/capacity";
import type { Employment } from "@/lib/flow";

const SLIDER_MAX = 250_000;

const EMPLOYMENT_OPTIONS: { id: Employment; label: string }[] = [
  { id: "permanent", label: "Permanent" },
  { id: "casual", label: "Casual" },
  { id: "self-employed", label: "Self-Employed" },
];

export function IncomeSlider({
  id,
  label,
  value,
  employment,
  onChange,
  onEmployment,
  showSelfEmployedNote = true,
}: {
  id: string;
  label: string;
  value: string;
  employment: Employment;
  onChange: (value: string) => void;
  onEmployment: (value: Employment) => void;
  showSelfEmployedNote?: boolean;
}) {
  const amount = parseAmount(value);
  const sliderValue = Math.min(SLIDER_MAX, Math.max(0, amount));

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
      <AmountRange
        min={0}
        max={SLIDER_MAX}
        step={1000}
        value={sliderValue}
        aria-label={`${label} slider`}
        className="amount-range-narrow"
        onChange={(next) => onChange(String(next))}
      />
      <div className="amount-range-narrow-labels mt-1.5 flex justify-between text-xs font-medium text-muted">
        <span>$0</span>
        <span>$250k+</span>
      </div>
      <p className="mt-3 text-sm font-medium text-ink">Employment status</p>
      <SlidingGroup
        selection={employment}
        className="employment-bar mt-2"
        role="radiogroup"
        aria-label={`${label} employment status`}
      >
        {EMPLOYMENT_OPTIONS.map((option) => {
          const selected = employment === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onEmployment(option.id)}
            >
              <span className="choice-label">{option.label}</span>
            </button>
          );
        })}
      </SlidingGroup>
      {employment === "self-employed" && showSelfEmployedNote ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Self-employed income is assessed differently by lenders. Your result will be a starting estimate. The next
          step is a quick review call.
        </p>
      ) : null}
      <p className="mt-1.5 text-sm leading-relaxed text-muted">Before tax. Slide up to $250k, or type more.</p>
    </div>
  );
}
