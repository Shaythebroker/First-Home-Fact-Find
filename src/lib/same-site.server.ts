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
  return host ? normalizeHost(host) : null;
}

function originHost(origin: string): string | null {
  try {
    return normalizeHost(new URL(origin).host);
  } catch {
    return null;
  }
}

function normalizeHost(host: string): string {
  const lower = host.toLowerCase();
  if (lower.endsWith(":443") || lower.endsWith(":80")) {
    return lower.replace(/:(443|80)$/, "");
  }
  return lower;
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
 * Gate paid SMS / booking mutations: require a matching browser Origin and
 * reject clearly cross-site Fetch-Metadata. Allows `same-origin` and
 * `same-site` (and missing site when Origin matches) so legitimate app fetches
 * are not blocked by proxy/header quirks.
 */
export function assertBookingMutationRequest(): void {
  const request = getRequest();
  if (!request) throw new CrossSiteRequestError();

  const h = request.headers;
  const site = h.get("sec-fetch-site");
  if (site === "cross-site") throw new CrossSiteRequestError();

  const origin = h.get("origin");
  if (!origin) throw new CrossSiteRequestError();
  const fromOrigin = originHost(origin);
  if (!fromOrigin) throw new CrossSiteRequestError();

  const hosts = new Set<string>();
  const headerHost = requestHost(request);
  if (headerHost) hosts.add(headerHost);
  try {
    hosts.add(normalizeHost(new URL(request.url).host));
  } catch {
    // ignore bad request URL
  }
  if (![...hosts].some((host) => host === fromOrigin)) {
    throw new CrossSiteRequestError();
  }
}
