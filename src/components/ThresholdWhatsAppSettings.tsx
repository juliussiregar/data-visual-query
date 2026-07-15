"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import type { ThresholdWidgetConfig } from "@/lib/types";
import {
  formatThresholdWhatsAppTestMessage,
  WHATSAPP_COOLDOWN_OPTIONS,
} from "@/lib/threshold-alert-notify";
import { sendThresholdWhatsAppClient } from "@/lib/threshold-alerts";
import { cn } from "@/lib/utils";

interface ThresholdWhatsAppSettingsProps {
  cfg: ThresholdWidgetConfig;
  enabled: boolean;
  widgetTitle?: string;
  projectName?: string;
  onChange: (patch: Partial<ThresholdWidgetConfig>) => void;
}

export function ThresholdWhatsAppSettings({
  cfg,
  enabled,
  widgetTitle,
  projectName,
  onChange,
}: ThresholdWhatsAppSettingsProps) {
  const [waReady, setWaReady] = useState<boolean | null>(null);
  const [waMessage, setWaMessage] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const notifyMode = cfg.whatsappNotifyMode === "repeat" ? "repeat" : "on_change";
  const cooldownMinutes = cfg.whatsappCooldownMinutes ?? 60;

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/notify/whatsapp", { cache: "no-store" });
      const json = (await res.json()) as { ready?: boolean; message?: string };
      setWaReady(Boolean(json.ready));
      setWaMessage(json.message ?? null);
    } catch {
      setWaReady(false);
      setWaMessage("Tidak bisa cek status gateway");
    }
  }, []);

  useEffect(() => {
    if (!cfg.notifyWhatsApp) return;
    void refreshStatus();
  }, [cfg.notifyWhatsApp, refreshStatus]);

  const handleTestSend = async () => {
    const phone = (cfg.whatsappPhones ?? "").split(/[,;\s]+/)[0]?.trim();
    if (!phone) {
      setTestResult({ ok: false, text: "Isi minimal satu nomor dulu" });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const message = formatThresholdWhatsAppTestMessage({
      projectName,
      widgetTitle,
      phone,
    });
    const result = await sendThresholdWhatsAppClient(phone, message);
    setTesting(false);
    if (result.success) {
      setTestResult({ ok: true, text: `Pesan uji terkirim ke ${phone}` });
    } else {
      setTestResult({ ok: false, text: result.error ?? "Gagal kirim" });
    }
  };

  if (!cfg.notifyWhatsApp) return null;

  return (
    <div className="space-y-2 rounded-lg border border-emerald-100 bg-emerald-50/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-800">
          <MessageCircle className="h-3.5 w-3.5" />
          WhatsApp gateway
        </span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
            waReady === null
              ? "bg-slate-100 text-slate-500"
              : waReady
                ? "bg-emerald-100 text-emerald-700"
                : "bg-amber-100 text-amber-800"
          )}
        >
          {waReady === null ? "Memeriksa…" : waReady ? "Ready" : "Belum ready"}
        </span>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-slate-600">
          Nomor WhatsApp (pisah koma)
        </span>
        <input
          value={cfg.whatsappPhones ?? ""}
          disabled={!enabled}
          onChange={(e) => onChange({ whatsappPhones: e.target.value })}
          placeholder="081234567890, 62812…"
          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
        />
      </label>

      <fieldset className="space-y-1.5">
        <legend className="text-[11px] font-medium text-slate-600">
          Jika data / nilai tidak berubah
        </legend>
        <label className="flex items-start gap-2 text-xs text-slate-700">
          <input
            type="radio"
            className="mt-0.5"
            name="wa-notify-mode"
            checked={notifyMode === "on_change"}
            disabled={!enabled}
            onChange={() => onChange({ whatsappNotifyMode: "on_change" })}
          />
          <span>
            <span className="font-medium">Jangan kirim ulang</span>
            <span className="mt-0.5 block text-[10px] text-slate-500">
              Notifikasi hanya kalau angkanya berubah. Disarankan.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-xs text-slate-700">
          <input
            type="radio"
            className="mt-0.5"
            name="wa-notify-mode"
            checked={notifyMode === "repeat"}
            disabled={!enabled}
            onChange={() => onChange({ whatsappNotifyMode: "repeat" })}
          />
          <span>
            <span className="font-medium">Ulangi berkala</span>
            <span className="mt-0.5 block text-[10px] text-slate-500">
              Kirim reminder rutin selama masih melampaui ambang.
            </span>
          </span>
        </label>
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-slate-600">
          {notifyMode === "repeat" ? "Seberapa sering reminder" : "Jeda antar notifikasi"}
        </span>
        <select
          value={String(cooldownMinutes)}
          disabled={!enabled}
          onChange={(e) =>
            onChange({ whatsappCooldownMinutes: Number(e.target.value) })
          }
          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
        >
          {WHATSAPP_COOLDOWN_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <span className="text-[10px] text-slate-500">
          {notifyMode === "on_change"
            ? "Contoh interval 5 menit: nilai berubah → boleh kirim; lalu diam dulu 5 menit meski nilai berubah lagi. Kalau nilai tidak berubah → tidak kirim sama sekali."
            : "Contoh interval 5 menit: selama ambang masih terlampaui, kirim reminder tiap 5 menit (meski angka sama)."}
        </span>
      </label>

      {!waReady && waMessage && (
        <span className="text-[10px] text-amber-700">{waMessage}</span>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!enabled || testing}
          onClick={() => void handleTestSend()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
        >
          {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
          Kirim pesan uji
        </button>
        <button
          type="button"
          onClick={() => void refreshStatus()}
          className="text-[10px] text-slate-500 underline hover:text-slate-700"
        >
          Cek ulang gateway
        </button>
      </div>

      {testResult && (
        <p
          className={cn(
            "text-[11px]",
            testResult.ok ? "text-emerald-700" : "text-red-600"
          )}
        >
          {testResult.text}
        </p>
      )}
    </div>
  );
}
