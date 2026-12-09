import { getSql, withTransaction } from "../db";
import { AdminError } from "./errors.ts";
import { digest } from "./crypto.ts";

// The registered destination is server-controlled, never supplied by the login form.
export function adminPhone() {
  const phone = process.env.ADMIN_PHONE_NUMBER?.trim() || "+61468088467";
  if (!/^\+[1-9]\d{7,14}$/.test(phone))
    throw new AdminError(
      "The admin SMS phone is not configured correctly. Use Google Authenticator instead.",
    );
  return phone;
}
export async function adminTwilio(
  path: "Verifications" | "VerificationCheck",
  body: URLSearchParams,
) {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const service = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  if (!/^AC[a-f0-9]{32}$/i.test(sid || "") || !token || !/^VA[a-f0-9]{32}$/i.test(service || ""))
    throw new AdminError("SMS is unavailable. Use Google Authenticator instead.");
  try {
    const response = await fetch(`https://verify.twilio.com/v2/Services/${service}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Twilio rejected request");
    const result = (await response.json()) as { status?: string; sid?: string };
    return result;
  } catch {
    throw new AdminError(
      path === "Verifications"
        ? "The SMS could not be sent. Wait a minute and retry, or use Google Authenticator."
        : "The SMS code is incorrect or expired. Try again or use Google Authenticator.",
    );
  }
}
export async function sendAdminSms(token: string, version: string, resend = false) {
  const phone = adminPhone();
  await withTransaction(async (sql) => {
    await sql.query("select pg_advisory_xact_lock(730032)");
    await sql`delete from admin_sms_sends where created_at < now()-interval '24 hours'`;
    await sql`delete from admin_sms_challenges where expires_at <= now()`;
    if (resend) {
      const rows =
        await sql`select token_hash from admin_sms_challenges where token_hash=${digest(token)} and credential_version=${version} and expires_at>now() and attempts<5`;
      if (!rows.length)
        throw new AdminError("This sign-in expired. Enter your username and password again.");
    }
    const [limits] = await sql<{
      minute: number;
      quarter: number;
      day: number;
    }>`select count(*) filter(where created_at>now()-interval '60 seconds')::int as minute,count(*) filter(where created_at>now()-interval '15 minutes')::int as quarter,count(*)::int as day from admin_sms_sends`;
    if (limits.minute) throw new AdminError("Wait 60 seconds before requesting another SMS code.");
    if (limits.quarter >= 3 || limits.day >= 10)
      throw new AdminError("SMS send limit reached. Use Google Authenticator or try again later.");
    await sql`insert into admin_sms_sends default values`;
    if (!resend)
      await sql`insert into admin_sms_challenges(token_hash,credential_version,expires_at) values(${digest(token)},${version},now()+interval '10 minutes')`;
  });
  const result = await adminTwilio(
    "Verifications",
    new URLSearchParams({ To: phone, Channel: "sms" }),
  );
  if (result.status !== "pending" || !/^VE[a-f0-9]{32}$/i.test(result.sid || ""))
    throw new AdminError(
      "SMS verification could not be started. Use Google Authenticator instead.",
    );
  const sql = await getSql();
  const saved =
    await sql`update admin_sms_challenges set verification_sid=${result.sid} where token_hash=${digest(token)} and credential_version=${version} and expires_at>now() returning token_hash`;
  if (!saved.length)
    throw new AdminError("This sign-in expired. Enter your username and password again.");
  await sql`insert into admin_audit(action) values('login.sms_sent')`;
  return { maskedPhone: `••• ••• ${phone.slice(-4)}`, expiresIn: 600 };
}
export async function checkAdminSms(token: string | undefined, version: string, code: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token))
    throw new AdminError("Start sign-in with your username and password first.");
  const sql = await getSql();
  // Atomic budget reservation; concurrent checks cannot bypass the five-attempt cap.
  const [challenge] = await sql<{
    verification_sid: string;
  }>`update admin_sms_challenges set attempts=attempts+1 where token_hash=${digest(token)} and credential_version=${version} and expires_at>now() and attempts<5 and verification_sid is not null returning verification_sid`;
  if (!challenge)
    throw new AdminError(
      "This sign-in expired or reached its attempt limit. Start again or use Google Authenticator.",
    );
  const result = await adminTwilio(
    "VerificationCheck",
    new URLSearchParams({ VerificationSid: challenge.verification_sid, Code: code }),
  );
  if (result.status !== "approved" || result.sid !== challenge.verification_sid)
    throw new AdminError("The SMS code is incorrect or expired.");
  return token;
}
