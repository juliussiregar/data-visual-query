"use client";

import type { ChartConfig } from "@/lib/types";
import { ChartCard } from "./ChartCard";
import { PeriodComparisonPanel } from "./PeriodComparisonPanel";
import type { PeriodDelta } from "@/lib/period-comparison";

interface WidgetComparisonProps {
  chart?: ChartConfig | null;
  periodTable?: { periodColumn: string; deltas: PeriodDelta[] } | null;
  headerActions?: React.ReactNode;
  onTypeChange?: (mode: "bar" | "line") => void;
  mode: "side_by_side" | "multi_line" | "period_table";
}

export function WidgetComparison({
  chart,
  periodTable,
  headerActions,
  onTypeChange,
  mode,
}: WidgetComparisonProps) {
  if (mode === "period_table" && periodTable) {
    return (
      <PeriodComparisonPanel
        periodColumn={periodTable.periodColumn}
        deltas={periodTable.deltas}
      />
    );
  }

  if (!chart) return null;

  return (
    <ChartCard
      chart={chart}
      controlledType={chart.type}
      showTypePicker={Boolean(onTypeChange)}
      pickerStyle="chips"
      headerActions={headerActions}
      onTypeChange={
        onTypeChange
          ? (t) => {
              if (t === "bar" || t === "line") onTypeChange(t);
            }
          : undefined
      }
    />
  );
}
