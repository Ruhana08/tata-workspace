import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb, newId, nowIso } from "@/lib/server/db";
import { createSession, setSessionCookie, shouldUseSecureCookie } from "@/lib/server/auth";
import { hashPassword } from "@/lib/server/seed-db";
import { getAppOrigin, GOOGLE_OAUTH_COOKIE } from "@/lib/server/google-oauth";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function redirectWithClear(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_OAUTH_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return res;
}

export async function GET(req: Request) {
  const origin = getAppOrigin(req);
  const reqUrl = new URL(req.url);
  const oauthError = reqUrl.searchParams.get("error");
  const code = reqUrl.searchParams.get("code");
  const state = reqUrl.searchParams.get("state");

  if (oauthError) {
    return redirectWithClear(`${origin}/login?error=google_denied`);
  }
  if (!code || !state) {
    return redirectWithClear(`${origin}/login?error=google_failed`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return redirectWithClear(`${origin}/login?error=google_not_configured`);
  }

  const store = await cookies();
  const rawCookie = store.get(GOOGLE_OAUTH_COOKIE)?.value;
  if (!rawCookie) {
    return redirectWithClear(`${origin}/login?error=google_failed`);
  }

  let saved: { state: string; codeVerifier: string };
  try {
    saved = JSON.parse(rawCookie) as { state: string; codeVerifier: string };
  } catch {
    return redirectWithClear(`${origin}/login?error=google_failed`);
  }

  if (!saved.state || !saved.codeVerifier || !safeEqual(state, saved.state)) {
    return redirectWithClear(`${origin}/login?error=google_failed`);
  }

  try {
    // 1. Exchange authorization code with PKCE verifier
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: saved.codeVerifier,
      }),
      cache: "no-store",
    });

    if (!tokenRes.ok) {
      console.error("Google token exchange failed:", await tokenRes.text());
      return redirectWithClear(`${origin}/login?error=google_failed`);
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return redirectWithClear(`${origin}/login?error=google_failed`);
    }

    // 2. Fetch verified user profile
    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
    });
    if (!profileRes.ok) {
      return redirectWithClear(`${origin}/login?error=google_failed`);
    }

    const profile = (await profileRes.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.email || !profile.email_verified) {
      return redirectWithClear(`${origin}/login?error=google_unverified`);
    }

    const email = profile.email.trim().toLowerCase();
    const fullName =
      profile.name?.trim() ||
      email
        .split("@")[0]
        .replace(/[._-]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    const picture =
      profile.picture && profile.picture.startsWith("https://") ? profile.picture : null;

    const db = getDb();
    let userRow = await db
      .prepare("SELECT * FROM users WHERE LOWER(email) = ?")
      .get(email) as Record<string, unknown> | undefined;

    if (!userRow) {
      const allowAutoRow = await db
        .prepare("SELECT value FROM platform_settings WHERE key = 'allow_auto_account'")
        .get() as { value: string } | undefined;
      if (allowAutoRow && allowAutoRow.value === "false") {
        return redirectWithClear(`${origin}/login?error=auto_disabled`);
      }

      const id = newId("usr");
      const ts = nowIso();
      // Unpredictable password hash so Google-only accounts cannot be password-guessed
      const randomPass = crypto.randomBytes(32).toString("hex");
      await db.prepare(
        `INSERT INTO users (id, email, password_hash, full_name, phone, business_name, avatar_url, is_platform_owner, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', '', ?, 0, 1, ?, ?)`
      ).run(id, email, hashPassword(randomPass), fullName, picture, ts, ts);

      // Link any pending invitations matching this Gmail
      await db.prepare(
        "UPDATE project_members SET user_id = ? WHERE LOWER(invited_email) = ? AND user_id IS NULL"
      ).run(id, email);

      userRow = await db.prepare("SELECT * FROM users WHERE id = ?").get(id) as Record<string, unknown>;
    } else {
      if (!userRow.is_active) {
        return redirectWithClear(`${origin}/login?error=account_disabled`);
      }
      // Populate Google photo automatically if user hasn't uploaded a custom photo yet
      if (!userRow.avatar_url && picture) {
        await db.prepare("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?").run(
          picture,
          nowIso(),
          String(userRow.id)
        );
      }
    }

    const { token, expiresAt } = await createSession(String(userRow.id));
    const dest = userRow.is_platform_owner ? `${origin}/owner` : `${origin}/dashboard`;
    const res = redirectWithClear(dest);
    setSessionCookie(res, token, expiresAt);
    return res;
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return redirectWithClear(`${origin}/login?error=google_failed`);
  }
}
