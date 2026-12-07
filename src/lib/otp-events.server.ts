import { withTransaction, hasPostgresUrl, type Sql } from "@/lib/db";

const RETAIN_MS = 48 * 60 * 60 * 1000;

export type OtpSql = Pick<Sql, "query">;

type MemoryEvent = {
  kind: string;
  subject: string;
  at: number;
};

const globalRef = globalThis as typeof globalThis & {
  __otpMemoryEvents__?: MemoryEvent[];
  __otpMemoryLocks__?: Map<string, Promise<void>>;
};

function memoryEvents(): MemoryEvent[] {
  globalRef.__otpMemoryEvents__ ??= [];
  return globalRef.__otpMemoryEvents__;
}

function memoryLocks(): Map<string, Promise<void>> {
  globalRef.__otpMemoryLocks__ ??= new Map();
  return globalRef.__otpMemoryLocks__;
}

async function withMemoryLock<T>(seed: string, fn: () => Promise<T>): Promise<T> {
  const locks = memoryLocks();
  const previous = locks.get(seed) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chain = previous.then(() => gate);
  locks.set(seed, chain);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(seed) === chain) locks.delete(seed);
  }
}

/** Run OTP rate-limit work on Postgres when available, else process memory. */
export async function withOtpStore<T>(
  lockSeed: string,
  fn: (sql: OtpSql) => Promise<T>,
): Promise<T> {
  if (hasPostgresUrl()) {
    try {
      return await withTransaction(async (sql) => {
        await sql.query("select pg_advisory_xact_lock($1)", [lockKey(lockSeed)]);
        await ensureOtpEventsTable(sql);
        return fn(sql);
      });
    } catch (err) {
      // Managed Postgres can be provisioned while DATABASE_URL is missing or
      // unreachable in the live serverless process — keep SMS MFA working.
      console.error("[otp] postgres store unavailable; using memory", {
        name: err instanceof Error ? err.name : "Error",
        message: err instanceof Error ? err.message.slice(0, 160) : "Error",
      });
    }
  }

  return withMemoryLock(lockSeed, async () => {
    const sql = createMemorySql();
    return fn(sql);
  });
}

function lockKey(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return hash;
}

async function ensureOtpEventsTable(sql: OtpSql): Promise<void> {
  await sql.query(`
    create table if not exists otp_events (
      id bigserial primary key,
      kind text not null,
      subject text not null,
      created_at timestamptz not null default now()
    )
  `);
  await sql.query(
    `create index if not exists otp_events_kind_subject_created_idx on otp_events (kind, subject, created_at desc)`,
  );
  await sql.query(
    `create index if not exists otp_events_kind_created_idx on otp_events (kind, created_at desc)`,
  );
}

function createMemorySql(): OtpSql {
  return {
    async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
      const sql = text.replace(/\s+/g, " ").trim().toLowerCase();
      const events = memoryEvents();
      const now = Date.now();

      if (sql.startsWith("delete from otp_events where created_at <")) {
        const cutoff = Date.parse(String(params[0] ?? ""));
        const keep = Number.isFinite(cutoff) ? cutoff : now - RETAIN_MS;
        const next = events.filter((e) => e.at >= keep);
        events.length = 0;
        events.push(...next);
        return [] as T[];
      }

      if (sql.startsWith("insert into otp_events")) {
        const kind = String(params[0] ?? "");
        const subject = String(params[1] ?? "");
        events.push({ kind, subject, at: now });
        return [] as T[];
      }

      if (sql.includes("count(*)") && sql.includes("from otp_events")) {
        const since = Date.parse(String(params[params.length - 1] ?? ""));
        const sinceMs = Number.isFinite(since) ? since : 0;
        let kind = "";
        let subject: string | null = null;
        let like: string | null = null;

        if (sql.includes("kind = $1 and subject = $2")) {
          kind = String(params[0] ?? "");
          subject = String(params[1] ?? "");
        } else if (sql.includes("kind = $1 and subject like $2")) {
          kind = String(params[0] ?? "");
          like = String(params[1] ?? "").replace(/%/g, "");
        } else if (sql.includes("kind = 'send_bind' and subject like $1")) {
          kind = "send_bind";
          like = String(params[0] ?? "").replace(/%/g, "");
        } else if (sql.includes("kind = $1")) {
          kind = String(params[0] ?? "");
        }

        const n = events.filter((e) => {
          if (e.at < sinceMs) return false;
          if (kind && e.kind !== kind) return false;
          if (subject !== null && e.subject !== subject) return false;
          if (like !== null && !e.subject.startsWith(like)) return false;
          return true;
        }).length;
        return [{ n }] as T[];
      }

      if (sql.includes("select created_at from otp_events")) {
        const kind = String(params[0] ?? "");
        const subject = String(params[1] ?? "");
        const match = [...events]
          .reverse()
          .find((e) => e.kind === kind && e.subject === subject);
        if (!match) return [] as T[];
        return [{ created_at: new Date(match.at).toISOString() }] as T[];
      }

      if (sql.includes("select subject from otp_events") && sql.includes("send_bind")) {
        const like = String(params[0] ?? "").replace(/%/g, "");
        const match = [...events]
          .reverse()
          .find((e) => e.kind === "send_bind" && e.subject.startsWith(like));
        if (!match) return [] as T[];
        return [{ subject: match.subject }] as T[];
      }

      // Advisory lock / no-op statements in memory path.
      if (sql.startsWith("select pg_advisory_xact_lock") || sql.startsWith("create ")) {
        return [] as T[];
      }

      throw new Error(`Unsupported memory OTP query: ${text.slice(0, 120)}`);
    },
  };
}

export async function purgeExpired(sql: OtpSql): Promise<void> {
  const cutoff = new Date(Date.now() - RETAIN_MS).toISOString();
  await sql.query("delete from otp_events where created_at < $1::timestamptz", [cutoff]);
}

export async function countEvents(
  sql: OtpSql,
  kind: string,
  subject: string | null,
  sinceMs: number,
): Promise<number> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  if (subject) {
    const rows = await sql.query<{ n: number }>(
      "select count(*)::int as n from otp_events where kind = $1 and subject = $2 and created_at >= $3::timestamptz",
      [kind, subject, since],
    );
    return Number(rows[0]?.n ?? 0);
  }
  const rows = await sql.query<{ n: number }>(
    "select count(*)::int as n from otp_events where kind = $1 and created_at >= $2::timestamptz",
    [kind, since],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function lastEventAt(
  sql: OtpSql,
  kind: string,
  subject: string,
): Promise<number | null> {
  const rows = await sql.query<{ created_at: string }>(
    "select created_at from otp_events where kind = $1 and subject = $2 order by created_at desc limit 1",
    [kind, subject],
  );
  const raw = rows[0]?.created_at;
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

export async function recordEvent(sql: OtpSql, kind: string, subject: string): Promise<void> {
  await sql.query("insert into otp_events (kind, subject) values ($1, $2)", [kind, subject]);
}

export async function boundPhoneHash(sql: OtpSql, challengeId: string): Promise<string | null> {
  const rows = await sql.query<{ subject: string }>(
    "select subject from otp_events where kind = 'send_bind' and subject like $1 order by created_at desc limit 1",
    [`c:${challengeId}:%`],
  );
  const subject = rows[0]?.subject;
  if (!subject) return null;
  const prefix = `c:${challengeId}:`;
  if (!subject.startsWith(prefix)) return null;
  return subject.slice(prefix.length) || null;
}
