import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { withTransaction, type Sql } from "@/lib/db";
import { env, isWorkspacePreview } from "@/lib/env.server";
import { toAustralianMobile } from "@/lib/phone";
import { assertBookingMutationRequest } from "@/lib/same-site.server";

const CHALLENGE_TTL_MS = 30 * 60 * 1000;
const VISITOR_TTL_MS = 24 * 60 * 60 * 1000;
/** Slow automated send bursts that mint a challenge then fire SMS immediately. */
const MIN_CHALLENGE_AGE_MS = 2_500;
const MIN_INTERVAL_MS = 60_000;
const WINDOW_10M_MS = 10 * 60 * 1000;
const WINDOW_1H_MS = 60 * 60 * 1000;
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;
const RETAIN_MS = 48 * 60 * 60 * 1000;

/**
 * Per-visitor caps are keyed on a server-signed cookie — never on client IP
 * headers, which callers can forge or rotate.
 */
const MAX_PER_VISITOR_CHALLENGE_1H = 3;
const MAX_PER_VISITOR_SEND_1H = 1;
const MAX_PER_VISITOR_SEND_24H = 3;
const MAX_PER_PHONE_10M = 2;
const MAX_PER_PHONE_24H = 3;
const MAX_PER_CHALLENGE_1H = 2;
/** Global backstops if cookies are cleared / rotated. */
const MAX_GLOBAL_1H = 30;
const MAX_GLOBAL_24H = 80;
const MAX_CHECK_PER_PHONE_10M = 5;
const MAX_CHALLENGE_ISSUES_1H = 40;

const PUBLIC_UNAVAILABLE = "Text verification isn’t available right now. Try again later.";
const PUBLIC_SEND_FAILED = "That code couldn’t be sent. Try again later.";
const PUBLIC_TOO_MANY = "Too many codes were sent. Try again later.";
const PUBLIC_SESSION = "This booking step expired. Close and open Book again.";
const PUBLIC_TOO_FAST = "Give it a moment, then request the code again.";

const globalRef = globalThis as typeof globalThis & {
  __bookingOtpSecret__?: string;
};

function signingSecret(): string {
  const fromEnv = env("BOOKING_OTP_SECRET") ?? env("BETTER_AUTH_SECRET");
  if (fromEnv) return fromEnv;
  // Preview / local only — deployed apps must bind BOOKING_OTP_SECRET.
  if (isWorkspacePreview()) {
    globalRef.__bookingOtpSecret__ ??= randomBytes(32).toString("hex");
    return globalRef.__bookingOtpSecret__;
  }
  throw new Error("BOOKING_OTP_SECRET is not configured");
}

function sign(payload: string): string {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

/** HMAC digest for rate-limit subjects — never store raw mobiles. */
function digest(value: string): string {
  return createHmac("sha256", signingSecret()).update(value).digest("hex");
}

function phoneSubject(phone: string): string {
  return `p:${digest(`phone:${phone}`)}`;
}

function challengePhoneSubject(challengeId: string, phone: string): string {
  return `c:${challengeId}:${digest(`phone:${phone}`)}`;
}

function lockKey(seed: string): number {
  const hex = createHash("sha256").update(seed).digest();
  return hex.readInt32BE(0);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function requestIsHttps(): boolean {
  const request = getRequest();
  const forwarded = request?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  try {
    return Boolean(request?.url && new URL(request.url).protocol === "https:");
  } catch {
    return false;
  }
}

function hostCookie(name: string): string {
  return requestIsHttps() ? `__Host-${name}` : name;
}

function readHostCookie(name: string): string | undefined {
  return getCookie(hostCookie(name)) || getCookie(`__Host-${name}`) || getCookie(name);
}

function setHostCookie(name: string, value: string, maxAgeSec: number): void {
  const secure = requestIsHttps();
  setCookie(hostCookie(name), value, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSec,
  });
}

/**
 * Stable visitor id from a server-signed cookie. Does not read IP headers.
 * New ids are minted only when the cookie is missing or invalid.
 */
function ensureVisitorId(): string {
  const raw = readHostCookie("booking-vid");
  if (raw) {
    const parts = raw.split(".");
    if (parts.length === 3) {
      const [id, expRaw, mac] = parts;
      if (id && expRaw && mac) {
        const body = `${id}.${expRaw}`;
        const exp = Number(expRaw);
        if (safeEqual(sign(body), mac) && Number.isFinite(exp) && Date.now() <= exp) {
          return id;
        }
      }
    }
  }
  const id = randomBytes(16).toString("hex");
  const exp = Date.now() + VISITOR_TTL_MS;
  const body = `${id}.${exp}`;
  setHostCookie("booking-vid", `${body}.${sign(body)}`, Math.floor(VISITOR_TTL_MS / 1000));
  return id;
}

function visitorSubject(visitorId: string): string {
  return `v:${visitorId}`;
}

function setChallengeCookie(token: string): void {
  setHostCookie("booking-otp", token, Math.floor(CHALLENGE_TTL_MS / 1000));
}

async function purgeExpired(sql: Sql): Promise<void> {
  const cutoff = new Date(Date.now() - RETAIN_MS).toISOString();
  await sql.query("delete from otp_events where created_at < $1::timestamptz", [cutoff]);
}

async function countEvents(
  sql: Sql,
  kind: string,
  subject: string | null,
  sinceMs: number,
): Promise<number> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  if (subject) {
    const rows = await sql.query<{ n: number }>(
      "select count(*)::int as n from otp_events where kind = $1 and subject = $2 and created_at >= $3::timestamptz",
      [kind, subject, since],
    );
    return Number(rows[0]?.n ?? 0);
  }
  const rows = await sql.query<{ n: number }>(
    "select count(*)::int as n from otp_events where kind = $1 and created_at >= $2::timestamptz",
    [kind, since],
  );
  return Number(rows[0]?.n ?? 0);
}

