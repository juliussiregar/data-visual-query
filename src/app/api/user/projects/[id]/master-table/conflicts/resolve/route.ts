import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import {
  resolveMasterSyncConflicts,
  type ConflictResolutionInput,
  type ConflictResolutionAction,
} from "@/lib/db/project-remake";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const body = await request.json();

    const bulk =
      body.bulk === "all_source" || body.bulk === "all_manual" ? body.bulk : undefined;
    const conflictIds = Array.isArray(body.conflictIds)
      ? body.conflictIds.filter((x: unknown): x is string => typeof x === "string")
      : undefined;

    const resolutions: ConflictResolutionInput[] | undefined = Array.isArray(body.resolutions)
      ? (body.resolutions as Record<string, unknown>[])
          .filter((r) => typeof r === "object" && r !== null)
          .map((r): ConflictResolutionInput => {
            const action: ConflictResolutionAction =
              r.action === "source" || r.action === "manual" || r.action === "custom"
                ? r.action
                : "manual";
            return {
              conflictId: String(r.conflictId ?? ""),
              action,
              customValue: typeof r.customValue === "string" ? r.customValue : undefined,
            };
          })
          .filter((r) => r.conflictId)
      : undefined;

    const result = await resolveMasterSyncConflicts(user.id, id, {
      bulk,
      conflictIds,
      resolutions,
    });
    if (!result) {
      return NextResponse.json({ error: "Master table tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST conflicts/resolve]", error);
    return NextResponse.json({ error: "Gagal menyelesaikan konflik" }, { status: 500 });
  }
}
