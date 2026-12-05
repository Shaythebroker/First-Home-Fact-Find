import { getRequest } from "@tanstack/react-start/server";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
import { env } from "@/lib/env.server";
import { toAustralianMobile } from "@/lib/phone";

const MIN_INTERVAL_MS = 60_000;
const WINDOW_10M_MS = 10 * 60 * 1000;
const WINDOW_1H_MS = 60 * 60 * 1000;
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;
const MAX_PER_PHONE_10M = 3;
const MAX_PER_PHONE_24H = 5;
const MAX_PER_IP_1H = 8;
const MAX_GLOBAL_1H = 30;
const MAX_CHECK_PER_PHONE_10M = 8;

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

  phoneRecentDay.push(now);
  phoneBucket.times = phoneRecentDay;
  ipRecent.push(now);
  ipBucket.times = ipRecent;
  globalRecent.push(now);
  globalSends.times = globalRecent;
  return { ok: true };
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

function credentials(): { sid: string; token: string; service: string } | null {
  const sid = env("TWILIO_ACCOUNT_SID");
  const token = env("TWILIO_AUTH_TOKEN");
  const service = env("TWILIO_VERIFY_SERVICE_SID");
  if (!sid || !token || !service) return null;
  return { sid, token, service };
}

async function twilio(
  path: string,
  body: URLSearchParams,
): Promise<{ ok: true; status?: string } | { ok: false; error: string }> {
  const keys = credentials();
  if (!keys) return { ok: false, error: "Text verification isn't set up yet." };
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
      | { status?: string; message?: string }
      | null;
    if (!response.ok) {
      const message = payload?.message ?? "";
      if (/geo|permission|not enabled/i.test(message)) {
        return { ok: false, error: "Texts to that country aren't enabled on the Twilio account yet." };
      }
      return { ok: false, error: "That code couldn't be sent. Check the mobile and try again." };
    }
    return { ok: true, status: payload?.status };
  } catch {
    return { ok: false, error: "The text couldn't be sent. Try again." };
  }
}

export async function sendVerification(
  mobile: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  assertSameSiteRequest();
  const phone = toAustralianMobile(mobile);
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  const allowed = allowSend(phone, callerKey());
  if (!allowed.ok) return allowed;
  const result = await twilio("/Verifications", new URLSearchParams({ To: phone, Channel: "sms" }));
  if (!result.ok) return result;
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
  if (result.status !== "approved") return { ok: false, error: "That code didn't match. Try again." };
  return { ok: true, mobile: phone };
}
