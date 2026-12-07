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
      <div className="question-frame mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 py-8 sm:px-6 sm:py-12 md:max-w-xl lg:max-w-2xl lg:px-8 lg:py-16">
        <div className="flex items-center gap-3">
          <p className="text-sm font-medium text-ink md:text-base">Powered by</p>
          <img src="/simpli-logo.png?v=plain" alt="Simpli Finance" className="h-7 w-auto md:h-8" />
        </div>

        <div className="mt-8" aria-label="Progress">
          <div className="step-track">
            {STEPS.map((name, index) => (
              <span
                key={name}
                data-state={index < step - 1 ? "done" : index === step - 1 ? "current" : "upcoming"}
              />
            ))}
          </div>
          <p className="mt-3 text-sm font-medium text-muted md:text-base">
            Step {step} of {STEPS.length}
          </p>
        </div>

        <h1
          className={[
            "mt-6 font-display text-4xl font-extrabold leading-[1.05] tracking-tight md:text-5xl",
            titleClassName,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {title}
        </h1>
        <p className="mt-3 text-lg leading-relaxed text-pretty text-muted md:text-xl">{lede}</p>

        <div className="mt-8 flex flex-col gap-6 md:gap-7">{children}</div>
        {footer}
        <p className="mt-8 text-sm text-muted">
          <Link to="/privacy" className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2">
            Privacy notice
          </Link>
        </p>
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
