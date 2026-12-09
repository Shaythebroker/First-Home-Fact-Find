import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { base32, hashPassword, matchTotp, seal, totp, unseal, verifyPassword } from "./crypto.ts";
import { validAdminOrigin } from "./security.ts";
import {
  allPages,
  mappedBodies,
  pdClient,
  pipedriveHost,
  PipedriveError,
  validateMapping,
  type Catalog,
} from "./pipedrive.ts";
import { LEAD_FIELDS, type IntegrationConfig, type LeadPayload } from "./fields.ts";
const key = "12".repeat(32),
  field = "a".repeat(40),
  enumField = "b".repeat(40);
const meta: Catalog = {
  users: [{ id: 42, name: "Target Owner", active_flag: true }],
  pipelines: [{ id: 1, name: "Sales" }],
  stages: [{ id: 2, name: "New", pipeline_id: 1 }],
  dealFields: [
    { field_code: field, field_name: "Deposit", field_type: "monetary", is_custom_field: true },
    {
      field_code: enumField,
      field_name: "HECS",
      field_type: "enum",
      is_custom_field: true,
      options: [
        { id: 7, label: "Yes" },
        { id: 8, label: "No" },
      ],
    },
  ],
  personFields: [],
};
const config: IntegrationConfig = {
  pipelineId: 1,
  stageId: 2,
  mappings: [
    { source: "Deposit Saved", target: `deal:${field}` },
    { source: "Applicant 1 HECS (Y/N)", target: `deal:${enumField}`, options: { Y: 7, N: 8 } },
  ],
};
const payload = Object.fromEntries(LEAD_FIELDS.map((k) => [k, 0])) as LeadPayload;
Object.assign(payload, {
  "Client Name": "Test Lead",
  "Client Mobile": "+61400000000",
  "Client Email": "test@example.invalid",
  "Deposit Saved": 80000,
  "Applicant 1 HECS (Y/N)": "Y",
});
test("scrypt hashes are salted and verify without storing a password", async () => {
  const hash = await hashPassword("test password with enough entropy");
  assert.ok(await verifyPassword("test password with enough entropy", hash));
  assert.equal(await verifyPassword("wrong password", hash), false);
  assert.equal(await verifyPassword("test", "malformed"), false);
  assert.notEqual(hash, await hashPassword("test password with enough entropy"));
});
test("TOTP matches RFC 6238 SHA1 vectors and expires outside the window", () => {
  const secret = base32(Buffer.from("12345678901234567890"));
  for (const [time, expected] of [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ] as const)
    assert.equal(totp(secret, Math.floor(time / 30), 8), expected);
  assert.equal(matchTotp(secret, "287082", 59000), 1);
  assert.equal(matchTotp(secret, "287082", 150000), null);
  assert.equal(matchTotp(secret, "123", 59000), null);
});
test("token encryption is authenticated, randomized, and fails on tampering", () => {
  const encrypted = seal("private-token", key);
  assert.equal(unseal(encrypted, key), "private-token");
  assert.notEqual(encrypted, seal("private-token", key));
  assert.throws(() => unseal(encrypted, "34".repeat(32)));
  const parts = encrypted.split(".");
  parts[2] = Buffer.from("tampered").toString("base64url");
  assert.throws(() => unseal(parts.join("."), key));
  assert.throws(() => seal("secret", "weak"));
});
test("admin origin requires exact configured HTTPS origin and POST", () => {
  const origin = "https://firsthomeclarity.com.au";
  assert.equal(
    validAdminOrigin(new Request(origin, { method: "POST", headers: { origin } }), origin),
    true,
  );
  for (const headers of [
    {},
    { origin: "https://evil.example" },
    { origin: "https://www.firsthomeclarity.com.au" },
    { origin, "sec-fetch-site": "cross-site" },
    { "x-forwarded-host": "firsthomeclarity.com.au" },
  ])
    assert.equal(
      validAdminOrigin(
        new Request(origin, { method: "POST", headers: headers as Record<string, string> }),
        origin,
      ),
      false,
    );
  assert.equal(validAdminOrigin(new Request(origin, { headers: { origin } }), origin), false);
});
test("Pipedrive host blocks arbitrary destinations and credential redirects", async () => {
  for (const host of [
    "evil.example",
    "localhost",
    "evil.pipedrive.com.attacker.test",
    "user:pass@company.pipedrive.com",
    "company.pipedrive.com/path",
    "company.pipedrive.com:443",
    "http://company.pipedrive.com",
  ])
    assert.throws(() => pipedriveHost(host));
  assert.equal(pipedriveHost("https://company.pipedrive.com/"), "company.pipedrive.com");
  let called = false;
  const client = pdClient("company.pipedrive.com", "private-token", (async (url, init) => {
    called = true;
    assert.equal(String(url), "https://company.pipedrive.com/api/v2/pipelines");
    assert.equal(new Headers(init?.headers).get("x-api-token"), "private-token");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    return Response.json({ success: true, data: [] });
  }) as typeof fetch);
  await client("/pipelines");
  assert.ok(called);
});
test("Pipedrive paginates metadata rather than silently dropping fields", async () => {
  let calls = 0;
  const client = pdClient("company.pipedrive.com", "token", (async (url) => {
    calls++;
    if (calls === 2) assert.ok(String(url).includes("cursor=next"));
    return Response.json({
      success: true,
      data: [calls],
      additional_data: { next_cursor: calls === 1 ? "next" : null },
    });
  }) as typeof fetch);
  assert.deepEqual(await allPages(client, "/dealFields"), [1, 2]);
});
test("mapping supports numeric money and explicit dropdown options", () => {
  const bodies = mappedBodies(payload, config, meta, "lead-reference-123");
  assert.deepEqual(bodies.person.emails, [
    { value: "test@example.invalid", primary: true, label: "work" },
  ]);
  assert.deepEqual(bodies.deal.custom_fields, {
    [field]: { value: 80000, currency: "AUD" },
    [enumField]: 7,
  });
  assert.equal(bodies.deal.stage_id, 2);
  assert.equal(bodies.deal.pipeline_id, 1);
});
test("mapping rejects wrong stages, duplicate fields, unknown fields and unsafe types", () => {
  for (const invalid of [
    { ...config, stageId: 3 },
    { ...config, mappings: [config.mappings[0], config.mappings[0]] },
    { ...config, mappings: [{ source: "Client Name", target: `deal:${field}` }] },
    { ...config, mappings: [{ source: "State", target: "deal:__proto__" }] },
    {
      ...config,
      mappings: [
        {
          source: "Applicant 1 HECS (Y/N)",
          target: `deal:${enumField}`,
          options: { Y: 7, N: 999 },
        },
      ],
    },
  ])
    assert.throws(() => validateMapping(invalid as IntegrationConfig, meta));
});
test("timeouts and 5xx writes require reconciliation; 4xx writes can safely retry", async () => {
  for (const [status, uncertain] of [
    [400, false],
    [401, false],
    [429, false],
    [500, true],
  ] as const) {
    const client = pdClient(
      "company.pipedrive.com",
      "token",
      (async () => new Response(null, { status })) as typeof fetch,
    );
    await assert.rejects(
      client("/deals", "POST", {}),
      (err) => err instanceof PipedriveError && err.uncertain === uncertain,
    );
  }
  const client = pdClient("company.pipedrive.com", "token", (async () => {
    throw new Error("network");
  }) as typeof fetch);
  await assert.rejects(
    client("/deals", "POST", {}),
    (err) => err instanceof PipedriveError && err.uncertain,
  );
});
test("database enforces idempotent leads, OTP replay prevention and single delivery claim", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      await readFile(new URL("../../../migrations/0003_admin_leads.sql", import.meta.url), "utf8"),
    );
    for (let i = 0; i < 2; i++)
      await db.query(
        "insert into booking_leads(id,payload,answers,verified_at) values($1,$2::jsonb,'{}',now()) on conflict(id) do nothing",
        ["lead-1", JSON.stringify(payload)],
      );
    assert.equal(
      (await db.query<{ count: number }>("select count(*)::int as count from booking_leads"))
        .rows[0].count,
      1,
    );
    const use = () =>
      db.query(
        "insert into admin_totp_use values('credential',10) on conflict(credential_version) do update set last_step=excluded.last_step where admin_totp_use.last_step<excluded.last_step returning last_step",
      );
    assert.equal((await use()).rows.length, 1);
    assert.equal((await use()).rows.length, 0);
    const claim = () =>
      db.query(
        "insert into pipedrive_deliveries(lead_id,domain,status) values('lead-1','company.pipedrive.com','sending') on conflict(lead_id) do update set status='sending' where pipedrive_deliveries.status='failed' returning lead_id",
      );
    assert.equal((await claim()).rows.length, 1);
    assert.equal((await claim()).rows.length, 0);
    await db.query(
      "update pipedrive_deliveries set status='sent',deal_id=123 where lead_id='lead-1'",
    );
    assert.equal((await claim()).rows.length, 0);
  } finally {
    await db.close();
  }
});

test("deal owner is explicit and must be an active account user", () => {
  const bodies = mappedBodies(payload, { ...config, ownerId: 42 }, meta, "owner-test");
  assert.equal(bodies.deal.owner_id, 42);
  assert.equal(bodies.person.owner_id, undefined);
  assert.throws(
    () => validateMapping({ ...config, ownerId: 99 }, meta),
    /active Pipedrive deal owner/,
  );
  assert.throws(
    () =>
      validateMapping(
        { ...config, ownerId: 42 },
        { ...meta, users: [{ id: 42, name: "Inactive", active_flag: false }] },
      ),
    /active Pipedrive deal owner/,
  );
});