async function lastEventAt(sql: Sql, kind: string, subject: string): Promise<number | null> {
  const rows = await sql.query<{ created_at: string }>(
    "select created_at from otp_events where kind = $1 and subject = $2 order by created_at desc limit 1",
    [kind, subject],
  );
  const raw = rows[0]?.created_at;
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

async function recordEvent(sql: Sql, kind: string, subject: string): Promise<void> {
  await sql.query("insert into otp_events (kind, subject) values ($1, $2)", [kind, subject]);
}

async function boundPhoneHash(sql: Sql, challengeId: string): Promise<string | null> {
  const rows = await sql.query<{ subject: string }>(
    "select subject from otp_events where kind = 'send_bind' and subject like $1 order by created_at desc limit 1",
    [`c:${challengeId}:%`],
  );
  const subject = rows[0]?.subject;
  if (!subject) return null;
  const prefix = `c:${challengeId}:`;
  if (!subject.startsWith(prefix)) return null;
  return subject.slice(prefix.length) || null;
}

function readChallenge(
  visitorId: string,
): { id: string; issuedAt: number } | { ok: false; error: string } {
  const raw = readHostCookie("booking-otp");
  if (!raw) return { ok: false, error: PUBLIC_SESSION };
  const parts = raw.split(".");
  // id.exp.visitorId.mac
  if (parts.length !== 4) return { ok: false, error: PUBLIC_SESSION };
  const [id, expRaw, boundVisitor, mac] = parts;
  if (!id || !expRaw || !boundVisitor || !mac) return { ok: false, error: PUBLIC_SESSION };
  if (boundVisitor !== visitorId) return { ok: false, error: PUBLIC_SESSION };
  const body = `${id}.${expRaw}.${boundVisitor}`;
  if (!safeEqual(sign(body), mac)) return { ok: false, error: PUBLIC_SESSION };
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || Date.now() > exp) return { ok: false, error: PUBLIC_SESSION };
  return { id, issuedAt: exp - CHALLENGE_TTL_MS };
}

