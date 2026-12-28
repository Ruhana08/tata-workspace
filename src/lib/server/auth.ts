import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { AuthUser } from "@/lib/types";
import { getDb, nowIso } from "./db";

export const SESSION_COOKIE_NAME = "cdw_session";
const SESSION_DAYS = 7;

function hashToken(token: string): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) {
    if (process.env.VERCEL === "1" || process.env.FORCE_SECURE_COOKIES === "true") {
      throw new Error("SESSION_SECRET environment variable wajib diisi di produksi.");
    }
    return crypto
      .createHmac("sha256", "cdw-local-dev-secret-change-in-production")
      .update(token)
      .digest("hex");
  }
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    phone: String(row.phone ?? ""),
    businessName: String(row.business_name ?? ""),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    isPlatformOwner: Boolean(Number(row.is_platform_owner ?? 0)),
    isActive: Boolean(Number(row.is_active ?? 1)),
    createdAt: String(row.created_at),
  };
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: string }> {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();

  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .run(tokenHash, userId, expiresAt, nowIso());

  return { token, expiresAt };
}

export async function deleteSession(token: string): Promise<void> {
  const db = getDb();
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

export function shouldUseSecureCookie(): boolean {
  return process.env.FORCE_SECURE_COOKIES === "true" || process.env.VERCEL === "1";
}

export function setSessionCookie(res: NextResponse, token: string, expiresAt: string): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export async function getSessionUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = getDb();
  const row = await db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get<Record<string, unknown>>(hashToken(token));

  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) {
    await deleteSession(token);
    return null;
  }
  if (!Number(row.is_active ?? 0)) return null;

  return mapUserRow(row);
}

export async function requireUser(): Promise<
  { user: AuthUser; error: null } | { user: null; error: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 }),
    };
  }
  return { user, error: null };
}

export async function requirePlatformOwner(): Promise<
  { user: AuthUser; error: null } | { user: null; error: NextResponse }
> {
  const auth = await requireUser();
  if (auth.error) return auth;
  if (!auth.user.isPlatformOwner) {
    return {
      user: null,
      error: NextResponse.json({ error: "Akses khusus Platform Owner." }, { status: 403 }),
    };
  }
  return auth;
}
