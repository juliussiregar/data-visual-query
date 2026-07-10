"use client";

import { AlertTriangle, CheckCircle2, BellOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ThresholdViewModel } from "@/lib/widget-advanced";

interface WidgetThresholdProps {
  threshold: ThresholdViewModel;
  className?: string;
}

export function WidgetThreshold({ threshold, className }: WidgetThresholdProps) {
  const Icon = !threshold.enabled
    ? BellOff
    : threshold.triggered
      ? AlertTriangle
      : CheckCircle2;

  const tone = !threshold.enabled
    ? "border-slate-200 bg-slate-50"
    : threshold.triggered
      ? "border-red-200 bg-red-50"
      : "border-emerald-200 bg-emerald-50";

  const iconTone = !threshold.enabled
    ? "text-slate-400"
    : threshold.triggered
      ? "text-red-600"
      : "text-emerald-600";

  return (
    <article className={cn("surface-card p-4 sm:p-5", tone, className)}>
      <div className="flex items-start gap-3">
        <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", iconTone)} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900">{threshold.label}</h3>
          <p className="mt-1 text-xs text-slate-600">{threshold.message}</p>
          <dl className="mt-3 grid gap-2 text-[11px] sm:grid-cols-2">
            <div>
              <dt className="text-slate-400">Ambang</dt>
              <dd className="font-medium text-slate-700">{threshold.thresholdLabel}</dd>
            </div>
            {threshold.currentValue && (
              <div>
                <dt className="text-slate-400">Nilai saat ini</dt>
                <dd className="font-semibold tabular-nums text-slate-900">
                  {threshold.currentValue}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    </article>
  );
}
