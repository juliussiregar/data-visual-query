"use client";

import { BarChart3, Copy, Gauge, GitCompare } from "lucide-react";

const EXAMPLE_CHARTS = [
  {
    id: "bar-comparison",
    title: "Bar — Perbandingan Kolom",
    desc: "Bandingkan dua measure atau kategori secara side-by-side.",
    icon: GitCompare,
    config: { chartType: "bar", mode: "column_comparison" },
  },
  {
    id: "line-trend",
    title: "Line — Tren Waktu",
    desc: "Seri waktu dengan satu dimensi tanggal dan satu measure.",
    icon: BarChart3,
    config: { chartType: "line", mode: "time_series" },
  },
  {
    id: "donut-distribution",
    title: "Donut — Distribusi",
    desc: "Proporsi kategori terhadap total.",
    icon: BarChart3,
    config: { chartType: "donut", mode: "distribution" },
  },
  {
    id: "gauge-threshold",
    title: "Gauge + Threshold",
    desc: "Nilai tunggal dengan range min/max dan alert opsional.",
    icon: Gauge,
    config: { chartType: "gauge", mode: "single_metric" },
  },
  {
    id: "stacked-bar",
    title: "Stacked Bar — Komposisi",
    desc: "Breakdown kategori dalam satu dimensi utama.",
    icon: BarChart3,
    config: { chartType: "stackedBar", mode: "composition" },
  },
  {
    id: "area-comparison",
    title: "Area — Dua Seri",
    desc: "Perbandingan dua kolom numerik dalam satu chart.",
    icon: GitCompare,
    config: { chartType: "area", mode: "dual_series" },
  },
] as const;

interface ExampleChartsPlaceholderProps {
  onCopyConfig?: (config: Record<string, unknown>, title: string) => void;
}

export function ExampleChartsPlaceholder({ onCopyConfig }: ExampleChartsPlaceholderProps) {
  const handleCopy = async (config: Record<string, unknown>, title: string) => {
    const payload = JSON.stringify({ title, ...config }, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      onCopyConfig?.(config, title);
    } catch {
      onCopyConfig?.(config, title);
    }
  };

  return (
    <div className="space-y-6 py-2">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Example Chart</h2>
        <p className="mt-1 text-sm text-slate-500">
          Galeri referensi chart — salin konfigurasi lalu tempel saat membuat widget di Dashboard.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {EXAMPLE_CHARTS.map((item) => (
          <article
            key={item.id}
            className="flex flex-col rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="mb-3 flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <item.icon className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-800">{item.title}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{item.desc}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy({ ...item.config }, item.title)}
              className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700"
            >
              <Copy className="h-3.5 w-3.5" />
              Salin konfigurasi
            </button>
          </article>
        ))}
      </div>

      <p className="text-xs text-slate-400">
        Fase 4 akan menambah lebih banyak preset. Saat ini: copy JSON konfigurasi ke clipboard.
      </p>
    </div>
  );
}
