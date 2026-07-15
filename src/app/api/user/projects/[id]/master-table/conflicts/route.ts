import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import { listMasterSyncConflicts } from "@/lib/db/project-remake";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const statusParam = request.nextUrl.searchParams.get("status");
    const status = statusParam === "resolved" ? "resolved" : "open";
    const conflicts = await listMasterSyncConflicts(user.id, id, status);
    return NextResponse.json({ conflicts });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Gagal memuat konflik" }, { status: 500 });
  }
}