function credentials():
  | { ok: true; sid: string; token: string; service: string }
  | { ok: false; error: string } {
  const sid = env("TWILIO_ACCOUNT_SID");
  const token = env("TWILIO_AUTH_TOKEN");
  const service = env("TWILIO_VERIFY_SERVICE_SID");
  if (!sid || !token || !service) {
    console.error("[otp] Twilio credentials missing");
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
  if (!/^AC[0-9a-f]{32}$/i.test(sid) || !/^VA[0-9a-f]{32}$/i.test(service) || token.length < 16) {
    console.error("[otp] Twilio credentials failed format checks", {
      sidPrefix: sid.slice(0, 2),
      servicePrefix: service.slice(0, 2),
      tokenLength: token.length,
    });
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
  return { ok: true, sid, token, service };
}

function publicTwilioError(status: number, code?: number): string {
  if (code === 60200 || code === 21211) {
    return "Enter an Australian mobile, like 0412 345 678.";
  }
  if (code === 60205) {
    return "That number can’t receive texts. Enter a mobile number.";
  }
  if (code === 60203 || status === 429) {
    return PUBLIC_TOO_MANY;
  }
  return PUBLIC_SEND_FAILED;
}

async function twilio(
  path: string,
  body: URLSearchParams,
): Promise<{ ok: true; status?: string } | { ok: false; error: string }> {
  const keys = credentials();
  if (!keys.ok) return keys;
  try {
    const response = await fetch(`https://verify.twilio.com/v2/Services/${keys.service}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${keys.sid}:${keys.token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const payload = (await response.json().catch(() => null)) as
      | { status?: string; message?: string; code?: number }
      | null;
    if (!response.ok) {
      // Never log Twilio's message text — it can include the submitted number.
      console.error("[otp] Twilio Verify failed", {
        httpStatus: response.status,
        code: payload?.code ?? null,
        path,
      });
      return {
        ok: false,
        error: publicTwilioError(response.status, payload?.code),
      };
    }
    return { ok: true, status: payload?.status };
  } catch (err) {
    console.error("[otp] Twilio Verify request error", {
      name: err instanceof Error ? err.name : "Error",
    });
    return { ok: false, error: PUBLIC_SEND_FAILED };
  }
}

/** Mint a short-lived booking challenge cookie (not a user login). */
export async function issueBookingChallenge(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    assertBookingMutationRequest();
  } catch {
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
  try {
    const visitorId = ensureVisitorId();
    const visitor = visitorSubject(visitorId);
    return await withTransaction(async (sql) => {
      await sql.query("select pg_advisory_xact_lock($1)", [lockKey(`challenge:${visitor}`)]);
      await purgeExpired(sql);

      const visitorHour = await countEvents(sql, "challenge_v", visitor, WINDOW_1H_MS);
      if (visitorHour >= MAX_PER_VISITOR_CHALLENGE_1H) {
        return { ok: false, error: PUBLIC_TOO_MANY };
      }
      const issued = await countEvents(sql, "challenge", null, WINDOW_1H_MS);
      if (issued >= MAX_CHALLENGE_ISSUES_1H) {
        return { ok: false, error: PUBLIC_TOO_MANY };
      }

      const id = randomBytes(16).toString("hex");
      const exp = Date.now() + CHALLENGE_TTL_MS;
      const body = `${id}.${exp}.${visitorId}`;
      const token = `${body}.${sign(body)}`;
      await recordEvent(sql, "challenge", id);
      await recordEvent(sql, "challenge_v", visitor);
      setChallengeCookie(token);
      return { ok: true };
    });
  } catch (err) {
    const pg = err as { code?: string; message?: string };
    console.error("[otp] challenge issue failed", {
      name: err instanceof Error ? err.name : "Error",
      code: typeof pg.code === "string" ? pg.code : null,
      message: err instanceof Error ? err.message.slice(0, 160) : "Error",
    });
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
}

/**
 * Reserve a send slot under lock, then call Twilio. The reservation is recorded
 * before the paid SMS so parallel requests cannot bypass the counters.
 */
export async function sendVerification(
  mobile: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    assertBookingMutationRequest();
  } catch {
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
  const visitorId = ensureVisitorId();
  const challenge = readChallenge(visitorId);
  if ("ok" in challenge) return challenge;
  if (Date.now() - challenge.issuedAt < MIN_CHALLENGE_AGE_MS) {
    return { ok: false, error: PUBLIC_TOO_FAST };
  }
  const phone = toAustralianMobile(mobile);
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };

  const phoneKey = phoneSubject(phone);
  const challengePhoneKey = challengePhoneSubject(challenge.id, phone);
  const visitor = visitorSubject(visitorId);
  const phoneHash = digest(`phone:${phone}`);

  try {
    const reserved = await withTransaction(async (sql) => {
      await sql.query("select pg_advisory_xact_lock($1)", [lockKey(`send:${phoneKey}`)]);
      await purgeExpired(sql);

      const existingHash = await boundPhoneHash(sql, challenge.id);
      if (existingHash && existingHash !== phoneHash) {
        return {
          ok: false as const,
          error: "Use the same mobile this code was sent to, or change mobile and start again.",
        };
      }

      const last = await lastEventAt(sql, "send", phoneKey);
      if (last !== null && Date.now() - last < MIN_INTERVAL_MS) {
        return { ok: false as const, error: "Wait a minute before requesting another code." };
      }

      const phone10m = await countEvents(sql, "send", phoneKey, WINDOW_10M_MS);
      const phone24h = await countEvents(sql, "send", phoneKey, WINDOW_24H_MS);
      if (phone10m >= MAX_PER_PHONE_10M || phone24h >= MAX_PER_PHONE_24H) {
        return { ok: false as const, error: PUBLIC_TOO_MANY };
      }

      const challengeRows = await sql.query<{ n: number }>(
        "select count(*)::int as n from otp_events where kind = 'send_bind' and subject like $1 and created_at >= $2::timestamptz",
        [`c:${challenge.id}:%`, new Date(Date.now() - WINDOW_1H_MS).toISOString()],
      );
      if (Number(challengeRows[0]?.n ?? 0) >= MAX_PER_CHALLENGE_1H) {
        return { ok: false as const, error: PUBLIC_TOO_MANY };
      }

      const visitor1h = await countEvents(sql, "send_v", visitor, WINDOW_1H_MS);
      const visitor24h = await countEvents(sql, "send_v", visitor, WINDOW_24H_MS);
      if (visitor1h >= MAX_PER_VISITOR_SEND_1H || visitor24h >= MAX_PER_VISITOR_SEND_24H) {
        return { ok: false as const, error: PUBLIC_TOO_MANY };
      }

      const global1h = await countEvents(sql, "send", null, WINDOW_1H_MS);
      const global24h = await countEvents(sql, "send", null, WINDOW_24H_MS);
      if (global1h >= MAX_GLOBAL_1H || global24h >= MAX_GLOBAL_24H) {
        return { ok: false as const, error: PUBLIC_TOO_MANY };
      }

      // Reserve before the paid Twilio call so concurrent requests see the slot.
      await recordEvent(sql, "send", phoneKey);
      await recordEvent(sql, "send_bind", challengePhoneKey);
      await recordEvent(sql, "send_v", visitor);
      return { ok: true as const };
    });

    if (!reserved.ok) return reserved;

    const result = await twilio("/Verifications", new URLSearchParams({ To: phone, Channel: "sms" }));
    if (!result.ok) return result;
    return { ok: true };
  } catch (err) {
    console.error("[otp] sendVerification failed", {
      name: err instanceof Error ? err.name : "Error",
    });
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
}

export async function checkVerification(
  mobile: string,
  code: string,
): Promise<{ ok: true; mobile: string } | { ok: false; error: string }> {
  try {
    assertBookingMutationRequest();
  } catch {
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
  const visitorId = ensureVisitorId();
  const challenge = readChallenge(visitorId);
  if ("ok" in challenge) return challenge;
  const phone = toAustralianMobile(mobile);
  const pin = code.replace(/\D/g, "");
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  if (pin.length < 4) return { ok: false, error: "Enter the code from the text." };

  const phoneKey = phoneSubject(phone);
  const phoneHash = digest(`phone:${phone}`);

  try {
    const allowed = await withTransaction(async (sql) => {
      await sql.query("select pg_advisory_xact_lock($1)", [lockKey(`check:${phoneKey}`)]);
      await purgeExpired(sql);

      const existingHash = await boundPhoneHash(sql, challenge.id);
      if (existingHash && existingHash !== phoneHash) {
        return { ok: false as const, error: "Use the same mobile this code was sent to." };
      }
      const checks = await countEvents(sql, "check", phoneKey, WINDOW_10M_MS);
      if (checks >= MAX_CHECK_PER_PHONE_10M) {
        return { ok: false as const, error: PUBLIC_TOO_MANY };
      }
      await recordEvent(sql, "check", phoneKey);
      return { ok: true as const };
    });
    if (!allowed.ok) return allowed;

    const result = await twilio("/VerificationCheck", new URLSearchParams({ To: phone, Code: pin }));
    if (!result.ok) return result;
    if (result.status !== "approved") return { ok: false, error: "That code didn’t match. Try again." };
    return { ok: true, mobile: phone };
  } catch (err) {
    console.error("[otp] checkVerification failed", {
      name: err instanceof Error ? err.name : "Error",
    });
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
}
