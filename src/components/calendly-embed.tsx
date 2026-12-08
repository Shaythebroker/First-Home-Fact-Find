import { useEffect, useRef, useState } from "react";

export const CALENDLY_EVENT_URL =
  "https://calendly.com/shayan-simplifinance/first-home-buyer-clarity-call";
const SCRIPT_SRC = "https://assets.calendly.com/assets/external/widget.js";
const PRECONNECT_ORIGINS = ["https://assets.calendly.com", "https://calendly.com"] as const;

type CalendlyApi = {
  initInlineWidget: (options: {
    url: string;
    parentElement: HTMLElement;
    prefill?: {
      name?: string;
      email?: string;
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

let scriptPromise: Promise<void> | null = null;

function ensurePreconnect(): void {
  if (typeof document === "undefined") return;
  for (const href of PRECONNECT_ORIGINS) {
    if (document.querySelector(`link[data-calendly-preconnect="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = href;
    link.crossOrigin = "anonymous";
    link.dataset.calendlyPreconnect = href;
    document.head.appendChild(link);

    const dns = document.createElement("link");
    dns.rel = "dns-prefetch";
    dns.href = href;
    dns.dataset.calendlyPreconnect = `${href}-dns`;
    document.head.appendChild(dns);
  }
}

function ensureScriptPreload(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector(`link[data-calendly-preload="${SCRIPT_SRC}"]`)) return;
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "script";
  link.href = SCRIPT_SRC;
  link.crossOrigin = "anonymous";
  link.dataset.calendlyPreload = SCRIPT_SRC;
  document.head.appendChild(link);
}

/** Start DNS/TLS + widget.js early so the booking iframe can mount immediately after MFA. */
export function preloadCalendly(): Promise<void> {
  ensurePreconnect();
  ensureScriptPreload();
  return loadCalendlyScript();
}

function loadCalendlyScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.Calendly) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    const finish = () => {
      if (window.Calendly) {
        resolve();
        return;
      }
      scriptPromise = null;
      reject(new Error("Calendly did not load"));
    };
    const fail = () => {
      scriptPromise = null;
      reject(new Error("Calendly failed to load"));
    };

    if (existing) {
      if (window.Calendly) {
        resolve();
        return;
      }
      existing.addEventListener("load", finish, { once: true });
      existing.addEventListener("error", fail, { once: true });
      // Script may already have finished before listeners attached.
      if (
        existing.dataset.calendlyReady === "1" ||
        existing.getAttribute("data-loaded") === "true"
      ) {
        finish();
      }
      return;
    }

    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.addEventListener(
      "load",
      () => {
        script.dataset.calendlyReady = "1";
        finish();
      },
      { once: true },
    );
    script.addEventListener("error", fail, { once: true });
    document.body.appendChild(script);
  });

  return scriptPromise;
}

/** Prefill Calendly with the Twilio-verified mobile (E.164). */
function bookingUrl(mobile: string): string {
  const url = new URL(CALENDLY_EVENT_URL);
  url.searchParams.set("primary_color", "ee3d96");
  url.searchParams.set("hide_gdpr_banner", "1");
  // Standard invitee phone field
  url.searchParams.set("phone_number", mobile);
  // Custom question #1 on this event type (if configured as mobile)
  url.searchParams.set("a1", mobile);
  return url.toString();
}

function warmEmbedUrl(): string {
  const url = new URL(CALENDLY_EVENT_URL);
  url.searchParams.set("primary_color", "ee3d96");
  url.searchParams.set("hide_gdpr_banner", "1");
  if (typeof window !== "undefined") {
    url.searchParams.set("embed_domain", window.location.hostname);
    url.searchParams.set("embed_type", "Inline");
  }
  return url.toString();
}

/** Invisible warm-up so Calendly’s embed assets are cached during MFA. */
export function CalendlyWarmup() {
  useEffect(() => {
    void preloadCalendly();
  }, []);

  return (
    <iframe
      title=""
      aria-hidden
      tabIndex={-1}
      src={warmEmbedUrl()}
      className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
    />
  );
}

export function CalendlyEmbed({
  name,
  email,
  mobile,
  onBooked,
}: {
  name: string;
  email: string;
  mobile: string;
  onBooked: () => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const onBookedRef = useRef(onBooked);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  onBookedRef.current = onBooked;

  useEffect(() => {
    void preloadCalendly();
  }, []);

  useEffect(() => {
    const parent = frameRef.current;
    if (!parent) return;
    let cancelled = false;
    setStatus("loading");

    loadCalendlyScript()
      .then(() => {
        if (cancelled || !parent || !window.Calendly) return;
        parent.replaceChildren();
        window.Calendly.initInlineWidget({
          url: bookingUrl(mobile),
          parentElement: parent,
          prefill: {
            name,
            email,
            phone: mobile,
            customAnswers: { a1: mobile },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [name, email, mobile]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== "https://calendly.com") return;
      const data = event.data as { event?: string } | null;
      const name = data?.event;
      if (!name) return;
      if (
        name === "calendly.event_type_viewed" ||
        name === "calendly.profile_page_viewed" ||
        name === "calendly.date_and_time_selected" ||
        name === "calendly.page_height"
      ) {
        setStatus("ready");
      }
      if (name === "calendly.event_scheduled") onBookedRef.current();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Fallback if Calendly never posts a view event (some embeds skip it).
  useEffect(() => {
    if (status !== "loading") return;
    const timer = window.setTimeout(() => {
      const iframe = frameRef.current?.querySelector("iframe");
      if (iframe) setStatus("ready");
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [status, mobile]);

  if (status === "error") {
    return (
      <p className="rounded-control border border-line bg-paper px-3 py-4 text-sm text-negative">
        The calendar didn’t load. Refresh and try again.
      </p>
    );
  }

  return (
    <div className="relative">
      {status === "loading" ? (
        <div className="calendly-frame calendly-frame-loading" aria-live="polite" aria-busy="true">
          <div className="calendly-loading-copy">
            <span className="calendly-loading-pulse" aria-hidden />
            <p className="text-sm font-semibold text-ink">Loading available times…</p>
            <p className="mt-1 text-sm text-muted">This usually takes a couple of seconds.</p>
          </div>
        </div>
      ) : null}
      <div
        ref={frameRef}
        className={
          status === "loading" ? "calendly-frame calendly-frame-pending" : "calendly-frame"
        }
      />
    </div>
  );
}
