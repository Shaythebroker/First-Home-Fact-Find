import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("admin SMS requires password and a bound, unexpired single-use challenge; TOTP remains a backup", async () => {
  for (const key of ["DATABASE_URL", "APP_DATABASE_URL", "BOOKING_DATABASE_URL"])
    delete process.env[key];
  process.env.ADMIN_USERNAME = "fixture-admin";
  process.env.ADMIN_TOTP_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  process.env.ADMIN_PHONE_NUMBER = "+61468088467";
  process.env.ADMIN_ORIGIN = "https://firsthomeclarity.com.au";
  process.env.TWILIO_ACCOUNT_SID = "AC" + "a".repeat(32);
  process.env.TWILIO_AUTH_TOKEN = "fixture-token-only";
  process.env.TWILIO_VERIFY_SERVICE_SID = "VA" + "b".repeat(32);
  globalThis.__adminTestCookies = new Map();
  const server = await createServer({
    configFile: false,
    envDir: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, ws: false },
    appType: "custom",
    plugins: [
      {
        name: "test-admin-request-context",
        enforce: "pre",
        transform(code, id) {
          if (id.endsWith("/admin/auth.server.ts"))
            return code.replaceAll("@tanstack/react-start/server", "virtual:admin-request-context");
        },
        resolveId(id) {
          if (id === "virtual:admin-request-context") return "\0admin-request-context";
        },
        load(id) {
          if (id === "\0admin-request-context")
            return `
      export function getCookie(name){return globalThis.__adminTestCookies.get(name)?.value;}
      export function setCookie(name,value,options){globalThis.__adminTestCookies.set(name,{value,options});}
      export function getRequest(){return new Request('https://firsthomeclarity.com.au/admin',{method:'POST',headers:{origin:'https://firsthomeclarity.com.au'}});}
      export function setResponseHeader(){}
    `;
        },
      },
    ],
  });
  const originalFetch = globalThis.fetch;
  try {
    const { hashPassword, totp } = await server.ssrLoadModule("/src/lib/admin/crypto.ts");
    process.env.ADMIN_PASSWORD_HASH = await hashPassword("Fixture-password-long-only");
    const { getSql } = await server.ssrLoadModule("/src/lib/db.ts");
    const { handleAdmin } = await server.ssrLoadModule("/src/lib/admin/api.server.ts");
    const sql = await getSql();
    const auth = await server.ssrLoadModule("/src/lib/admin/auth.server.ts");
    auth.protectRequest();
    const sid = "VE" + "c".repeat(32);
    let sends = 0,
      checks = 0,
      outage = false;
    globalThis.fetch = async (input, init) => {
      assert.equal(new URL(input).hostname, "verify.twilio.com");
      assert.equal(init.redirect, "error");
      assert.ok(init.signal);
      const body = new URLSearchParams(init.body);
      if (outage) throw new Error("simulated outage");
      if (String(input).endsWith("/Verifications")) {
        sends++;
        assert.equal(body.get("To"), "+61468088467");
        assert.equal(body.get("Channel"), "sms");
        return Response.json({ sid, status: "pending" });
      }
      checks++;
      assert.equal(body.get("VerificationSid"), sid);
      assert.equal(body.has("To"), false);
      return Response.json({ sid, status: body.get("Code") === "123456" ? "approved" : "pending" });
    };
    const start = () =>
      handleAdmin({
        action: "startSmsLogin",
        username: "fixture-admin",
        password: "Fixture-password-long-only",
      });
    const finish = (code = "123456") => handleAdmin({ action: "finishSmsLogin", code });
    const sessions = async () =>
      Number((await sql`select count(*)::int as n from admin_sessions`)[0].n);
    const reset = async () => {
      await sql`delete from admin_login_attempts`;
      await sql`delete from admin_sms_sends`;
      await sql`delete from admin_sms_challenges`;
      await sql`delete from admin_sessions`;
      globalThis.__adminTestCookies.clear();
    };
    assert.equal((await finish()).ok, false);
    assert.equal(
      (await handleAdmin({ action: "startSmsLogin", username: "fixture-admin", password: "wrong" }))
        .ok,
      false,
    );
    assert.equal(sends, 0);
    assert.equal((await start()).ok, true);
    assert.equal(await sessions(), 0);
    assert.equal((await handleAdmin({ action: "leads" })).ok, false);
    const pendingCookie = globalThis.__adminTestCookies.get("fhc-admin-sms-dev");
    assert.equal(pendingCookie.options.httpOnly, true);
    assert.equal(pendingCookie.options.sameSite, "strict");
    assert.equal(pendingCookie.options.maxAge, 600);
    assert.equal((await handleAdmin({ action: "resendSmsLogin" })).ok, false);
    assert.equal(sends, 1);
    assert.equal((await finish("000000")).ok, false);
    assert.equal(await sessions(), 0);
    const results = await Promise.all([finish(), finish()]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(await sessions(), 1);
    assert.equal((await handleAdmin({ action: "status" })).data.username, "fixture-admin");
    globalThis.__adminTestCookies.set("fhc-admin-sms-dev", pendingCookie);
    assert.equal((await finish()).ok, false);
    assert.equal(await sessions(), 1);
    await reset();
    await start();
    for (let i = 0; i < 5; i++) assert.equal((await finish("000000")).ok, false);
    const priorChecks = checks;
    assert.equal((await finish()).ok, false);
    assert.equal(checks, priorChecks);
    assert.equal(await sessions(), 0);
    await reset();
    await start();
    await sql`update admin_sms_challenges set expires_at=now()-interval '1 second'`;
    assert.equal((await finish()).ok, false);
    await reset();
    await start();
    process.env.ADMIN_PHONE_NUMBER = "+61400000000";
    assert.equal((await finish()).ok, false);
    process.env.ADMIN_PHONE_NUMBER = "+61468088467";
    await reset();
    await start();
    await finish("000000");
    await sql`update admin_sms_sends set created_at=now()-interval '61 seconds'`;
    const beforeResend = (await sql`select attempts,expires_at from admin_sms_challenges`)[0];
    assert.equal((await handleAdmin({ action: "resendSmsLogin" })).ok, true);
    const afterResend = (await sql`select attempts,expires_at from admin_sms_challenges`)[0];
    assert.equal(afterResend.attempts, beforeResend.attempts);
    assert.equal(String(afterResend.expires_at), String(beforeResend.expires_at));
    await sql`update admin_sms_sends set created_at=now()-interval '61 seconds'`;
    assert.equal((await handleAdmin({ action: "resendSmsLogin" })).ok, true);
    await sql`update admin_sms_sends set created_at=now()-interval '61 seconds'`;
    assert.equal((await handleAdmin({ action: "resendSmsLogin" })).ok, false);
    await reset();
    outage = true;
    assert.equal((await start()).ok, false);
    assert.equal(await sessions(), 0);
    const fallback = {
      action: "login",
      username: "fixture-admin",
      password: "Fixture-password-long-only",
      code: totp(process.env.ADMIN_TOTP_SECRET, Math.floor(Date.now() / 30000)),
    };
    assert.equal((await handleAdmin(fallback)).ok, true);
    assert.equal(await sessions(), 1);
    assert.equal((await handleAdmin(fallback)).ok, false);
    const audit = await sql`select action from admin_audit`;
    assert.ok(audit.some((e) => e.action === "login.sms"));
    assert.ok(audit.some((e) => e.action === "login.authenticator"));
    assert.equal((await sql`select count(*)::int as n from booking_leads`)[0].n, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await server.close();
    if (globalThis.__pgliteInstance__) await (await globalThis.__pgliteInstance__).close();
    delete globalThis.__adminTestCookies;
  }
});
