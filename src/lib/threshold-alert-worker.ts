import { getPrisma, isAppDatabaseConfigured } from "@/lib/db/prisma";
import { toMasterTable } from "@/lib/db/project-remake";
import { normalizeDerivedFields, sheetDataWithDerivedFields } from "@/lib/derived-fields";
import { reanalyze } from "@/lib/filters";
import { masterTableToSheetData } from "@/lib/master-table-import";
import type { OverviewFilters } from "@/lib/remake-types";
import { collectTriggeredThresholdWidgets } from "@/lib/threshold-alerts";
import {
  clearThresholdWhatsAppFingerprint,
  notifyThresholdBreachWhatsApp,
  resolveThresholdWhatsAppPhones,
} from "@/lib/threshold-alert-notify";
import type { DashboardLayout, WidgetConfig } from "@/lib/types";
import { getWhatsAppStatus } from "@/lib/whatsapp-client";

export interface ThresholdAlertSweepStats {
  startedAt: string;
  finishedAt: string;
  projectsScanned: number;
  overviewsScanned: number;
  triggersFound: number;
  notified: number;
  skippedCooldown: number;
  skippedUnchanged: number;
  skippedNoWhatsApp: number;
  clearedOk: number;
  failed: number;
  whatsappReady: boolean;
  errors: string[];
}

export { notifyThresholdBreachWhatsApp, resolveThresholdWhatsAppPhones };

let sweepInFlight: Promise<ThresholdAlertSweepStats> | null = null;

export async function runThresholdAlertSweep(): Promise<ThresholdAlertSweepStats> {
  if (sweepInFlight) return sweepInFlight;
  sweepInFlight = doSweep().finally(() => {
    sweepInFlight = null;
  });
  return sweepInFlight;
}

async function doSweep(): Promise<ThresholdAlertSweepStats> {
  const startedAt = new Date();
  const stats: ThresholdAlertSweepStats = {
    startedAt: startedAt.toISOString(),
    finishedAt: startedAt.toISOString(),
    projectsScanned: 0,
    overviewsScanned: 0,
    triggersFound: 0,
    notified: 0,
    skippedCooldown: 0,
    skippedUnchanged: 0,
    skippedNoWhatsApp: 0,
    clearedOk: 0,
    failed: 0,
    whatsappReady: false,
    errors: [],
  };

  if (!isAppDatabaseConfigured()) {
    stats.errors.push("Database belum dikonfigurasi");
    stats.finishedAt = new Date().toISOString();
    return stats;
  }

  const status = await getWhatsAppStatus();
  stats.whatsappReady = status.ready;
  if (!status.ready) {
    stats.errors.push(status.message ?? "WhatsApp client belum ready");
    stats.finishedAt = new Date().toISOString();
    return stats;
  }

  const prisma = getPrisma();
  const projects = await prisma.project.findMany({
    where: {
      remakeMigratedAt: { not: null },
      masterTable: { isNot: null },
    },
    include: {
      masterTable: true,
      overviews: { orderBy: { sortOrder: "asc" } },
    },
  });

  for (const project of projects) {
    stats.projectsScanned += 1;
    if (!project.masterTable) continue;

    try {
      let sheet = masterTableToSheetData(
        toMasterTable(project.masterTable),
        `master://${project.id}`
      );
      const derived = normalizeDerivedFields(project.derivedFields);
      if (derived.length) {
        sheet = sheetDataWithDerivedFields(sheet, derived);
      }

      for (const overview of project.overviews) {
        stats.overviewsScanned += 1;
        const layout = overview.layoutJson as DashboardLayout | null;
        if (!layout?.widgets?.length) continue;

        const filters =
          typeof overview.filtersJson === "object" && overview.filtersJson !== null
            ? (overview.filtersJson as OverviewFilters)
            : {};
        const filtered = reanalyze(sheet, filters);
        const triggered = collectTriggeredThresholdWidgets(layout, filtered);
        stats.triggersFound += triggered.length;
        const triggeredIds = new Set(triggered.map((t) => t.widget.id));

        // Pulih (tidak terpicu) → hapus jejak supaya breach berikutnya bisa notif lagi
        for (const widget of layout.widgets as WidgetConfig[]) {
          if (widget.visualShape !== "threshold") continue;
          if (!widget.thresholdConfig?.notifyWhatsApp) continue;
          if (triggeredIds.has(widget.id)) continue;
          await clearThresholdWhatsAppFingerprint(overview.id, widget.id);
          stats.clearedOk += 1;
        }

        for (const item of triggered) {
          const result = await notifyThresholdBreachWhatsApp({
            projectId: project.id,
            overviewId: overview.id,
            item,
            projectName: project.name,
            overviewName: overview.name,
          });

          if (result.skipped === "disabled" || result.skipped === "no_phones") {
            stats.skippedNoWhatsApp += 1;
            continue;
          }
          if (result.skipped === "unchanged") {
            stats.skippedUnchanged += 1;
            continue;
          }
          if (result.skipped === "cooldown") {
            stats.skippedCooldown += 1;
            continue;
          }
          if (result.skipped === "whatsapp_not_ready") {
            if (!stats.errors.length) {
              stats.errors.push(result.error ?? "WhatsApp client belum ready");
            }
            continue;
          }
          if (!result.sent) {
            stats.failed += 1;
            stats.errors.push(
              `${project.name}/${overview.name}/${item.label}: ${result.error ?? "send failed"}`
            );
            continue;
          }

          stats.notified += 1;
        }
      }
    } catch (err) {
      stats.failed += 1;
      stats.errors.push(
        `${project.name}: ${err instanceof Error ? err.message : "sweep error"}`
      );
    }
  }

  stats.finishedAt = new Date().toISOString();
  return stats;
}

export function getAlertWorkerIntervalMs(): number {
  const minutes = Number(process.env.ALERT_WORKER_INTERVAL_MINUTES ?? "5");
  const safe = Number.isFinite(minutes) && minutes >= 1 ? minutes : 5;
  return safe * 60 * 1000;
}

export function isAlertWorkerEnabled(): boolean {
  const raw = (process.env.ALERT_WORKER_ENABLED ?? "true").trim().toLowerCase();
  return raw !== "0" && raw !== "false" && raw !== "off" && raw !== "no";
}
