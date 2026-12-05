import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
import { getSql } from "@/lib/db";
import { env } from "@/lib/env.server";
import { toAustralianMobile } from "@/lib/phone";

const CHALLENGE_COOKIE = "__Host-booking-otp";
const CHALLENGE_TTL_MS = 30 * 60 * 1000;
const MIN_INTERVAL_MS = 60_000;
const WINDOW_10M_MS = 10 * 60 * 1000;
const WINDOW_1H_MS = 60 * 60 * 1000;
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;
const MAX_PER_PHONE_10M = 2;
const MAX_PER_PHONE_24H = 3;
const MAX_PER_CHALLENGE_1H = 3;
const MAX_GLOBAL_1H = 20;
const MAX_GLOBAL_24H = 80;
const MAX_CHECK_PER_PHONE_10M = 5;
const MAX_CHALLENGE_ISSUES_1H = 40;

const PUBLIC_UNAVAILABLE = "Text verification isn’t available right now. Try again later.";
const PUBLIC_SEND_FAILED = "That code couldn’t be sent. Try again later.";
const PUBLIC_TOO_MANY = "Too many codes were sent. Try again later.";
const PUBLIC_SESSION = "This booking step expired. Close and open Book again.";

type Sql = Awaited<ReturnType<typeof getSql>>;

const globalRef = globalThis as typeof globalThis & {
  __bookingOtpSecret__?: string;
};

function signingSecret(): string {
  const fromEnv = env("BETTER_AUTH_SECRET") ?? env("BOOKING_OTP_SECRET");
  if (fromEnv) return fromEnv;
  globalRef.__bookingOtpSecret__ ??= randomBytes(32).toString("hex");
  return globalRef.__bookingOtpSecret__;
}

function sign(payload: string): string {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function setChallengeCookie(token: string): void {
  setCookie(CHALLENGE_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(CHALLENGE_TTL_MS / 1000),
  });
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

async function boundPhone(sql: Sql, challengeId: string): Promise<string | null> {
  const rows = await sql.query<{ subject: string }>(
    "select subject from otp_events where kind = 'send' and subject like $1 order by created_at desc limit 1",
    [`${challengeId}:%`],
  );
  const subject = rows[0]?.subject;
  if (!subject) return null;
  const phone = subject.slice(challengeId.length + 1);
  return phone || null;
}

/** Mint a short-lived booking challenge cookie (not a user login). */
export async function issueBookingChallenge(): Promise<{ ok: true } | { ok: false; error: string }> {
  assertSameSiteRequest();
  try {
    const sql = await getSql();
    const issued = await countEvents(sql, "challenge", null, WINDOW_1H_MS);
    if (issued >= MAX_CHALLENGE_ISSUES_1H) {
      return { ok: false, error: PUBLIC_TOO_MANY };
    }
    const id = randomBytes(16).toString("hex");
    const exp = Date.now() + CHALLENGE_TTL_MS;
    const body = `${id}.${exp}`;
    const token = `${body}.${sign(body)}`;
    await recordEvent(sql, "challenge", id);
    setChallengeCookie(token);
    return { ok: true };
  } catch (err) {
    console.error("[otp] challenge issue failed", err);
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
}

function readChallenge(): { id: string } | { ok: false; error: string } {
  const raw = getCookie(CHALLENGE_COOKIE);
  if (!raw) return { ok: false, error: PUBLIC_SESSION };
  const parts = raw.split(".");
  if (parts.length !== 3) return { ok: false, error: PUBLIC_SESSION };
  const [id, expRaw, mac] = parts;
  if (!id || !expRaw || !mac) return { ok: false, error: PUBLIC_SESSION };
  const body = `${id}.${expRaw}`;
  if (!safeEqual(sign(body), mac)) return { ok: false, error: PUBLIC_SESSION };
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || Date.now() > exp) return { ok: false, error: PUBLIC_SESSION };
  return { id };
}

async function allowSend(
  sql: Sql,
  phone: string,
  challengeId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await boundPhone(sql, challengeId);
  if (existing && existing !== phone) {
    return { ok: false, error: "Use the same mobile this code was sent to, or change mobile and start again." };
  }

  const last = await lastEventAt(sql, "send", phone);
  if (last !== null && Date.now() - last < MIN_INTERVAL_MS) {
    return { ok: false, error: "Wait a minute before requesting another code." };
  }

  const phone10m = await countEvents(sql, "send", phone, WINDOW_10M_MS);
  const phone24h = await countEvents(sql, "send", phone, WINDOW_24H_MS);
  if (phone10m >= MAX_PER_PHONE_10M || phone24h >= MAX_PER_PHONE_24H) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }

  const challengeRows = await sql.query<{ n: number }>(
    "select count(*)::int as n from otp_events where kind = 'send' and subject like $1 and created_at >= $2::timestamptz",
    [`${challengeId}:%`, new Date(Date.now() - WINDOW_1H_MS).toISOString()],
  );
  if (Number(challengeRows[0]?.n ?? 0) >= MAX_PER_CHALLENGE_1H) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }

  const global1h = await countEvents(sql, "send", null, WINDOW_1H_MS);
  const global24h = await countEvents(sql, "send", null, WINDOW_24H_MS);
  if (global1h >= MAX_GLOBAL_1H || global24h >= MAX_GLOBAL_24H) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }

  return { ok: true };
}

