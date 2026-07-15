import { createHash } from "crypto";
import type { ThresholdWidgetConfig } from "@/lib/types";
import {
  formatThresholdWhatsAppMessage,
  type ThresholdBreachItem,
} from "@/lib/threshold-alerts";
import {
  getWhatsAppStatus,
  parseWhatsAppPhones,
  sendWhatsAppToMany,
} from "@/lib/whatsapp-client";
import { getPrisma } from "@/lib/db/prisma";

const CHANNEL = "whatsapp";

/** Preset jeda notifikasi WhatsApp (menit) untuk UI. */
export const WHATSAPP_COOLDOWN_OPTIONS: { value: number; label: string }[] = [
  { value: 5, label: "Setiap 5 menit" },
  { value: 15, label: "Setiap 15 menit" },
  { value: 30, label: "Setiap 30 menit" },
  { value: 60, label: "Setiap 1 jam" },
  { value: 180, label: "Setiap 3 jam" },
  { value: 360, label: "Setiap 6 jam" },
  { value: 1440, label: "Setiap 24 jam" },
];

export function resolveWhatsAppNotifyMode(
  cfg?: Pick<ThresholdWidgetConfig, "whatsappNotifyMode">
): "on_change" | "repeat" {
  return cfg?.whatsappNotifyMode === "repeat" ? "repeat" : "on_change";
}

/** Default jeda (menit) bila widget lama belum punya whatsappCooldownMinutes. */
export const DEFAULT_WHATSAPP_COOLDOWN_MINUTES = 60;

export function resolveWhatsAppCooldownMs(
  cfg?: Pick<ThresholdWidgetConfig, "whatsappCooldownMinutes">
): number {
  const minutes = cfg?.whatsappCooldownMinutes;
  if (typeof minutes === "number" && Number.isFinite(minutes) && minutes > 0) {
    return Math.max(1, Math.round(minutes)) * 60 * 1000;
  }
  return DEFAULT_WHATSAPP_COOLDOWN_MINUTES * 60 * 1000;
}

export function resolveThresholdWhatsAppPhones(
  cfg?: Pick<ThresholdWidgetConfig, "whatsappPhones">
): string[] {
  const fromWidget = parseWhatsAppPhones(cfg?.whatsappPhones);
  if (fromWidget.length > 0) return fromWidget;
  return parseWhatsAppPhones(process.env.ALERT_DEFAULT_WHATSAPP_PHONES);
}

