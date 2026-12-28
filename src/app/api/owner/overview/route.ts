import { NextResponse } from "next/server";
import { requirePlatformOwner } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

/**
 * Platform Owner aggregate overview.
 * SECURITY: NEVER returns private project record contents — only account metadata and aggregate counts.
 */
export async function GET() {
  const auth = await requirePlatformOwner();
  if (auth.error) return auth.error;

  const db = getDb();
  const [users, statsRow, reviews, reports, settingsRows] = await Promise.all([
    db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.is_platform_owner, u.is_active, u.created_at,
          (SELECT COUNT(*) FROM projects p WHERE p.owner_id = u.id) AS project_count,
          (SELECT COUNT(*) FROM projects p WHERE p.owner_id = u.id AND p.visibility = 'Private') AS private_count
         FROM users u
         ORDER BY u.created_at DESC`
      )
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM users) AS total_users,
          (SELECT COUNT(*) FROM projects) AS total_projects,
          (SELECT COUNT(*) FROM subprojects) AS total_subprojects,
          (SELECT COUNT(*) FROM table_records) AS total_records,
          (SELECT COALESCE(AVG(rating), 0) FROM reviews) AS avg_rating,
          (SELECT COUNT(*) FROM support_reports WHERE status = 'Baru') AS new_reports`
      )
      .get<Record<string, unknown>>(),
    db.prepare("SELECT * FROM reviews ORDER BY created_at DESC LIMIT 50").all<Record<string, unknown>>(),
    db.prepare("SELECT * FROM support_reports ORDER BY created_at DESC LIMIT 50").all<Record<string, unknown>>(),
    db.prepare("SELECT key, value FROM platform_settings").all<{ key: string; value: string }>(),
  ]);
  const safeStats = statsRow ?? {};

  const settings: Record<string, string> = {};
  for (const s of settingsRows) settings[s.key] = s.value;

  return NextResponse.json({
    stats: {
      totalUsers: Number(safeStats.total_users ?? 0),
      totalProjects: Number(safeStats.total_projects ?? 0),
      totalSubprojects: Number(safeStats.total_subprojects ?? 0),
      totalRecords: Number(safeStats.total_records ?? 0),
      avgRating: Number(Number(safeStats.avg_rating ?? 0).toFixed(1)),
      newReports: Number(safeStats.new_reports ?? 0),
    },
    users: users.map((u) => ({
      id: String(u.id),
      email: String(u.email),
      fullName: String(u.full_name),
      isPlatformOwner: Boolean(u.is_platform_owner),
      isActive: Boolean(u.is_active),
      projectCount: Number(u.project_count ?? 0),
      privateCount: Number(u.private_count ?? 0),
      createdAt: String(u.created_at),
    })),
    reviews: reviews.map((r) => ({
      id: String(r.id),
      authorName: String(r.author_name),
      rating: Number(r.rating),
      comment: String(r.comment),
      createdAt: String(r.created_at),
    })),
    reports: reports.map((r) => ({
      id: String(r.id),
      authorName: String(r.author_name),
      category: String(r.category),
      subject: String(r.subject),
      message: String(r.message),
      status: String(r.status),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
    settings,
  });
}
