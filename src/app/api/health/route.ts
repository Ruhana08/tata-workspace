import { NextResponse } from "next/server";
import { getDb, getDbPath } from "@/lib/server/db";

export async function GET() {
  try {
    const db = getDb();
    const mig = db
      .prepare("SELECT MAX(version) as version FROM schema_migrations")
      .get() as { version: number };
    const counts = db
      .prepare("SELECT (SELECT COUNT(*) FROM projects) as projects, (SELECT COUNT(*) FROM subprojects) as subprojects")
      .get() as { projects: number; subprojects: number };

    return NextResponse.json({
      status: "ok",
      service: "collaborative-data-workspace",
      database: "sqlite",
      dbPath: getDbPath(),
      schemaVersion: mig.version,
      counts,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}
