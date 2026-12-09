import { validAdminOrigin } from "./security.ts";
import { randomBytes } from "node:crypto";
import { getCookie, getRequest, setCookie, setResponseHeader } from "@tanstack/react-start/server";
import { getSql, hasPostgresUrl, withTransaction } from "../db";
import { digest, matchTotp, verifyPassword } from "./crypto.ts";
import { AdminError } from "./errors.ts";
export { AdminError } from "./errors.ts";
import { sendAdminSms, checkAdminSms } from "./sms.server";
const COOKIE = process.env.NODE_ENV === "production" ? "__Host-fhc-admin" : "fhc-admin-dev";
const HOURS = 8;
const SMS_COOKIE =
  process.env.NODE_ENV === "production" ? "__Host-fhc-admin-sms" : "fhc-admin-sms-dev";
export function adminConfig() {
  const username = process.env.ADMIN_USERNAME?.trim();
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const totp = process.env.ADMIN_TOTP_SECRET?.trim();
  if (
    !username ||
    !hash ||
    !/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash) ||
    !totp ||
    !/^[A-Z2-7]{32,128}$/.test(totp)
  )
    throw new AdminError(
      "Admin access is not configured. Set ADMIN_USERNAME, ADMIN_PASSWORD_HASH and ADMIN_TOTP_SECRET in Vercel Production and redeploy.",
    );
  if (process.env.NODE_ENV === "production" && !hasPostgresUrl())
    throw new AdminError("Admin access requires the Production database connection.");
  return {
    username,
    hash,
    totp,
    version: digest(
      `${username}:${hash}:${totp}:${process.env.ADMIN_PHONE_NUMBER?.trim() || "+61468088467"}`,
    ),
  };
}
export function protectRequest() {
  setResponseHeader("Cache-Control", "no-store, private");
  setResponseHeader("X-Robots-Tag", "noindex, nofollow");
  const request = getRequest();
  const expected = process.env.ADMIN_ORIGIN?.trim() || "https://firsthomeclarity.com.au";
  if (!validAdminOrigin(request, expected))
    throw new AdminError(
      "This admin request was blocked. Open the admin on its configured website.",
    );
}
function cookie(value: string, maxAge: number, name = COOKIE) {
  setCookie(name, value, {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge,
  });
}
export async function session() {
  const config = adminConfig(),
    token = getCookie(COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const sql = await getSql();
  const rows =
    await sql`select token_hash from admin_sessions where token_hash=${digest(token)} and credential_version=${config.version} and expires_at>now()`;
  return rows.length ? { username: config.username } : null;
}
export async function requireAdmin() {
  const user = await session();
  if (!user) throw new AdminError("Please sign in again.");
  return user;
}
async function limitLogin() {
  // Durable global cap for this single administrator, including forged usernames.
  const permitted = await withTransaction(async (sql) => {
    await sql.query("select pg_advisory_xact_lock(730031)");
    await sql`delete from admin_login_attempts where created_at < now()-interval '15 minutes'`;
    const [row] = await sql<{
      count: number;
    }>`select count(*)::int as count from admin_login_attempts`;
    if (row.count >= 10) return false;
    await sql`insert into admin_login_attempts default values`;
    return true;
  });
  if (!permitted) throw new AdminError("Too many sign-in attempts. Wait 15 minutes and try again.");
}
export async function startSmsLogin(username: string, password: string) {
  const config = adminConfig();
  await limitLogin();
  const valid = await verifyPassword(password, config.hash);
  if (username !== config.username || !valid)
    throw new AdminError("Username or password is incorrect.");
  const token = randomBytes(32).toString("hex");
  const result = await sendAdminSms(token, config.version);
  cookie(token, 600, SMS_COOKIE);
  return result;
}
export async function resendSmsLogin() {
  const token = getCookie(SMS_COOKIE);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new AdminError("Start sign-in again.");
  return sendAdminSms(token, adminConfig().version, true);
}
export async function finishSmsLogin(code: string) {
  const config = adminConfig();
  await limitLogin();
  const challenge = await checkAdminSms(getCookie(SMS_COOKIE), config.version, code);
  const token = randomBytes(32).toString("hex");
  const accepted = await withTransaction(async (sql) => {
    const used =
      await sql`delete from admin_sms_challenges where token_hash=${digest(challenge)} and credential_version=${config.version} and expires_at>now() returning token_hash`;
    if (!used.length) return false;
    await createSession(sql, token, config.version, "login.sms");
    return true;
  });
  if (!accepted)
    throw new AdminError("This sign-in was already completed or expired. Start again.");
  cookie("", 0, SMS_COOKIE);
  cookie(token, HOURS * 3600);
  return { username: config.username };
}
async function createSession(
  sql: import("../db").Sql,
  token: string,
  version: string,
  action: string,
) {
  await sql`delete from admin_sessions where expires_at<=now() or credential_version<>${version}`;
  const old = getCookie(COOKIE);
  if (old) await sql`delete from admin_sessions where token_hash=${digest(old)}`;
  await sql`insert into admin_sessions(token_hash,credential_version,expires_at) values(${digest(token)},${version},now()+interval '8 hours')`;
  await sql`insert into admin_audit(action) values(${action})`;
}
export async function login(username: string, password: string, code: string) {
  const config = adminConfig();
  await limitLogin();
  const passwordOk = await verifyPassword(password, config.hash);
  const step = matchTotp(config.totp, code);
  if (username !== config.username || !passwordOk || step === null)
    throw new AdminError("Username, password or authenticator code is incorrect.");
  const token = randomBytes(32).toString("hex");
  const accepted = await withTransaction(async (sql) => {
    const used =
      await sql`insert into admin_totp_use(credential_version,last_step) values(${config.version},${step}) on conflict(credential_version) do update set last_step=excluded.last_step where admin_totp_use.last_step<excluded.last_step returning last_step`;
    if (!used.length) return false;
    await createSession(sql, token, config.version, "login.authenticator");
    const pending = getCookie(SMS_COOKIE);
    if (pending) await sql`delete from admin_sms_challenges where token_hash=${digest(pending)}`;
    return true;
  });
  if (!accepted)
    throw new AdminError("That authenticator code was already used. Wait for the next code.");
  cookie("", 0, SMS_COOKIE);
  cookie(token, HOURS * 3600);
  return { username: config.username };
}
export async function logout() {
  const sql = await getSql(),
    token = getCookie(COOKIE);
  if (token) await sql`delete from admin_sessions where token_hash=${digest(token)}`;
  const pending = getCookie(SMS_COOKIE);
  if (pending) await sql`delete from admin_sms_challenges where token_hash=${digest(pending)}`;
  cookie("", 0, SMS_COOKIE);
  cookie("", 0);
}
export async function audit(action: string, leadId: string | null = null) {
  const sql = await getSql();
  await sql`insert into admin_audit(action,lead_id) values(${action},${leadId})`;
}
