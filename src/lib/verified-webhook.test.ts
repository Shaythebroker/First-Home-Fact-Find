import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyAndDeliver } from "./verified-webhook.server.ts";

const answers = {
  income: "100000",
  partner: "60000",
  partnerOpen: true,
  employment: "permanent",
  partnerEmployment: "casual",
  dependents: 2,
  cards: "10000",
  repayments: "400",
  hecs1: true,
  hecs2: false,
  deposit: "80000",
  state: "NSW",
  schemeFive: true,
};
function harness() {
  let receipt: string | undefined;
  let checks = 0;
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const options = {
    answers,
    contact: { name: " Test Client ", email: " test@example.invalid " },
    mobile: "+61400000000",
    challengeId: "test-challenge",
    visitorId: "test-visitor",
    expires: Date.now() + 30 * 60_000,
    secret: "test-secret-not-for-production",
    webhookUrl: "https://receiver.example.invalid/booking",
    get receipt() {
      return receipt;
    },
    remember: (token: string) => {
      receipt = token;
    },
    verify: async () => {
      checks++;
      return { ok: true as const };
    },
    fetcher: (async (url, init) => {
      requests.push({ url: String(url), init: init! });
      return new Response("ok", { status: 200 });
    }) as typeof fetch,
  };
  return { options, requests, checks: () => checks };
}

test("posts every entered field only after approval, never an OTP or secret", async () => {
  const h = harness();
  const result = await verifyAndDeliver(h.options);
  assert.deepEqual(result, { ok: true, mobile: h.options.mobile });
  assert.equal(h.checks(), 1);
  assert.equal(h.requests.length, 1);
  const { init, url } = h.requests[0];
  const body = JSON.parse(String(init.body));
  assert.equal(url, h.options.webhookUrl);
  assert.deepEqual(body, {
    "Client Name": "Test Client",
    "Client Mobile": h.options.mobile,
    "Client Email": "test@example.invalid",
    "Applicant 1 Income": 100000,
    "Applicant 1 Employment Type": "permanent",
    "Applicant 2 Income": 60000,
    "Applicant 2 Employment Type": "casual",
    Dependants: 2,
    "Credit Card Limit": 10000,
    "Other Loan Repayments": 400,
    "Applicant 1 HECS (Y/N)": "Y",
    "Applicant 2 HECS (Y/N)": "N",
    "Deposit Saved": 80000,
    "Maximum Purchase Price": body["Maximum Purchase Price"],
    State: "NSW",
  });
  assert.ok(body["Maximum Purchase Price"] > 0);
  assert.ok(new Headers(init.headers).get("Idempotency-Key"));
  assert.equal(new Headers(init.headers).get("X-Webhook-Event"), "booking.mobile_verified");
  assert.equal(init.redirect, "error");
  assert.ok(init.signal);
  assert.equal(String(init.body).includes(h.options.secret), false);
  assert.equal(Object.keys(body).length, 15);
});

test("a rejected OTP never sends data or issues a receipt", async () => {
  const h = harness();
  const result = await verifyAndDeliver({
    ...h.options,
    verify: async () => ({ ok: false, error: "wrong code" }),
  });
  assert.deepEqual(result, { ok: false, error: "wrong code" });
  assert.equal(h.requests.length, 0);
  assert.equal(h.options.receipt, undefined);
});

test("unknown fields and malformed answers fail before verification or delivery", async () => {
  const h = harness();
  for (const invalid of [
    undefined,
    { ...answers, code: "123456" },
    { ...answers, income: "-1" },
    { ...answers, state: "XX" },
  ]) {
    assert.equal((await verifyAndDeliver({ ...h.options, answers: invalid })).ok, false);
  }
  assert.equal(h.checks(), 0);
  assert.equal(h.requests.length, 0);
});

test("missing and insecure destinations fail closed", async () => {
  const h = harness();
  for (const webhookUrl of [
    undefined,
    "http://receiver.example.invalid",
    "https://user:pass@receiver.example.invalid",
  ]) {
    assert.equal((await verifyAndDeliver({ ...h.options, webhookUrl })).ok, false);
  }
  assert.equal(h.checks(), 0);
  assert.equal(h.requests.length, 0);
});

test("a failed delivery can retry without consuming the approved OTP again", async () => {
  const h = harness();
  const sent: string[] = [];
  let attempt = 0;
  h.options.fetcher = (async (_url, init) => {
    sent.push(String(init?.body));
    return new Response(null, { status: ++attempt === 1 ? 503 : 200 });
  }) as typeof fetch;
  assert.equal((await verifyAndDeliver(h.options)).ok, false);
  assert.ok(h.options.receipt);
  assert.equal((await verifyAndDeliver(h.options)).ok, true);
  assert.equal(h.checks(), 1);
  assert.equal(sent[0], sent[1]);
  // A third identical call uses the delivered receipt and makes no HTTP request.
  assert.equal((await verifyAndDeliver(h.options)).ok, true);
  assert.equal(sent.length, 2);
});

