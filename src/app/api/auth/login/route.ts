import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, newId, nowIso } from "@/lib/server/db";
import { createSession, setSessionCookie } from "@/lib/server/auth";
import { hashPassword, verifyPassword } from "@/lib/server/seed-db";
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  getClientIp,
  recordFailedLogin,
} from "@/lib/server/rate-limit";

const loginSchema = z.object({
  email: z.string().email("Format email tidak valid."),
  password: z.string().min(6, "Kata sandi minimal 6 karakter."),
  mode: z.enum(["user", "owner"]).optional().default("user"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Input tidak valid." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { password, mode } = parsed.data;
    const ip = getClientIp(req);
    const rateKey = `${ip}:${email}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(
            limit.retryAfterSec / 60
          )} menit ya.`,
        },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const db = getDb();

    let userRow = await db
      .prepare("SELECT * FROM users WHERE LOWER(email) = ?")
      .get(email) as Record<string, unknown> | undefined;

    if (!userRow) {
      // Auto-create standard non-owner account on first login (BRD FR-001, no separate signup form)
      if (mode === "owner") {
        recordFailedLogin(rateKey);
        return NextResponse.json(
          { error: "Akun Platform Owner tidak ditemukan." },
          { status: 401 }
        );
      }
      const allowAutoRow = await db
        .prepare("SELECT value FROM platform_settings WHERE key = 'allow_auto_account'")
        .get() as { value: string } | undefined;
      if (allowAutoRow && allowAutoRow.value === "false") {
        return NextResponse.json(
          { error: "Pembuatan akun otomatis sedang dinonaktifkan oleh Platform Owner." },
          { status: 403 }
        );
      }

      const id = newId("usr");
      const name = email
        .split("@")[0]
        .replace(/[._-]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      const ts = nowIso();
      await db.prepare(
        `INSERT INTO users (id, email, password_hash, full_name, phone, business_name, is_platform_owner, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', '', 0, 1, ?, ?)`
      ).run(id, email, hashPassword(password), name, ts, ts);

      // Link any pending invitations matching this email
      await db.prepare(
        "UPDATE project_members SET user_id = ? WHERE LOWER(invited_email) = ? AND user_id IS NULL"
      ).run(id, email);

      userRow = await db.prepare("SELECT * FROM users WHERE id = ?").get(id) as Record<string, unknown>;
    } else {
      if (!verifyPassword(password, String(userRow.password_hash))) {
        recordFailedLogin(rateKey);
        return NextResponse.json(
          { error: "Email atau kata sandi salah." },
          { status: 401 }
        );
      }
      if (!userRow.is_active) {
        return NextResponse.json(
          { error: "Akun Anda sedang dinonaktifkan. Hubungi Platform Owner." },
          { status: 403 }
        );
      }
      if (mode === "owner" && !userRow.is_platform_owner) {
        recordFailedLogin(rateKey);
        return NextResponse.json(
          { error: "Akun ini bukan akun Platform Owner." },
          { status: 403 }
        );
      }
    }

    clearLoginRateLimit(rateKey);

    const { token, expiresAt } = await createSession(String(userRow.id));
    const res = NextResponse.json({
      user: {
        id: String(userRow.id),
        email: String(userRow.email),
        fullName: String(userRow.full_name),
        phone: String(userRow.phone ?? ""),
        businessName: String(userRow.business_name ?? ""),
        avatarUrl: userRow.avatar_url ? String(userRow.avatar_url) : null,
        isPlatformOwner: Boolean(userRow.is_platform_owner),
        isActive: Boolean(userRow.is_active),
        createdAt: String(userRow.created_at),
      },
    });
    setSessionCookie(res, token, expiresAt);
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Terjadi kesalahan saat login." }, { status: 500 });
  }
}
