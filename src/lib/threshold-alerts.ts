import type { DashboardLayout, DataAlert, SheetData, WidgetConfig } from "./types";
import { evaluateThresholdFromWidget } from "./widget-advanced";

export interface ThresholdBreachItem {
  widget: WidgetConfig;
  label: string;
  message: string;
  currentValue?: string;
  thresholdLabel: string;
}

export interface ThresholdBreachRecord {
  id: string;
  widgetId: string;
  label: string;
  message: string;
  currentValue?: string;
  thresholdLabel: string;
  at: number;
}

const HISTORY_LIMIT = 40;

function storageKey(projectId: string, overviewId?: string | null): string {
  return overviewId
    ? `threshold-breaches:${projectId}:${overviewId}`
    : `threshold-breaches:${projectId}`;
}

export function readThresholdBreachHistory(
  projectId: string,
  overviewId?: string | null
): ThresholdBreachRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(projectId, overviewId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ThresholdBreachRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeThresholdBreachHistory(
  projectId: string,
  overviewId: string | null | undefined,
  records: ThresholdBreachRecord[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey(projectId, overviewId),
      JSON.stringify(records.slice(0, HISTORY_LIMIT))
    );
  } catch {
    /* ignore quota */
  }
}

/** Semua threshold widget yang sedang terpicu (enabled). */
export function collectTriggeredThresholdWidgets(
  layout: DashboardLayout | null | undefined,
  data: SheetData | null | undefined
): ThresholdBreachItem[] {
  if (!layout?.widgets?.length || !data) return [];

  const triggered: ThresholdBreachItem[] = [];

  for (const widget of layout.widgets) {
    if (widget.visualShape !== "threshold") continue;
    if (widget.thresholdConfig?.enabled === false) continue;

    const vm = evaluateThresholdFromWidget(data, widget);
    if (!vm?.triggered) continue;

    triggered.push({
      widget,
      label: vm.label,
      message: vm.message,
      currentValue: vm.currentValue,
      thresholdLabel: vm.thresholdLabel,
    });
  }

  return triggered;
}

export function thresholdBreachesToDataAlerts(
  triggered: ThresholdBreachItem[]
): DataAlert[] {
  return triggered
    .filter((item) => item.widget.thresholdConfig?.notifyInApp !== false)
    .map((item) => ({
      id: `threshold-${item.widget.id}`,
      severity: "critical" as const,
      title: item.label,
      description: [
        item.message,
        item.currentValue ? `Nilai saat ini: ${item.currentValue}` : null,
        `Ambang: ${item.thresholdLabel}`,
      ]
        .filter(Boolean)
        .join(" · "),
    }));
}

export function formatThresholdWhatsAppMessage(
  item: ThresholdBreachItem,
  context?: { projectName?: string; overviewName?: string }
): string {
  const lines = [
    "🚨 *SheetVision Alert*",
    context?.projectName ? `Project: ${context.projectName}` : null,
    context?.overviewName ? `Overview: ${context.overviewName}` : null,
    `*${item.label}*`,
    item.message,
    item.currentValue ? `Nilai: ${item.currentValue}` : null,
    `Ambang: ${item.thresholdLabel}`,
    `Waktu: ${new Date().toLocaleString("id-ID")}`,
  ];
  return lines.filter(Boolean).join("\n");
}

/**
 * Record newly triggered breaches (rising edge) into local history.
 * Returns only the new breach items (with widget) for toast / WhatsApp.
 */
export function recordNewThresholdBreaches(
  projectId: string,
  overviewId: string | null | undefined,
  triggered: ThresholdBreachItem[]
): ThresholdBreachItem[] {
  if (triggered.length === 0) return [];

  const existing = readThresholdBreachHistory(projectId, overviewId);
  const openIds = new Set(
    existing
      .filter((r) => Date.now() - r.at < 24 * 60 * 60 * 1000)
      .map((r) => r.widgetId)
  );

  const freshItems: ThresholdBreachItem[] = [];
  const freshRecords: ThresholdBreachRecord[] = [];

  for (const item of triggered) {
    if (openIds.has(item.widget.id)) continue;
    freshItems.push(item);
    freshRecords.push({
      id: `${item.widget.id}-${Date.now()}`,
      widgetId: item.widget.id,
      label: item.label,
      message: item.message,
      currentValue: item.currentValue,
      thresholdLabel: item.thresholdLabel,
      at: Date.now(),
    });
  }

  if (freshRecords.length === 0) return [];

  writeThresholdBreachHistory(projectId, overviewId, [...freshRecords, ...existing]);
  return freshItems;
}

/** Client helper: kirim WA lewat proxy SheetVision. */
export async function sendThresholdWhatsAppClient(
  phoneNumbers: string,
  message: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch("/api/notify/whatsapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phoneNumbers, message }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      error?: string;
    };
    if (!res.ok || !json.success) {
      return { success: false, error: json.error ?? `HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Gagal kirim WhatsApp",
    };
  }
}
