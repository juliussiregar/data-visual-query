import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import {
  getMasterTable,
  importSheetIntoMasterTable,
  updateMasterTable,
} from "@/lib/db/project-remake";
import type { MasterColumnDef } from "@/lib/remake-types";
import type { ColumnMeta, SheetData } from "@/lib/types";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function isColumnMetaArray(value: unknown): value is ColumnMeta[] {
  return (
    Array.isArray(value) &&
    value.every(
      (c) =>
        typeof c === "object" &&
        c !== null &&
        typeof (c as ColumnMeta).key === "string" &&
        typeof (c as ColumnMeta).label === "string"
    )
  );
}

function parseSheetData(body: unknown): SheetData | null {
  if (!body || typeof body !== "object") return null;
  const sd = (body as { sheetData?: unknown }).sheetData;
  if (!sd || typeof sd !== "object") return null;
  const data = sd as Partial<SheetData>;
  if (!Array.isArray(data.rows) || !isColumnMetaArray(data.columns)) return null;
  return {
    rows: data.rows as Record<string, string>[],
    columns: data.columns,
    charts: [],
    kpis: [],
    insights: [],
    distributions: [],
    topRecords: [],
    sourceUrl: typeof data.sourceUrl === "string" ? data.sourceUrl : "",
    fetchedAt: typeof data.fetchedAt === "string" ? data.fetchedAt : new Date().toISOString(),
    dataset: data.dataset,
  };
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const masterTable = await getMasterTable(user.id, id);
    if (!masterTable) {
      return NextResponse.json({ error: "Master table tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ masterTable });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Gagal memuat master data" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const body = await request.json();

    const input: {
      columns?: MasterColumnDef[];
      rows?: Record<string, string>[];
      syncMeta?: import("@/lib/remake-types").MasterTableSyncMeta | null;
    } = {};

    if (Array.isArray(body.columns)) {
      input.columns = body.columns as MasterColumnDef[];
    }
    if (Array.isArray(body.rows)) {
      input.rows = body.rows as Record<string, string>[];
    }
    if (body.syncMeta && typeof body.syncMeta === "object") {
      input.syncMeta = body.syncMeta as import("@/lib/remake-types").MasterTableSyncMeta;
    }

    const masterTable = await updateMasterTable(user.id, id, input);
    if (!masterTable) {
      return NextResponse.json({ error: "Master table tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ masterTable });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[PATCH master-table]", error);
    return NextResponse.json({ error: "Gagal menyimpan master data" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const user = await requireSessionUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const sheetData = parseSheetData(body);
    if (!sheetData) {
      return NextResponse.json({ error: "sheetData tidak valid" }, { status: 400 });
    }

    const replace = body.replace === true;
    const masterTable = await importSheetIntoMasterTable(user.id, id, sheetData, { replace });
    if (!masterTable) {
      return NextResponse.json({ error: "Master table tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ masterTable });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST master-table import]", error);
    return NextResponse.json({ error: "Gagal impor ke master data" }, { status: 500 });
  }
}
