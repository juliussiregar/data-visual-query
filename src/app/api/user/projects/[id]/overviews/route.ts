import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import {
  createProjectOverview,
  listProjectOverviews,
} from "@/lib/db/project-remake";
import { getUserProject } from "@/lib/db/projects";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const project = await getUserProject(user.id, id);
    if (!project) {
      return NextResponse.json({ error: "Project tidak ditemukan" }, { status: 404 });
    }
    const overviews = await listProjectOverviews(user.id, id);
    return NextResponse.json({ overviews });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Gagal memuat overview" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name : "Overview Baru";
    const overview = await createProjectOverview(user.id, id, name);
    if (!overview) {
      return NextResponse.json({ error: "Project tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ overview });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Gagal membuat overview" }, { status: 500 });
  }
}
