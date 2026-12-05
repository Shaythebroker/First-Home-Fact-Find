import { useEffect, useRef } from "react";

const EVENT_URL = "https://calendly.com/shayan-simplifinance/first-home-buyer-clarity-call";
const SCRIPT_SRC = "https://assets.calendly.com/assets/external/widget.js";

type CalendlyApi = {
  initInlineWidget: (options: {
    url: string;
    parentElement: HTMLElement;
    prefill?: {
      phone?: string;
      customAnswers?: { a1?: string };
    };
  }) => void;
};

declare global {
  interface Window {
    Calendly?: CalendlyApi;
  }
}

function loadCalendly(): Promise<void> {
  if (window.Calendly) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    const script = existing ?? document.createElement("script");
    const done = () => (window.Calendly ? resolve() : reject(new Error("Calendly did not load")));
    script.addEventListener("load", done, { once: true });
    script.addEventListener("error", () => reject(new Error("Calendly failed to load")), { once: true });
    if (!existing) {
      script.src = SCRIPT_SRC;
      script.async = true;
      document.body.appendChild(script);
    } else if (window.Calendly) {
      resolve();
    }
  });
}

/** Prefill Calendly with the Twilio-verified mobile (E.164). */
function bookingUrl(mobile: string): string {
  const url = new URL(EVENT_URL);
  url.searchParams.set("primary_color", "ee3d96");
  // Standard invitee phone field
  url.searchParams.set("phone_number", mobile);
  // Custom question #1 on this event type (if configured as mobile)
  url.searchParams.set("a1", mobile);
  return url.toString();
}

export function CalendlyEmbed({ mobile, onBooked }: { mobile: string; onBooked: () => void }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const onBookedRef = useRef(onBooked);
  onBookedRef.current = onBooked;

  useEffect(() => {
    const parent = frameRef.current;
    if (!parent) return;
    let cancelled = false;

    loadCalendly()
      .then(() => {
        if (cancelled || !parent || !window.Calendly) return;
        parent.replaceChildren();
        window.Calendly.initInlineWidget({
          url: bookingUrl(mobile),
          parentElement: parent,
          prefill: {
            phone: mobile,
            customAnswers: { a1: mobile },
          },
        });
      })
      .catch(() => {
        if (!cancelled && parent) {
          parent.textContent = "The calendar didn’t load. Refresh and try again.";
        }
      });

    return () => {
      cancelled = true;
    };
  }, [mobile]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== "https://calendly.com") return;
      const data = event.data as { event?: string } | null;
      if (data?.event === "calendly.event_scheduled") onBookedRef.current();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return <div ref={frameRef} className="calendly-frame" />;
}