test("network errors return a retry result rather than success", async () => {
  const h = harness();
  h.options.fetcher = (async () => {
    throw new Error("timeout");
  }) as typeof fetch;
  assert.equal((await verifyAndDeliver(h.options)).ok, false);
  assert.ok(h.options.receipt);
});

test("receipt cannot be reused with changed answers, phone, visitor or challenge", async () => {
  const h = harness();
  await verifyAndDeliver(h.options);
  const token = h.options.receipt;
  for (const change of [
    { answers: { ...answers, deposit: "90000" } },
    { mobile: "+61400000001" },
    { contact: { name: "Changed", email: "changed@example.invalid" } },
    { visitorId: "someone-else" },
    { challengeId: "another-challenge" },
    { receipt: token + "tampered" },
  ]) {
    const result = await verifyAndDeliver({
      ...h.options,
      ...change,
      verify: async () => ({ ok: false, error: "OTP required" }),
    });
    assert.equal(result.ok, false);
  }
  assert.equal(h.requests.length, 1);
});

test("expired receipts require verification again", async () => {
  const h = harness();
  await verifyAndDeliver({ ...h.options, expires: Date.now() - 1 });
  const result = await verifyAndDeliver({
    ...h.options,
    verify: async () => ({ ok: false, error: "expired" }),
  });
  assert.deepEqual(result, { ok: false, error: "expired" });
  assert.equal(h.requests.length, 1);
});

test("invalid contact details never trigger OTP verification or delivery", async () => {
  const h = harness();
  for (const contact of [
    undefined,
    { name: "", email: "test@example.invalid" },
    { name: "Test", email: "bad" },
    { name: "Test", email: "test@example.invalid", code: "123456" },
  ]) {
    assert.equal((await verifyAndDeliver({ ...h.options, contact })).ok, false);
  }
  assert.equal(h.checks(), 0);
  assert.equal(h.requests.length, 0);
});

test("single applicant clears hidden partner answers", async () => {
  const h = harness();
  await verifyAndDeliver({
    ...h.options,
    answers: { ...answers, partnerOpen: false, hecs2: true },
  });
  const body = JSON.parse(String(h.requests[0].init.body));
  assert.equal(body["Applicant 2 Income"], 0);
  assert.equal(body["Applicant 2 Employment Type"], "");
  assert.equal(body["Applicant 2 HECS (Y/N)"], "N");
});

test("maximum price matches the known results-page example", async () => {
  const h = harness();
  await verifyAndDeliver({
    ...h.options,
    answers: {
      ...answers,
      income: "123456",
      partner: "65432",
      cards: "12345",
      repayments: "678",
      deposit: "87654",
      state: "VIC",
      schemeFive: false,
    },
  });
  const body = JSON.parse(String(h.requests[0].init.body));
  assert.equal(body["Maximum Purchase Price"], 664000);
});

test("verified lead is persisted before webhook delivery", async () => {
  const h = harness();
  const order: string[] = [];
  await verifyAndDeliver({
    ...h.options,
    verify: async () => {
      order.push("verify");
      return { ok: true };
    },
    saveLead: async (lead) => {
      order.push("save");
      assert.equal(lead.payload["Client Name"], "Test Client");
      assert.equal(Object.keys(lead.payload).length, 15);
    },
    fetcher: (async () => {
      order.push("webhook");
      return new Response("ok");
    }) as typeof fetch,
  });
  assert.deepEqual(order, ["verify", "save", "webhook"]);
});
test("storage failure blocks webhook and retries with the signed OTP receipt", async () => {
  const h = harness();
  let fail = true;
  const saveLead = async () => {
    if (fail) throw new Error("database unavailable");
  };
  assert.equal((await verifyAndDeliver({ ...h.options, saveLead })).ok, false);
  assert.equal(h.requests.length, 0);
  assert.ok(h.options.receipt);
  fail = false;
  assert.equal((await verifyAndDeliver({ ...h.options, saveLead })).ok, true);
  assert.equal(h.checks(), 1);
  assert.equal(h.requests.length, 1);
});
test("rejected OTP never persists a lead", async () => {
  const h = harness();
  let saved = false;
  await verifyAndDeliver({
    ...h.options,
    verify: async () => ({ ok: false, error: "bad OTP" }),
    saveLead: async () => {
      saved = true;
    },
  });
  assert.equal(saved, false);
});
