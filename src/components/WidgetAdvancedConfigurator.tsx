"use client";

import type { ColumnMeta, SheetData, WidgetConfig } from "@/lib/types";
import type {
  ComparisonWidgetConfig,
  GaugeWidgetConfig,
  ThresholdWidgetConfig,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { QUERY_OPERATORS, OPERATOR_LABELS } from "@/lib/visual-query";
import { ThresholdWhatsAppSettings } from "./ThresholdWhatsAppSettings";

interface WidgetAdvancedConfiguratorProps {
  data: SheetData;
  widget: WidgetConfig;
  onChange: (patch: Partial<WidgetConfig>) => void;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </p>
      {children}
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-slate-600">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-slate-600">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
      />
    </label>
  );
}

function toggleMeasureKey(keys: string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
}

export function WidgetAdvancedConfigurator({
  data,
  widget,
  onChange,
}: WidgetAdvancedConfiguratorProps) {
  const numericCols = data.columns.filter((c) => c.type === "number");
  const categoryCols = data.columns.filter((c) => c.type === "category" || c.type === "text");
  const periodCols = data.columns.filter(
    (c) => c.type === "category" || c.type === "date" || c.type === "text"
  );

  if (widget.visualShape === "gauge") {
    const cfg: GaugeWidgetConfig = {
      mode: "value",
      min: 0,
      max: 100,
      target: 80,
      ...widget.gaugeConfig,
    };
    return (
      <Section title="Gauge">
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Mode"
            value={cfg.mode}
            onChange={(mode) =>
              onChange({
                gaugeConfig: {
                  ...cfg,
                  mode: mode as GaugeWidgetConfig["mode"],
                },
              })
            }
            options={[
              { value: "value", label: "Nilai (min–max)" },
              { value: "percent_target", label: "% dari target" },
              { value: "range", label: "Zona warna (range)" },
            ]}
          />
          {cfg.mode !== "percent_target" && (
            <>
              <NumberField
                label="Min"
                value={String(cfg.min ?? 0)}
                onChange={(v) =>
                  onChange({ gaugeConfig: { ...cfg, min: Number(v) || 0 } })
                }
              />
              <NumberField
                label="Max"
                value={String(cfg.max ?? 100)}
                onChange={(v) =>
                  onChange({ gaugeConfig: { ...cfg, max: Number(v) || 100 } })
                }
              />
            </>
          )}
          {(cfg.mode === "percent_target" || cfg.mode === "range") && (
            <NumberField
              label="Target"
              value={String(cfg.target ?? 80)}
              onChange={(v) =>
                onChange({ gaugeConfig: { ...cfg, target: Number(v) || 0 } })
              }
            />
          )}
        </div>
      </Section>
    );
  }

  if (widget.visualShape === "comparison") {
    const cfg: ComparisonWidgetConfig = {
      mode: "side_by_side",
      measureKeys: [],
      ...widget.comparisonConfig,
    };
    return (
      <Section title="Chart komparasi">
        <div className="space-y-3">
          <SelectField
            label="Mode visual"
            value={cfg.mode}
            onChange={(mode) =>
              onChange({
                comparisonConfig: {
                  ...cfg,
                  mode: mode as ComparisonWidgetConfig["mode"],
                },
              })
            }
            options={[
              { value: "side_by_side", label: "Bar side-by-side" },
              { value: "multi_line", label: "Multi-line" },
              { value: "period_table", label: "Tabel periode" },
            ]}
          />
          {cfg.mode !== "period_table" && (
            <SelectField
              label="Kategori (sumbu X)"
              value={cfg.categoryKey ?? ""}
              onChange={(categoryKey) =>
                onChange({ comparisonConfig: { ...cfg, categoryKey } })
              }
              options={[
                { value: "", label: "Otomatis" },
                ...categoryCols.map((c) => ({ value: c.key, label: c.label })),
              ]}
            />
          )}
          {cfg.mode === "period_table" && (
            <SelectField
              label="Kolom periode"
              value={cfg.periodKey ?? ""}
              onChange={(periodKey) =>
                onChange({ comparisonConfig: { ...cfg, periodKey } })
              }
              options={[
                { value: "", label: "Deteksi otomatis" },
                ...periodCols.map((c) => ({ value: c.key, label: c.label })),
              ]}
            />
          )}
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-slate-600">Metrik dibandingkan</p>
            <div className="flex flex-wrap gap-1.5">
              {numericCols.map((col: ColumnMeta) => {
                const active = cfg.measureKeys.includes(col.key);
                return (
                  <button
                    key={col.key}
                    type="button"
                    onClick={() =>
                      onChange({
                        comparisonConfig: {
                          ...cfg,
                          measureKeys: toggleMeasureKey(cfg.measureKeys, col.key),
                        },
                      })
                    }
                    className={cn(
                      "rounded-lg border px-2 py-1 text-[11px] font-medium",
                      active
                        ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 bg-white text-slate-600"
                    )}
                  >
                    {col.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Section>
    );
  }

  if (widget.visualShape === "threshold") {
    const cfg: ThresholdWidgetConfig = {
      enabled: true,
      operator: "gt",
      value: "0",
      showCurrentValue: true,
      ...widget.thresholdConfig,
    };
    const thresholdOps = [
      ...QUERY_OPERATORS.filter((o) =>
        ["gt", "gte", "lt", "lte", "equals", "not_equals", "between"].includes(o)
      ),
      "pct_change_gt" as const,
      "pct_change_lt" as const,
    ];
    return (
      <Section title="Threshold">
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={cfg.enabled}
              onChange={(e) =>
                onChange({ thresholdConfig: { ...cfg, enabled: e.target.checked } })
              }
            />
            Aktifkan monitoring
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={cfg.notifyInApp !== false}
              disabled={!cfg.enabled}
              onChange={(e) =>
                onChange({ thresholdConfig: { ...cfg, notifyInApp: e.target.checked } })
              }
            />
            Notifikasi in-app saat terlampaui
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(cfg.notifyWhatsApp)}
              disabled={!cfg.enabled}
              onChange={(e) =>
                onChange({
                  thresholdConfig: {
                    ...cfg,
                    notifyWhatsApp: e.target.checked,
                    ...(e.target.checked
                      ? {
                          whatsappNotifyMode: cfg.whatsappNotifyMode ?? "on_change",
                          whatsappCooldownMinutes: cfg.whatsappCooldownMinutes ?? 60,
                        }
                      : {}),
                  },
                })
              }
            />
            Kirim WhatsApp saat terlampaui
          </label>
          <ThresholdWhatsAppSettings
            cfg={cfg}
            enabled={cfg.enabled}
            widgetTitle={widget.title}
            onChange={(patch) =>
              onChange({ thresholdConfig: { ...cfg, ...patch } })
            }
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Kolom ukur"
              value={cfg.measureKey ?? ""}
              onChange={(measureKey) =>
                onChange({ thresholdConfig: { ...cfg, measureKey } })
              }
              options={[
                { value: "", label: "Dari konfigurasi data" },
                ...numericCols.map((c) => ({ value: c.key, label: c.label })),
              ]}
            />
            <SelectField
              label="Operator"
              value={cfg.operator}
              onChange={(operator) =>
                onChange({
                  thresholdConfig: {
                    ...cfg,
                    operator: operator as ThresholdWidgetConfig["operator"],
                  },
                })
              }
              options={thresholdOps.map((o) => ({
                value: o,
                label:
                  o === "pct_change_gt"
                    ? "% perubahan >"
                    : o === "pct_change_lt"
                      ? "% perubahan <"
                      : OPERATOR_LABELS[o as keyof typeof OPERATOR_LABELS] ?? o,
              }))}
            />
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-600">Nilai ambang</span>
              <input
                value={cfg.value}
                onChange={(e) =>
                  onChange({ thresholdConfig: { ...cfg, value: e.target.value } })
                }
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
              />
            </label>
            {cfg.operator === "between" && (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-600">Sampai</span>
                <input
                  value={cfg.valueTo ?? ""}
                  onChange={(e) =>
                    onChange({ thresholdConfig: { ...cfg, valueTo: e.target.value } })
                  }
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                />
              </label>
            )}
            {(cfg.operator === "pct_change_gt" || cfg.operator === "pct_change_lt") && (
              <SelectField
                label="Kolom periode"
                value={cfg.periodKey ?? ""}
                onChange={(periodKey) =>
                  onChange({ thresholdConfig: { ...cfg, periodKey } })
                }
                options={[
                  { value: "", label: "Deteksi otomatis" },
                  ...periodCols.map((c) => ({ value: c.key, label: c.label })),
                ]}
              />
            )}
          </div>
        </div>
      </Section>
    );
  }

  return null;
}
