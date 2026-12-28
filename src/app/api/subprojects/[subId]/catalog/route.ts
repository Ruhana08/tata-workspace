import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { denyResponse, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import { loadSubprojectCatalog } from "@/lib/server/menu-matcher";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canRead) return denyResponse();

  const { catalog, aliases } = await loadSubprojectCatalog(subId, ctx.access.id);
  return NextResponse.json({ catalog, aliases });
}
