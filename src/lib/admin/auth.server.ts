import { validAdminOrigin } from "./security.ts";
import { randomBytes } from "node:crypto";
import { getCookie, getRequest, setCookie, setResponseHeader } from "@tanstack/react-start/server";
import { getSql, hasPostgresUrl, withTransaction } from "../db";
import { digest, matchTotp, verifyPassword } from "./crypto.ts";
export class AdminError extends Error {}
const COOKIE = process.env.NODE_ENV === "production" ? "__Host-fhc-admin" : "fhc-admin-dev";
const HOURS = 8;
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
  return { username, hash, totp, version: digest(`${username}:${hash}:${totp}`) };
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
function cookie(value: string, maxAge: number) {
  setCookie(COOKIE, value, {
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
export async function login(username: string, password: string, code: string) {
  const config = adminConfig();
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
  const passwordOk = await verifyPassword(password, config.hash);
  const step = matchTotp(config.totp, code);
  if (username !== config.username || !passwordOk || step === null)
    throw new AdminError("Username, password or authenticator code is incorrect.");
  const token = randomBytes(32).toString("hex");
  const accepted = await withTransaction(async (sql) => {
    const used =
      await sql`insert into admin_totp_use(credential_version,last_step) values(${config.version},${step}) on conflict(credential_version) do update set last_step=excluded.last_step where admin_totp_use.last_step<excluded.last_step returning last_step`;
    if (!used.length) return false;
    await sql`delete from admin_sessions where expires_at<=now() or credential_version<>${config.version}`;
    const old = getCookie(COOKIE);
    if (old) await sql`delete from admin_sessions where token_hash=${digest(old)}`;
    await sql`insert into admin_sessions(token_hash,credential_version,expires_at) values(${digest(token)},${config.version},now()+interval '8 hours')`;
    await sql`insert into admin_audit(action) values('login')`;
    return true;
  });
  if (!accepted)
    throw new AdminError("That authenticator code was already used. Wait for the next code.");
  cookie(token, HOURS * 3600);
  return { username: config.username };
}
export async function logout() {
  const sql = await getSql(),
    token = getCookie(COOKIE);
  if (token) await sql`delete from admin_sessions where token_hash=${digest(token)}`;
  cookie("", 0);
}
export async function audit(action: string, leadId: string | null = null) {
  const sql = await getSql();
  await sql`insert into admin_audit(action,lead_id) values(${action},${leadId})`;
}
