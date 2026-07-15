import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import { resyncMasterTableFromSource } from "@/lib/db/project-remake";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const result = await resyncMasterTableFromSource(user.id, id);
    if (!result) {
      return NextResponse.json({ error: "Master table tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST master-table/resync]", error);
    const message = error instanceof Error ? error.message : "Gagal re-sync";
    const status =
      message.includes("Tidak ada sumber") ||
      message.includes("tidak lengkap") ||
      message.includes("tidak ditemukan")
        ? 400
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
