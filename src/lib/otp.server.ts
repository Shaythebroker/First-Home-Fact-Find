import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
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
const MAX_GLOBAL_1H = 15;
const MAX_CHECK_PER_PHONE_10M = 5;
const MAX_CHALLENGE_ISSUES_PER_CALLER_1H = 30;

const PUBLIC_UNAVAILABLE = "Text verification isn’t available right now. Try again later.";
const PUBLIC_SEND_FAILED = "That code couldn’t be sent. Try again later.";
const PUBLIC_TOO_MANY = "Too many codes were sent. Try again later.";
const PUBLIC_SESSION = "This booking step expired. Close and open Book again.";

type Bucket = { times: number[] };

type ChallengeRecord = {
  phone: string | null;
  sends: number[];
};

const globalRef = globalThis as typeof globalThis & {
  __bookingOtpSecret__?: string;
  __bookingOtpLimits__?: {
    phoneSends: Map<string, Bucket>;
    challengeSends: Map<string, Bucket>;
    callerIssues: Map<string, Bucket>;
    globalSends: Bucket;
    phoneChecks: Map<string, Bucket>;
    challenges: Map<string, ChallengeRecord>;
  };
};

function limits() {
  globalRef.__bookingOtpLimits__ ??= {
    phoneSends: new Map(),
    challengeSends: new Map(),
    callerIssues: new Map(),
    globalSends: { times: [] },
    phoneChecks: new Map(),
    challenges: new Map(),
  };
  return globalRef.__bookingOtpLimits__;
}

function signingSecret(): string {
  const fromEnv = env("BETTER_AUTH_SECRET") ?? env("BOOKING_OTP_SECRET");
  if (fromEnv) return fromEnv;
  globalRef.__bookingOtpSecret__ ??= randomBytes(32).toString("hex");
  return globalRef.__bookingOtpSecret__;
}

function prune(bucket: Bucket, windowMs: number, now: number): number[] {
  bucket.times = bucket.times.filter((sent) => now - sent < windowMs);
  return bucket.times;
}

function getBucket(store: Map<string, Bucket>, key: string): Bucket {
  const existing = store.get(key);
  if (existing) return existing;
  const created: Bucket = { times: [] };
  store.set(key, created);
  return created;
}

function callerKey(): string {
  const request = getRequest();
  if (!request) return "unknown";
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return `ip:${first}`;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return `ip:${realIp}`;
  return "ip:unknown";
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

/** Mint a short-lived booking challenge cookie (not a user login). */
export async function issueBookingChallenge(): Promise<{ ok: true } | { ok: false; error: string }> {
  assertSameSiteRequest();
  const now = Date.now();
  const caller = callerKey();
  const issueBucket = getBucket(limits().callerIssues, caller);
  const recentIssues = prune(issueBucket, WINDOW_1H_MS, now);
  if (recentIssues.length >= MAX_CHALLENGE_ISSUES_PER_CALLER_1H) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }
  recentIssues.push(now);
  issueBucket.times = recentIssues;

  const id = randomBytes(16).toString("hex");
  const exp = now + CHALLENGE_TTL_MS;
  const body = `${id}.${exp}`;
  const token = `${body}.${sign(body)}`;
  limits().challenges.set(id, { phone: null, sends: [] });
  setChallengeCookie(token);
  return { ok: true };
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
  if (!limits().challenges.has(id)) {
    limits().challenges.set(id, { phone: null, sends: [] });
  }
  return { id };
}

function allowSend(
  phone: string,
  challengeId: string,
): { ok: true } | { ok: false; error: string } {
  const now = Date.now();
  const store = limits();
  const challenge = store.challenges.get(challengeId);
  if (!challenge) return { ok: false, error: PUBLIC_SESSION };
  if (challenge.phone && challenge.phone !== phone) {
    return { ok: false, error: "Use the same mobile this code was sent to, or change mobile and start again." };
  }

  const phoneBucket = getBucket(store.phoneSends, phone);
  const phoneDay = prune(phoneBucket, WINDOW_24H_MS, now);
  const phone10m = phoneDay.filter((sent) => now - sent < WINDOW_10M_MS);
  const lastPhone = phoneDay[phoneDay.length - 1];
  if (lastPhone !== undefined && now - lastPhone < MIN_INTERVAL_MS) {
    return { ok: false, error: "Wait a minute before requesting another code." };
  }
  if (phone10m.length >= MAX_PER_PHONE_10M || phoneDay.length >= MAX_PER_PHONE_24H) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }

  const challengeBucket = getBucket(store.challengeSends, challengeId);
  const challengeHour = prune(challengeBucket, WINDOW_1H_MS, now);
  if (challengeHour.length >= MAX_PER_CHALLENGE_1H) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }

  const globalHour = prune(store.globalSends, WINDOW_1H_MS, now);
  if (globalHour.length >= MAX_GLOBAL_1H) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }

  return { ok: true };
}

function recordSend(phone: string, challengeId: string): void {
  const now = Date.now();
  const store = limits();
  const challenge = store.challenges.get(challengeId);
  if (challenge) {
    challenge.phone = phone;
    challenge.sends = challenge.sends.filter((sent) => now - sent < WINDOW_1H_MS);
    challenge.sends.push(now);
  }
  prune(getBucket(store.phoneSends, phone), WINDOW_24H_MS, now).push(now);
  prune(getBucket(store.challengeSends, challengeId), WINDOW_1H_MS, now).push(now);
  prune(store.globalSends, WINDOW_1H_MS, now).push(now);
}

function allowCheck(phone: string, challengeId: string): { ok: true } | { ok: false; error: string } {
  const challenge = limits().challenges.get(challengeId);
  if (!challenge) return { ok: false, error: PUBLIC_SESSION };
  if (challenge.phone && challenge.phone !== phone) {
    return { ok: false, error: "Use the same mobile this code was sent to." };
  }
  const now = Date.now();
  const bucket = getBucket(limits().phoneChecks, phone);
  const recent = prune(bucket, WINDOW_10M_MS, now);
  if (recent.length >= MAX_CHECK_PER_PHONE_10M) {
    return { ok: false, error: PUBLIC_TOO_MANY };
  }
  recent.push(now);
  bucket.times = recent;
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
  const allowed = allowSend(phone, challenge.id);
  if (!allowed.ok) return allowed;
  const result = await twilio("/Verifications", new URLSearchParams({ To: phone, Channel: "sms" }));
  if (!result.ok) return result;
  recordSend(phone, challenge.id);
  return { ok: true };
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
  const allowed = allowCheck(phone, challenge.id);
  if (!allowed.ok) return allowed;
  const result = await twilio("/VerificationCheck", new URLSearchParams({ To: phone, Code: pin }));
  if (!result.ok) return result;
  if (result.status !== "approved") return { ok: false, error: "That code didn’t match. Try again." };
  return { ok: true, mobile: phone };
}
