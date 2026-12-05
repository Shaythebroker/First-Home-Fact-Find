import { env } from "@/lib/env.server";
import { toAustralianMobile } from "@/lib/phone";

const recentSends = new Map<string, number[]>();

function credentials(): { sid: string; token: string; service: string } | null {
  const sid = env("TWILIO_ACCOUNT_SID");
  const token = env("TWILIO_AUTH_TOKEN");
  const service = env("TWILIO_VERIFY_SERVICE_SID");
  if (!sid || !token || !service) return null;
  return { sid, token, service };
}

function allowSend(phone: string): boolean {
  const now = Date.now();
  const recent = (recentSends.get(phone) ?? []).filter((sent) => now - sent < 10 * 60 * 1000);
  if (recent.length >= 3) {
    recentSends.set(phone, recent);
    return false;
  }
  recent.push(now);
  recentSends.set(phone, recent);
  return true;
}

async function twilio(path: string, body: URLSearchParams): Promise<{ ok: true; status?: string } | { ok: false; error: string }> {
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
    const payload = (await response.json().catch(() => null)) as { status?: string; message?: string } | null;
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

export async function sendVerification(mobile: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const phone = toAustralianMobile(mobile);
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  if (!allowSend(phone)) return { ok: false, error: "Too many codes were sent. Wait a few minutes and try again." };
  const result = await twilio("/Verifications", new URLSearchParams({ To: phone, Channel: "sms" }));
  if (!result.ok) return result;
  return { ok: true };
}

export async function checkVerification(
  mobile: string,
  code: string,
): Promise<{ ok: true; mobile: string } | { ok: false; error: string }> {
  const phone = toAustralianMobile(mobile);
  const pin = code.replace(/\D/g, "");
  if (!phone) return { ok: false, error: "Enter an Australian mobile, like 0412 345 678." };
  if (pin.length < 4) return { ok: false, error: "Enter the code from the text." };
  const result = await twilio("/VerificationCheck", new URLSearchParams({ To: phone, Code: pin }));
  if (!result.ok) return result;
  if (result.status !== "approved") return { ok: false, error: "That code didn't match. Try again." };
  return { ok: true, mobile: phone };
}
