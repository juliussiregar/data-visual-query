import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireSessionUser } from "@/lib/session-server";
import { getPrisma } from "@/lib/db/prisma";
import { toMasterTable } from "@/lib/db/project-remake";
import { normalizeDerivedFields, sheetDataWithDerivedFields } from "@/lib/derived-fields";
import { reanalyze } from "@/lib/filters";
import { masterTableToSheetData } from "@/lib/master-table-import";
import type { OverviewFilters } from "@/lib/remake-types";
import { collectTriggeredThresholdWidgets } from "@/lib/threshold-alerts";
import { notifyThresholdBreachWhatsApp } from "@/lib/threshold-alert-notify";
import type { DashboardLayout } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Trigger WhatsApp untuk satu widget threshold yang sedang terpicu.
 * Dipanggil dari dashboard saat breach baru terdeteksi (dedupe server-side).
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireSessionUser(request);
    const body = (await request.json()) as {
      projectId?: string;
      overviewId?: string;
      widgetId?: string;
    };

    const { projectId, overviewId, widgetId } = body;
    if (!projectId || !overviewId || !widgetId) {
      return NextResponse.json(
        { error: "projectId, overviewId, widgetId wajib" },
        { status: 400 }
      );
    }

    const prisma = getPrisma();
    const project = await prisma.project.findFirst({
      where: { id: projectId, userId: user.id },
      include: {
        masterTable: true,
        overviews: { where: { id: overviewId } },
      },
    });

    if (!project?.masterTable || project.overviews.length === 0) {
      return NextResponse.json({ error: "Project atau overview tidak ditemukan" }, { status: 404 });
    }

    const overview = project.overviews[0]!;
    const layout = overview.layoutJson as DashboardLayout | null;
    const widget = layout?.widgets?.find((w) => w.id === widgetId);
    if (!widget || widget.visualShape !== "threshold") {
      return NextResponse.json({ error: "Widget threshold tidak ditemukan" }, { status: 404 });
    }

    let sheet = masterTableToSheetData(
      toMasterTable(project.masterTable),
      `master://${project.id}`
    );
    const derived = normalizeDerivedFields(project.derivedFields);
    if (derived.length) {
      sheet = sheetDataWithDerivedFields(sheet, derived);
    }

    const filters =
      typeof overview.filtersJson === "object" && overview.filtersJson !== null
        ? (overview.filtersJson as OverviewFilters)
        : {};
    const filtered = reanalyze(sheet, filters);
    const triggered = collectTriggeredThresholdWidgets(layout, filtered);
    const item = triggered.find((t) => t.widget.id === widgetId);

    if (!item) {
      return NextResponse.json({
        sent: false,
        skipped: "not_triggered",
        message: "Widget belum terlampaui saat ini",
      });
    }

    const result = await notifyThresholdBreachWhatsApp({
      projectId: project.id,
      overviewId: overview.id,
      item,
      projectName: project.name,
      overviewName: overview.name,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST /api/alerts/threshold-notify]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal kirim alert" },
      { status: 500 }
    );
  }
}
