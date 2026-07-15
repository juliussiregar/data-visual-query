import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import {
  deleteProjectOverview,
  listProjectOverviews,
  updateProjectOverview,
} from "@/lib/db/project-remake";
import { getUserProject } from "@/lib/db/projects";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; overviewId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id, overviewId } = await context.params;
    const project = await getUserProject(user.id, id);
    if (!project) {
      return NextResponse.json({ error: "Project tidak ditemukan" }, { status: 404 });
    }
    const overviews = await listProjectOverviews(user.id, id);
    const overview = overviews.find((o) => o.id === overviewId);
    if (!overview) {
      return NextResponse.json({ error: "Overview tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ overview });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Gagal memuat overview" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id, overviewId } = await context.params;
    const body = await request.json().catch(() => ({}));

    const input: {
      name?: string;
      layout?: import("@/lib/types").DashboardLayout | null;
      filters?: import("@/lib/remake-types").OverviewFilters;
    } = {};

    if (typeof body.name === "string") input.name = body.name;
    if (body.layout === null) input.layout = null;
    else if (body.layout && typeof body.layout === "object") input.layout = body.layout;
    if (body.filters && typeof body.filters === "object") input.filters = body.filters;

    const overview = await updateProjectOverview(user.id, id, overviewId, input);
    if (!overview) {
      return NextResponse.json({ error: "Overview tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ overview });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Gagal menyimpan overview" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id, overviewId } = await context.params;
    const ok = await deleteProjectOverview(user.id, id, overviewId);
    if (!ok) {
      return NextResponse.json(
        { error: "Overview tidak dapat dihapus (minimal satu overview)" },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Gagal menghapus overview" }, { status: 500 });
  }
}
