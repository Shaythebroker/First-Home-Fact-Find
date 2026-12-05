import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { preloadCalendly } from "@/components/calendly-embed";
import { ReviewForm } from "@/components/review-form";

export function ReviewDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef(onClose);
  const tileRef = useRef<HTMLDivElement>(null);
  const [booked, setBooked] = useState(false);
  closeRef.current = onClose;

  useEffect(() => {
    void preloadCalendly();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!booked) return;
    tileRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [booked]);

  return (
    <div
      className="review-overlay"
      // Don't dismiss on backdrop click — easy to lose MFA / Calendly mid-flow.
      // Close via the X control or Escape instead.
    >
      <div
        ref={tileRef}
        className={booked ? "review-tile review-tile-confirmed" : "review-tile"}
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-title"
      >
        <button type="button" className="review-close" onClick={onClose} aria-label="Close">
          <X className="size-4" aria-hidden="true" />
        </button>
        {booked ? (
          <>
            <h2 id="review-title" className="brand-text pr-8 font-display text-3xl leading-tight">
              Your First Home Clarity Call is Confirmed!
            </h2>
            <p className="mt-6 text-base font-semibold">During this call we will:</p>
            <ul className="review-points review-points-loose mt-4">
              <li>Look at where you are now, what you could borrow, and the next steps to get you closer to your first home.</li>
              <li>Before the call, think of the two biggest questions you have. Or have a rough idea of your income and deposit ready.</li>
              <li>We will call you on the number you provided. No need to jump on Zoom or find a link.</li>
            </ul>
            <p className="mt-6 text-base leading-relaxed">We look forward to speaking with you!</p>
          </>
        ) : (
          <>
            <h2 id="review-title" className="brand-text pr-8 font-display text-2xl leading-tight">
              On this 15 minute call, we will:
            </h2>
            <ul className="review-points mt-4">
              <li>Re-confirm your income, debts, and deposit so we can pinpoint the right option for you.</li>
              <li>Outline what you could realistically buy and where to start.</li>
              <li>Map out your next step, whether that is pre-approval, saving more, or exploring a guarantor option.</li>
            </ul>
            <div className="mt-5">
              <ReviewForm onBooked={() => setBooked(true)} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}