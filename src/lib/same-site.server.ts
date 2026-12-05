import { getRequest } from "@tanstack/react-start/server";

/**
 * Fetch-Metadata + Origin checks for public booking server functions.
 * Kept outside `@/lib/auth` so OTP does not pull the unused auth tree.
 */
export class CrossSiteRequestError extends Error {
  readonly status = 403;
  constructor() {
    super("Forbidden: cross-site request blocked");
    this.name = "CrossSiteRequestError";
  }
}

function requestHost(request: Request): string | null {
  const xf = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = xf || request.headers.get("host");
  return host ? host.toLowerCase() : null;
}

function originHost(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
}

/** Reject scripted cross-site / sibling requests (shared helper). */
export function assertSameSiteRequest(): void {
  const request = getRequest();
  if (!request) return;

  const h = request.headers;
  const site = h.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    const dest = h.get("sec-fetch-dest");
    const isTopLevelGet =
      h.get("sec-fetch-mode") === "navigate" &&
      request.method === "GET" &&
      dest !== "object" &&
      dest !== "embed";
    if (!isTopLevelGet) throw new CrossSiteRequestError();
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = h.get("origin");
    const host = requestHost(request);
    if (origin && host) {
      const fromOrigin = originHost(origin);
      if (!fromOrigin || fromOrigin !== host) throw new CrossSiteRequestError();
    }
  }
}

/**
 * Stricter gate for paid SMS / booking mutations: only same-origin browser
 * fetches with a matching Origin. Missing Fetch-Metadata is rejected so bare
 * curl/scripts cannot burn Twilio credit.
 */
export function assertBookingMutationRequest(): void {
  const request = getRequest();
  if (!request) throw new CrossSiteRequestError();

  const h = request.headers;
  if (h.get("sec-fetch-site") !== "same-origin") throw new CrossSiteRequestError();
  if (h.get("sec-fetch-mode") === "navigate") throw new CrossSiteRequestError();

  const origin = h.get("origin");
  const host = requestHost(request);
  if (!origin || !host) throw new CrossSiteRequestError();
  const fromOrigin = originHost(origin);
  if (!fromOrigin || fromOrigin !== host) throw new CrossSiteRequestError();
}
