import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import { composeMasterTableFromSheets } from "@/lib/db/project-remake";
import type { JoinType } from "@/lib/join-sheets";
import type { MasterComposeInput } from "@/lib/master-table-compose";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const JOIN_TYPES = new Set<JoinType>(["inner", "left", "right", "full"]);

function parseComposeBody(body: unknown): MasterComposeInput | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const operation = raw.operation;
  if (operation !== "join" && operation !== "combine") return null;

  const urls = Array.isArray(raw.urls)
    ? raw.urls.filter((u): u is string => typeof u === "string" && u.trim() !== "")
    : [];
  if (urls.length < 2) return null;

  const urlLabels =
    raw.urlLabels && typeof raw.urlLabels === "object"
      ? (raw.urlLabels as Record<string, string>)
      : undefined;

  const input: MasterComposeInput = { operation, urls, urlLabels };

  if (operation === "join") {
    const join = raw.join;
    if (!join || typeof join !== "object") return null;
    const j = join as Record<string, unknown>;
    const joinType = j.joinType;
    if (typeof j.leftUrl !== "string" || typeof j.rightUrl !== "string") return null;
    if (typeof j.leftKey !== "string" || typeof j.rightKey !== "string") return null;
    if (typeof joinType !== "string" || !JOIN_TYPES.has(joinType as JoinType)) return null;
    const outputColumns = Array.isArray(j.outputColumns)
      ? j.outputColumns.filter((c): c is string => typeof c === "string" && c.trim() !== "")
      : undefined;
    input.join = {
      leftUrl: j.leftUrl,
      rightUrl: j.rightUrl,
      leftKey: j.leftKey,
      rightKey: j.rightKey,
      joinType: joinType as JoinType,
      ...(outputColumns?.length ? { outputColumns } : {}),
    };
  }

  return input;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const input = parseComposeBody(body);
    if (!input) {
      return NextResponse.json(
        { error: "Payload join/combine tidak valid — butuh operation, urls (min 2), dan join config jika perlu" },
        { status: 400 }
      );
    }

    const masterTable = await composeMasterTableFromSheets(user.id, id, input, {
      replace: body.replace !== false,
    });
    if (!masterTable) {
      return NextResponse.json({ error: "Master table tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ masterTable });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST master-table/compose]", error);
    const message = error instanceof Error ? error.message : "Gagal menggabungkan sheet";
    const status = message.includes("valid") || message.includes("membutuhkan") ? 400 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
