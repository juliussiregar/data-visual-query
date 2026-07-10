import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import {
  ensureProjectRemake,
  getProjectRemakeState,
} from "@/lib/db/project-remake";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const state = await getProjectRemakeState(user.id, id);
    if (!state) {
      return NextResponse.json({ error: "Project tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ remake: state });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[GET /api/user/projects/[id]/remake]", error);
    return NextResponse.json({ error: "Gagal memuat status remake" }, { status: 500 });
  }
}

/** POST = ensure idempotent migration to remake structure */
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const state = await ensureProjectRemake(user.id, id);
    if (!state) {
      return NextResponse.json({ error: "Project tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ remake: state });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST /api/user/projects/[id]/remake]", error);
    return NextResponse.json({ error: "Gagal migrasi project" }, { status: 500 });
  }
}
