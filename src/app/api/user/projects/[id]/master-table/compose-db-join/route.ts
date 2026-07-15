import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import { composeMasterTableFromDbRelation } from "@/lib/db/project-remake";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const relationId = typeof body.relationId === "string" ? body.relationId.trim() : "";
    const relationAlias =
      typeof body.relationAlias === "string" ? body.relationAlias.trim() : "";
    const connectionId =
      typeof body.connectionId === "string" ? body.connectionId.trim() : undefined;
    const relation =
      body.relation && typeof body.relation === "object" ? body.relation : undefined;

    if (!relationId && !relationAlias && !relation) {
      return NextResponse.json(
        { error: "relation, relationId, atau relationAlias wajib diisi" },
        { status: 400 }
      );
    }

    const masterTable = await composeMasterTableFromDbRelation(user.id, id, {
      relationId: relationId || undefined,
      relationAlias: relationAlias || undefined,
      relation,
      connectionId,
    });
    if (!masterTable) {
      return NextResponse.json({ error: "Master table tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ masterTable });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST master-table/compose-db-join]", error);
    const message = error instanceof Error ? error.message : "Gagal materialize join DB";
    const status =
      message.includes("tidak ditemukan") ||
      message.includes("belum") ||
      message.includes("wajib")
        ? 400
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
