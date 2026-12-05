import { useEffect, useRef } from "react";

const EVENT_URL = "https://calendly.com/shayan-simplifinance/first-home-buyer-clarity-call";
const SCRIPT_SRC = "https://assets.calendly.com/assets/external/widget.js";

type CalendlyApi = {
  initInlineWidget: (options: {
    url: string;
    parentElement: HTMLElement;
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

function bookingUrl(): string {
  const url = new URL(EVENT_URL);
  url.searchParams.set("primary_color", "ee3d96");
  return url.toString();
}

/** Booking widget only — verified mobile stays with Twilio and is not passed to Calendly. */
export function CalendlyEmbed({ onBooked }: { onBooked: () => void }) {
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
          url: bookingUrl(),
          parentElement: parent,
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
  }, []);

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
