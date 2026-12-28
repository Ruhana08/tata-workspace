import { NextResponse } from "next/server";
import { getDb } from "@/lib/server/db";

export async function GET() {
  try {
    const db = getDb();
    const counts = await db
      .prepare(
        "SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM subprojects) AS subprojects"
      )
      .get<{ users: string | number; projects: string | number; subprojects: string | number }>();

    return NextResponse.json({
      status: "ok",
      service: "tata-collaborative-data-workspace",
      database: "neon-postgresql",
      counts: {
        users: Number(counts?.users ?? 0),
        projects: Number(counts?.projects ?? 0),
        subprojects: Number(counts?.subprojects ?? 0),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}
