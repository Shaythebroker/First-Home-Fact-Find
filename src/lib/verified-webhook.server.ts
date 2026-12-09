import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { LeadPayload } from "./admin/fields.ts";
import { bookingContactSchema } from "./booking-contact.ts";
import { calculatePurchaseRange } from "./purchase-range.ts";
import { parseAmount } from "./capacity.ts";

const amount = z
  .string()
  .max(16)
  .regex(/^(?:\d+(?:\.\d{0,2})?)?$/);
const employment = z.enum(["permanent", "casual", "self-employed"]);
export const bookingAnswersSchema = z
  .object({
    income: amount,
    partner: amount,
    partnerOpen: z.boolean(),
    employment,
    partnerEmployment: employment,
    dependents: z.number().int().min(0).max(4),
    cards: amount,
    repayments: amount,
    hecs1: z.boolean(),
    hecs2: z.boolean(),
    deposit: amount,
    state: z.enum(["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"]),
    schemeFive: z.boolean(),
  })
  .strict();

type VerificationResult = { ok: true } | { ok: false; error: string };
type Receipt = { id: string; verifiedAt: string; expires: number; delivered: boolean };
function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(`booking-webhook:${body}`).digest("base64url");
}
function encodeReceipt(receipt: Receipt, secret: string): string {
  const body = Buffer.from(JSON.stringify(receipt)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}
function decodeReceipt(token: string | undefined, id: string, secret: string): Receipt | null {
  if (!token) return null;
  try {
    const [body, signature, extra] = token.split(".");
    if (!body || !signature || extra) return null;
    const expected = Buffer.from(sign(body, secret));
    const actual = Buffer.from(signature);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const receipt = JSON.parse(Buffer.from(body, "base64url").toString()) as Receipt;
    if (
      receipt.id !== id ||
      !Number.isFinite(receipt.expires) ||
      receipt.expires <= Date.now() ||
      typeof receipt.delivered !== "boolean" ||
      !Number.isFinite(Date.parse(receipt.verifiedAt))
    )
      return null;
    return receipt;
  } catch {
    return null;
  }
}

/** Server-only: the verifier must call Twilio, never trust a browser verification flag. */
export async function verifyAndDeliver(options: {
  answers: unknown;
  contact: unknown;
  mobile: string;
  challengeId: string;
  visitorId: string;
  expires: number;
  secret: string;
  webhookUrl: string | undefined;
  receipt: string | undefined;
  remember: (token: string) => void;
  verify: () => Promise<VerificationResult>;
  fetcher?: typeof fetch;
  saveLead?: (lead: {
    id: string;
    payload: LeadPayload;
    answers: unknown;
    verifiedAt: string;
  }) => Promise<void>;
}): Promise<{ ok: true; mobile: string } | { ok: false; error: string }> {
  const parsed = bookingAnswersSchema.safeParse(options.answers);
  if (!parsed.success)
    return {
      ok: false,
      error: "Your calculator answers could not be read. Go back and check your answers.",
    };
  const contact = bookingContactSchema.safeParse(options.contact);
  if (!contact.success)
    return { ok: false, error: "Enter your name and a valid email address before verification." };
  const answers = parsed.data;
  const purchase = calculatePurchaseRange({
    income: parseAmount(answers.income),
    partner: answers.partnerOpen ? parseAmount(answers.partner) : 0,
    deposit: parseAmount(answers.deposit),
    cards: parseAmount(answers.cards),
    repayments: parseAmount(answers.repayments),
    hecs1: answers.hecs1,
    hecs2: answers.partnerOpen && answers.hecs2,
    dependents: answers.dependents,
    state: answers.state,
    schemeFive: answers.schemeFive,
  });
  const payload = {
    "Client Name": contact.data.name,
    "Client Mobile": options.mobile,
    "Client Email": contact.data.email,
    "Applicant 1 Income": parseAmount(answers.income),
    "Applicant 1 Employment Type": answers.employment,
    "Applicant 2 Income": answers.partnerOpen ? parseAmount(answers.partner) : 0,
    "Applicant 2 Employment Type": answers.partnerOpen ? answers.partnerEmployment : "",
    Dependants: answers.dependents,
    "Credit Card Limit": parseAmount(answers.cards),
    "Other Loan Repayments": parseAmount(answers.repayments),
    "Applicant 1 HECS (Y/N)": answers.hecs1 ? "Y" : "N",
    "Applicant 2 HECS (Y/N)": answers.partnerOpen && answers.hecs2 ? "Y" : "N",
    "Deposit Saved": parseAmount(answers.deposit),
    "Maximum Purchase Price": Math.max(purchase.lower.price, purchase.upper.price),
    State: answers.state,
  };
  let url: URL;
  try {
    url = new URL(options.webhookUrl ?? "");
    if (url.protocol !== "https:" || url.username || url.password)
      throw new Error("invalid destination");
  } catch {
    return {
      ok: false,
      error: "Booking submission is not available right now. Please try again later.",
    };
  }
  const snapshot = createHash("sha256")
    .update(JSON.stringify({ version: 2, answers: parsed.data, contact: contact.data }))
    .digest("hex");
  const id = sign(
    `${options.visitorId}:${options.challengeId}:${options.mobile}:${snapshot}`,
    options.secret,
  );
  let receipt = decodeReceipt(options.receipt, id, options.secret);
  if (!receipt) {
    const verified = await options.verify();
    if (!verified.ok) return verified;
    receipt = {
      id,
      verifiedAt: new Date().toISOString(),
      expires: options.expires,
      delivered: false,
    };
    // This signed HttpOnly receipt allows a failed webhook to be retried without
    // asking Twilio to consume an already-approved (single-use) code again.
    options.remember(encodeReceipt(receipt, options.secret));
  }
  try {
    await options.saveLead?.({ id, payload, answers: parsed.data, verifiedAt: receipt.verifiedAt });
  } catch {
    console.error("[booking] lead storage failed");
    return {
      ok: false,
      error: "Your mobile is verified, but we couldn’t save your details. Select Next to retry.",
    };
  }
  if (receipt.delivered) return { ok: true, mobile: options.mobile };
  try {
    const response = await (options.fetcher ?? fetch)(url.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": id,
        "X-Webhook-Event": "booking.mobile_verified",
        "X-Verified-At": receipt.verifiedAt,
      },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error("webhook rejected submission");
    await response.body?.cancel();
    options.remember(encodeReceipt({ ...receipt, delivered: true }, options.secret));
    return { ok: true, mobile: options.mobile };
  } catch {
    // Never log the phone, calculator answers, destination URL or OTP code.
    console.error("[booking-webhook] delivery failed");
    return {
      ok: false,
      error: "Your mobile is verified, but we couldn’t send your details. Select Next to retry.",
    };
  }
}
