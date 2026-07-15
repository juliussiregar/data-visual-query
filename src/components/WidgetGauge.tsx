"use client";

import { cn } from "@/lib/utils";
import type { GaugeViewModel } from "@/lib/widget-advanced";

const ZONE_COLORS = {
  low: "#ef4444",
  mid: "#f59e0b",
  high: "#10b981",
};

interface WidgetGaugeProps {
  gauge: GaugeViewModel;
  className?: string;
}

export function WidgetGauge({ gauge, className }: WidgetGaugeProps) {
  const strokeColor =
    gauge.mode === "range" && gauge.zone
      ? ZONE_COLORS[gauge.zone]
      : gauge.percent >= 80
        ? "#10b981"
        : gauge.percent >= 50
          ? "#6366f1"
          : "#f59e0b";

  const radius = 54;
  const circumference = Math.PI * radius;
  const offset = circumference - (gauge.percent / 100) * circumference;

  return (
    <article className={cn("surface-card p-4 sm:p-5", className)}>
      <p className="text-xs font-medium text-slate-500">{gauge.label}</p>
      <div className="mt-3 flex flex-col items-center">
        <div className="relative h-28 w-44">
          <svg viewBox="0 0 120 70" className="h-full w-full">
            <path
              d="M 12 60 A 54 54 0 0 1 108 60"
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <path
              d="M 12 60 A 54 54 0 0 1 108 60"
              fill="none"
              stroke={strokeColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-x-0 bottom-0 text-center">
            <p className="text-2xl font-bold tabular-nums text-slate-900">{gauge.displayValue}</p>
          </div>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          {gauge.mode === "percent_target" && gauge.target != null
            ? `Target: ${gauge.target.toLocaleString("id-ID")}`
            : `${gauge.min.toLocaleString("id-ID")} – ${gauge.max.toLocaleString("id-ID")}`}
        </p>
      </div>
    </article>
  );
}
