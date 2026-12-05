import { parseAmount, sanitizeAmount } from "@/lib/capacity";
import type { Employment } from "@/lib/flow";
import { SlidingGroup } from "@/components/sliding-group";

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
  const fill = (sliderValue / SLIDER_MAX) * 100;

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
      <input
        type="range"
        min={0}
        max={SLIDER_MAX}
        step={1000}
        value={sliderValue}
        aria-label={`${label} slider`}
        onChange={(event) => onChange(event.target.value)}
        className="income-range mt-4"
        style={{
          background: `linear-gradient(90deg, #ff9a2e 0%, #ee3d96 ${fill}%, #e8e8ed ${fill}%)`,
        }}
      />
      <div className="mt-1.5 flex justify-between text-xs font-medium text-muted">
        <span>$0</span>
        <span>$250k+</span>
      </div>
      <SlidingGroup
        selection={employment}
        className="employment-bar mt-3"
        role="radiogroup"
        aria-label={`${label} employment`}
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