async function allowCheck(
  sql: Sql,
  phone: string,
  challengeId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await boundPhone(sql, challengeId);
  if (existing && existing !== phone) {
    return { ok: false, error: "Use the same mobile this code was sent to." };
  }
  const checks = await countEvents(sql, "check", phone, WINDOW_10M_MS);
  if (checks >= MAX_CHECK_PER_PHONE_10M) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }
  return { ok: true };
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

function publicTwilioError(status: number, code?: number, message?: string): string {
  const text = message ?? "";
  if (code === 60200 || code === 21211 || /invalid.*phone|to.*invalid/i.test(text)) {
    return "Enter an Australian mobile, like 0412 345 678.";
  }
  if (code === 60205 || /landline/i.test(text)) {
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
      console.error("[otp] Twilio Verify failed", {
        httpStatus: response.status,
        code: payload?.code,
        message: payload?.message,
        path,
      });
      return {
        ok: false,
        error: publicTwilioError(response.status, payload?.code, payload?.message),
      };
    }
    return { ok: true, status: payload?.status };
  } catch (err) {
    console.error("[otp] Twilio Verify request error", err);
    return { ok: false, error: PUBLIC_SEND_FAILED };
  }
}

export async function sendVerification(
  mobile: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  assertSameSiteRequest();
  const challenge = readChallenge();
  if ("ok" in challenge) return challenge;
  const phone = toAustralianMobile(mobile);
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  try {
    const sql = await getSql();
    const allowed = await allowSend(sql, phone, challenge.id);
    if (!allowed.ok) return allowed;
    const result = await twilio("/Verifications", new URLSearchParams({ To: phone, Channel: "sms" }));
    if (!result.ok) return result;
    await recordEvent(sql, "send", phone);
    await recordEvent(sql, "send", `${challenge.id}:${phone}`);
    return { ok: true };
  } catch (err) {
    console.error("[otp] sendVerification failed", err);
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
}

export async function checkVerification(
  mobile: string,
  code: string,
): Promise<{ ok: true; mobile: string } | { ok: false; error: string }> {
  assertSameSiteRequest();
  const challenge = readChallenge();
  if ("ok" in challenge) return challenge;
  const phone = toAustralianMobile(mobile);
  const pin = code.replace(/\D/g, "");
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  if (pin.length < 4) return { ok: false, error: "Enter the code from the text." };
  try {
    const sql = await getSql();
    const allowed = await allowCheck(sql, phone, challenge.id);
    if (!allowed.ok) return allowed;
    await recordEvent(sql, "check", phone);
    const result = await twilio("/VerificationCheck", new URLSearchParams({ To: phone, Code: pin }));
    if (!result.ok) return result;
    if (result.status !== "approved") return { ok: false, error: "That code didn’t match. Try again." };
    return { ok: true, mobile: phone };
  } catch (err) {
    console.error("[otp] checkVerification failed", err);
    return { ok: false, error: PUBLIC_UNAVAILABLE };
  }
}