export function fingerprintForThresholdBreach(item: ThresholdBreachItem): string {
  const cfg = item.widget.thresholdConfig;
  const raw = [
    item.widget.id,
    cfg?.operator ?? "",
    cfg?.value ?? "",
    cfg?.valueTo ?? "",
    item.currentValue ?? "",
    item.thresholdLabel,
  ].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

async function getFingerprintRow(overviewId: string, widgetId: string) {
  const prisma = getPrisma();
  return prisma.alertFingerprint.findUnique({
    where: {
      overviewId_widgetId_channel: {
        overviewId,
        widgetId,
        channel: CHANNEL,
      },
    },
  });
}

/** Hapus jejak WA saat ambang sudah aman — agar breach berikutnya bisa kirim lagi. */
export async function clearThresholdWhatsAppFingerprint(
  overviewId: string,
  widgetId: string
): Promise<void> {
  const prisma = getPrisma();
  await prisma.alertFingerprint.deleteMany({
    where: {
      overviewId,
      widgetId,
      channel: CHANNEL,
    },
  });
}

/** Exported for unit verify. */
export function shouldSkipNotify(input: {
  mode: "on_change" | "repeat";
  cooldownMs: number;
  fingerprint: string;
  lastFingerprint: string | null | undefined;
  lastNotifiedAt: Date | null | undefined;
}): boolean {
  const { mode, cooldownMs, fingerprint, lastFingerprint, lastNotifiedAt } = input;
  if (!lastNotifiedAt) return false;

  const elapsed = Date.now() - lastNotifiedAt.getTime();

  if (mode === "on_change") {
    // Data/nilai sama → jangan spam
    if (lastFingerprint && lastFingerprint === fingerprint) return true;
    // Nilai berubah → tetap hormati interval (rate limit)
    return elapsed < cooldownMs;
  }

  // repeat: jeda waktu saja, meski nilai sama
  return elapsed < cooldownMs;
}

async function markNotified(input: {
  projectId: string;
  overviewId: string;
  widgetId: string;
  fingerprint: string;
  payload: string;
}): Promise<void> {
  const prisma = getPrisma();
  await prisma.alertFingerprint.upsert({
    where: {
      overviewId_widgetId_channel: {
        overviewId: input.overviewId,
        widgetId: input.widgetId,
        channel: CHANNEL,
      },
    },
    create: {
      projectId: input.projectId,
      overviewId: input.overviewId,
      widgetId: input.widgetId,
      channel: CHANNEL,
      fingerprint: input.fingerprint,
      lastNotifiedAt: new Date(),
      lastPayload: input.payload.slice(0, 2000),
    },
    update: {
      fingerprint: input.fingerprint,
      lastNotifiedAt: new Date(),
      lastPayload: input.payload.slice(0, 2000),
    },
  });
}

export type ThresholdNotifySkipReason =
  | "disabled"
  | "no_phones"
  | "cooldown"
  | "unchanged"
  | "whatsapp_not_ready";

export interface ThresholdNotifyResult {
  sent: boolean;
  skipped?: ThresholdNotifySkipReason;
  phones?: string[];
  error?: string;
}

/** Kirim WhatsApp untuk satu breach threshold (dengan dedupe server-side). */
export async function notifyThresholdBreachWhatsApp(input: {
  projectId: string;
  overviewId: string;
  item: ThresholdBreachItem;
  projectName?: string;
  overviewName?: string;
}): Promise<ThresholdNotifyResult> {
  const cfg = input.item.widget.thresholdConfig;
  if (!cfg?.notifyWhatsApp) {
    return { sent: false, skipped: "disabled" };
  }

  const phones = resolveThresholdWhatsAppPhones(cfg);
  if (phones.length === 0) {
    return { sent: false, skipped: "no_phones" };
  }

  const status = await getWhatsAppStatus();
  if (!status.ready) {
    return {
      sent: false,
      skipped: "whatsapp_not_ready",
      error: status.message ?? "WhatsApp client belum ready",
    };
  }

  const mode = resolveWhatsAppNotifyMode(cfg);
  const cooldownMs = resolveWhatsAppCooldownMs(cfg);
  const fp = fingerprintForThresholdBreach(input.item);
  const row = await getFingerprintRow(input.overviewId, input.item.widget.id);

  if (
    shouldSkipNotify({
      mode,
      cooldownMs,
      fingerprint: fp,
      lastFingerprint: row?.fingerprint,
      lastNotifiedAt: row?.lastNotifiedAt,
    })
  ) {
    const unchanged =
      mode === "on_change" && row?.fingerprint && row.fingerprint === fp;
    return {
      sent: false,
      skipped: unchanged ? "unchanged" : "cooldown",
      phones,
    };
  }

  const message = formatThresholdWhatsAppMessage(input.item, {
    projectName: input.projectName,
    overviewName: input.overviewName,
  });

  const results = await sendWhatsAppToMany(phones, message);
  const ok = results.some((r) => r.ok);
  if (!ok) {
    return {
      sent: false,
      phones,
      error: results.find((r) => !r.ok)?.error ?? "Gagal kirim WhatsApp",
    };
  }

  await markNotified({
    projectId: input.projectId,
    overviewId: input.overviewId,
    widgetId: input.item.widget.id,
    fingerprint: fp,
    payload: message,
  });

  return { sent: true, phones };
}

export function formatThresholdWhatsAppTestMessage(input?: {
  projectName?: string;
  widgetTitle?: string;
  phone?: string;
}): string {
  const lines = [
    "🚨 *SheetVision Alert (test)*",
    input?.projectName ? `Project: ${input.projectName}` : null,
    input?.widgetTitle ? `Widget: ${input.widgetTitle}` : null,
    "Ambang terlampaui — pesan uji dari SheetVision.",
    input?.phone ? `Nomor: ${input.phone}` : null,
    `Waktu: ${new Date().toLocaleString("id-ID")}`,
  ];
  return lines.filter(Boolean).join("\n");
}
