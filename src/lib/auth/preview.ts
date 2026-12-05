/**
 * Live-preview auth host allowlist (server-only — NEVER import from the client).
 *
 * Per-app OAuth client id/secret must come from environment
 * (`GROK_AUTH_CLIENT_ID` / `GROK_AUTH_CLIENT_SECRET`). A shared preview client
 * secret must never ship in source.
 */

/** The shared auth broker issuer (OIDC discovery lives under it). */
export const GROK_ISSUER_DEFAULT = "https://auth.grok.me";

/**
 * Host patterns whose callbacks a preview deploy may accept. Better Auth derives
 * the live preview's real origin from the request host and validates it against
 * this list (wildcard-matched).
 */
export const PREVIEW_ALLOWED_HOSTS = ["*.grok-sandbox.com"] as const;
