import { getRequest } from "@tanstack/react-start/server";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
import { env } from "@/lib/env.server";
import { toAustralianMobile } from "@/lib/phone";

const MIN_INTERVAL_MS = 60_000;
const WINDOW_10M_MS = 10 * 60 * 1000;
const WINDOW_1H_MS = 60 * 60 * 1000;
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;
const MAX_PER_PHONE_10M = 2;
const MAX_PER_PHONE_24H = 4;
const MAX_PER_IP_1H = 5;
const MAX_GLOBAL_1H = 20;
const MAX_CHECK_PER_PHONE_10M = 6;

type Bucket = { times: number[] };

const phoneSends = new Map<string, Bucket>();
const ipSends = new Map<string, Bucket>();
const globalSends: Bucket = { times: [] };
const phoneChecks = new Map<string, Bucket>();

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

function allowSend(phone: string, caller: string): { ok: true } | { ok: false; error: string } {
  const now = Date.now();
  const phoneBucket = getBucket(phoneSends, phone);
  const phoneRecentDay = prune(phoneBucket, WINDOW_24H_MS, now);
  const phoneRecent10m = phoneRecentDay.filter((sent) => now - sent < WINDOW_10M_MS);
  const lastSend = phoneRecentDay[phoneRecentDay.length - 1];

  if (lastSend !== undefined && now - lastSend < MIN_INTERVAL_MS) {
    return { ok: false, error: "Wait a minute before requesting another code." };
  }
  if (phoneRecent10m.length >= MAX_PER_PHONE_10M) {
    return { ok: false, error: "Too many codes were sent to this mobile. Try again later." };
  }
  if (phoneRecentDay.length >= MAX_PER_PHONE_24H) {
    return { ok: false, error: "This mobile has reached today’s code limit." };
  }

  const ipBucket = getBucket(ipSends, caller);
  const ipRecent = prune(ipBucket, WINDOW_1H_MS, now);
  if (ipRecent.length >= MAX_PER_IP_1H) {
    return { ok: false, error: "Too many code requests from this connection. Try again later." };
  }

  const globalRecent = prune(globalSends, WINDOW_1H_MS, now);
  if (globalRecent.length >= MAX_GLOBAL_1H) {
    return { ok: false, error: "Code sending is temporarily paused. Try again later." };
  }

  return { ok: true };
}

function recordSend(phone: string, caller: string): void {
  const now = Date.now();
  const phoneBucket = getBucket(phoneSends, phone);
  prune(phoneBucket, WINDOW_24H_MS, now).push(now);
  const ipBucket = getBucket(ipSends, caller);
  prune(ipBucket, WINDOW_1H_MS, now).push(now);
  prune(globalSends, WINDOW_1H_MS, now).push(now);
}

function allowCheck(phone: string): { ok: true } | { ok: false; error: string } {
  const now = Date.now();
  const bucket = getBucket(phoneChecks, phone);
  const recent = prune(bucket, WINDOW_10M_MS, now);
  if (recent.length >= MAX_CHECK_PER_PHONE_10M) {
    return { ok: false, error: "Too many code checks. Wait a few minutes and try again." };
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
    return { ok: false, error: "Text verification isn't set up yet. Add the Twilio secrets and redeploy." };
  }
  if (!/^AC[0-9a-f]{32}$/i.test(sid)) {
    return {
      ok: false,
      error: "Twilio Account SID looks wrong (it should start with AC). Check the secret value.",
    };
  }
  if (!/^VA[0-9a-f]{32}$/i.test(service)) {
    return {
      ok: false,
      error: "Twilio Verify Service SID looks wrong (it should start with VA). Check the secret value.",
    };
  }
  if (token.length < 16) {
    return { ok: false, error: "Twilio Auth Token looks too short. Check the secret value." };
  }
  return { ok: true, sid, token, service };
}

function explainTwilioFailure(status: number, code?: number, message?: string): string {
  const text = message ?? "";
  const lower = text.toLowerCase();

  if (status === 401 || code === 20003) {
    return "Twilio rejected the Account SID or Auth Token (error 20003). Recheck those secrets.";
  }
  if (status === 404 || code === 20404) {
    return "Twilio Verify Service SID was not found (error 20404). Use a SID that starts with VA.";
  }
  if (code === 60200 || code === 21211 || /invalid.*phone|to.*invalid/i.test(text)) {
    return "Twilio rejected that mobile number. Use a real Australian mobile like 0412 345 678.";
  }
  if (code === 60203) {
    return "Twilio has rate-limited this number. Wait a few minutes and try again.";
  }
  if (code === 21608) {
    return "Twilio blocked an unverified number (error 21608). On an upgraded account this usually means the Primary Customer Profile isn’t approved yet in Trust Hub — or the Account SID/Auth Token secrets are still from a trial project. Verify the test mobile in Console, or finish PCP approval.";
  }
  if (/unverified|trial/i.test(lower) && /upgrade|compliance|profile|verified/i.test(lower)) {
    return "Twilio still treats this send as restricted. Confirm the app secrets are the live Account SID/Auth Token, and that Trust Hub’s Primary Customer Profile is approved.";
  }
  if (code === 21408 || /geo|permission|not enabled|region/i.test(lower)) {
    return "SMS to Australia isn’t enabled on this Twilio account yet. Turn on Australia in Messaging Geographic Permissions.";
  }
  if (code === 60205 || /landline/i.test(lower)) {
    return "That number can’t receive SMS. Enter a mobile number.";
  }

  const detail = [code ? `Twilio ${code}` : `HTTP ${status}`, text.slice(0, 120)].filter(Boolean).join(": ");
  return detail
    ? `That code couldn’t be sent (${detail}).`
    : "That code couldn’t be sent. Check the mobile and try again.";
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
      | { status?: string; message?: string; code?: number; more_info?: string }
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
        error: explainTwilioFailure(response.status, payload?.code, payload?.message),
      };
    }
    return { ok: true, status: payload?.status };
  } catch (err) {
    console.error("[otp] Twilio Verify request error", err);
    return { ok: false, error: "The text couldn’t be sent (network error to Twilio). Try again." };
  }
}

export async function sendVerification(
  mobile: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  assertSameSiteRequest();
  const phone = toAustralianMobile(mobile);
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  const caller = callerKey();
  const allowed = allowSend(phone, caller);
  if (!allowed.ok) return allowed;
  const result = await twilio("/Verifications", new URLSearchParams({ To: phone, Channel: "sms" }));
  if (!result.ok) return result;
  recordSend(phone, caller);
  return { ok: true };
}

export async function checkVerification(
  mobile: string,
  code: string,
): Promise<{ ok: true; mobile: string } | { ok: false; error: string }> {
  assertSameSiteRequest();
  const phone = toAustralianMobile(mobile);
  const pin = code.replace(/\D/g, "");
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  if (pin.length < 4) return { ok: false, error: "Enter the code from the text." };
  const allowed = allowCheck(phone);
  if (!allowed.ok) return allowed;
  const result = await twilio("/VerificationCheck", new URLSearchParams({ To: phone, Code: pin }));
  if (!result.ok) return result;
  if (result.status !== "approved") return { ok: false, error: "That code didn’t match. Try again." };
  return { ok: true, mobile: phone };
}
