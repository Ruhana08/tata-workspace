import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, nowIso } from "@/lib/server/db";

const AVATAR_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

const patchSchema = z.object({
  fullName: z.string().min(2, "Nama minimal 2 karakter.").max(100),
  phone: z.string().max(30).optional().default(""),
  businessName: z.string().max(120).optional().default(""),
  avatarUrl: z
    .string()
    .max(450_000, "Ukuran foto terlalu besar setelah diproses. Coba pilih gambar lain.")
    .refine((val) => val === "" || AVATAR_DATA_URL_RE.test(val), {
      message: "Format foto harus berupa PNG, JPG, WebP, atau GIF.",
    })
    .nullable()
    .optional(),
});

export async function PATCH(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data profil tidak valid." },
      { status: 400 }
    );
  }

  const db = getDb();
  const ts = nowIso();
  const nextAvatar =
    parsed.data.avatarUrl === undefined
      ? auth.user.avatarUrl ?? null
      : parsed.data.avatarUrl === ""
      ? null
      : parsed.data.avatarUrl;

  await db.prepare(
    "UPDATE users SET full_name = ?, phone = ?, business_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?"
  ).run(
    parsed.data.fullName.trim(),
    parsed.data.phone.trim(),
    parsed.data.businessName.trim(),
    nextAvatar,
    ts,
    auth.user.id
  );

  // Keep member display names synced
  await db.prepare("UPDATE project_members SET display_name = ? WHERE user_id = ?").run(
    parsed.data.fullName.trim(),
    auth.user.id
  );

  return NextResponse.json({
    user: {
      ...auth.user,
      fullName: parsed.data.fullName.trim(),
      phone: parsed.data.phone.trim(),
      businessName: parsed.data.businessName.trim(),
      avatarUrl: nextAvatar,
    },
  });
}
