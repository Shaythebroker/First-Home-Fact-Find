import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { STEPS } from "@/lib/flow";

export function QuestionFrame({
  step,
  title,
  titleClassName,
  lede,
  backTo,
  backLabel = "Back",
  children,
  footer,
}: {
  step: number;
  title: ReactNode;
  /** Extra classes for the step heading (e.g. first-page brand treatment). */
  titleClassName?: string;
  lede: string;
  /** Shown as a floating control from step 2 onward so mobile sliders don’t fight edge-swipe back. */
  backTo?: "/" | "/debts" | "/deposit" | "/result";
  backLabel?: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className="question-shell min-h-screen bg-paper text-ink">
      <header className="question-page-header">
        <div className="question-page-brand">
          <p className="text-sm font-medium text-ink md:text-base">Powered by</p>
          <img src="/simpli-logo.png?v=plain" alt="Simpli Finance" className="h-7 w-auto md:h-8" />
        </div>
      </header>

      <div className="question-progress" aria-label="Progress">
        <div className="step-track">
          {STEPS.map((name, index) => (
            <span
              key={name}
              data-state={index < step - 1 ? "done" : index === step - 1 ? "current" : "upcoming"}
            />
          ))}
        </div>
        <p className="question-progress-label mt-3 text-sm font-medium text-muted md:text-base">
          Step {step} of {STEPS.length}
        </p>
      </div>

      <div className="question-frame mx-auto flex w-full flex-col">
        <div className="question-frame-main">
          <h1
            className={[
              "question-frame-title font-display text-4xl font-extrabold leading-[1.05] tracking-tight md:text-5xl",
              titleClassName,
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {title}
          </h1>
          <p className="question-frame-lede text-lg leading-relaxed text-pretty text-muted md:text-xl">
            {lede}
          </p>

          <div className="question-frame-fields flex flex-col gap-6 md:gap-7">{children}</div>
        </div>

        <div className="question-frame-footer">
          {footer}
          <p className="mt-8 text-sm text-muted">
            <Link
              to="/privacy"
              className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2"
            >
              Privacy notice
            </Link>
          </p>
        </div>
      </div>

      {backTo && step > 1 ? (
        <Link to={backTo} className="floating-back" aria-label={backLabel}>
          <ArrowLeft className="size-5" aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
      ) : null}
    </main>
  );
}
