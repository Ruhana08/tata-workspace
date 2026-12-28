import crypto from "node:crypto";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

export interface RunResult {
  changes: number;
}

export interface PreparedStatement {
  get<T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(...params: unknown[]): Promise<T[]>;
  run(...params: unknown[]): Promise<RunResult>;
}

export interface DbClient {
  prepare(sql: string): PreparedStatement;
  exec(sql: string): Promise<void>;
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T[]>;
}

declare global {
  // eslint-disable-next-line no-var
  var __cdwPgPool: Pool | undefined;
}

/**
 * Converts SQLite-style `?` placeholders into PostgreSQL `$1, $2, ...`
 * while safely ignoring `?` inside single-quoted string literals.
 */
export function translateSql(sql: string): string {
  let out = "";
  let idx = 1;
  let inSingle = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingle && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }
    if (ch === "?" && !inSingle) {
      out += `$${idx++}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

function normalizeConnectionString(raw: string): string {
  const trimmed = raw.trim().replace(/^["']|["']$/g, "");
  // Avoid pg-connection-string deprecation warning for sslmode=require
  return trimmed.replace(/([?&])sslmode=require(?=&|$)/, "$1sslmode=verify-full");
}

function getPool(): Pool {
  if (global.__cdwPgPool) return global.__cdwPgPool;

  const rawUrl = process.env.DATABASE_URL?.trim();
  if (!rawUrl) {
    throw new Error(
      "DATABASE_URL belum diatur. Isi connection string Neon PostgreSQL di .env.local atau Environment Variables Vercel."
    );
  }

  const connectionString = normalizeConnectionString(rawUrl);
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });

  global.__cdwPgPool = pool;
  return pool;
}

function wrapExecutor(executor: Pool | PoolClient): DbClient {
  return {
    prepare(sql: string): PreparedStatement {
      const pgSql = translateSql(sql);
      return {
        async get<T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined> {
          const res = await executor.query(pgSql, normalizeParams(params));
          return res.rows[0] as T | undefined;
        },
        async all<T = Record<string, unknown>>(...params: unknown[]): Promise<T[]> {
          const res = await executor.query(pgSql, normalizeParams(params));
          return res.rows as T[];
        },
        async run(...params: unknown[]): Promise<RunResult> {
          const res = await executor.query(pgSql, normalizeParams(params));
          return { changes: res.rowCount ?? 0 };
        },
      };
    },
    async exec(sql: string): Promise<void> {
      await executor.query(sql);
    },
    async query<T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const res = await executor.query<T>(translateSql(sql), normalizeParams(params));
      return res.rows;
    },
  };
}

export function getDb(): DbClient {
  return wrapExecutor(getPool());
}

export async function dbTransaction<T>(fn: (db: DbClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(wrapExecutor(client));
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection already terminated
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (global.__cdwPgPool) {
    await global.__cdwPgPool.end();
    global.__cdwPgPool = undefined;
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
