import type {
  ChartConfig,
  ChartSeriesSpec,
  ColumnMeta,
  GaugeWidgetConfig,
  SheetData,
  ThresholdOperator,
  ThresholdWidgetConfig,
  WidgetConfig,
} from "./types";
import { parseNumber, formatNumber, formatCurrencyFull, inferColumnIsCurrency, shouldFormatAsCurrency } from "./format";
import { computePeriodComparison } from "./period-comparison";
import type { QueryOperator } from "./visual-query";
import { getWidgetRows, AGGREGATION_LABELS } from "./widget-data";

function resolvedMeasure(widget: WidgetConfig, data: SheetData): string | undefined {
  const q = widget.dataQuery;
  return (
    widget.thresholdConfig?.measureKey ??
    q?.measureKey ??
    widget.valueKey ??
    data.columns.find((c) => c.type === "number")?.key
  );
}

function resolvedAggregation(widget: WidgetConfig) {
  return widget.dataQuery?.aggregation ?? widget.aggregation ?? "sum";
}

export function computeWidgetMeasureValue(
  rows: Record<string, string>[],
  measureKey: string,
  aggregation: WidgetConfig["aggregation"] = "sum"
): number | null {
  if (aggregation === "count") return rows.length;

  let sum = 0;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;

  for (const row of rows) {
    const n = parseNumber(row[measureKey] ?? "");
    if (n === null) continue;
    sum += n;
    count += 1;
    min = Math.min(min, n);
    max = Math.max(max, n);
  }
  if (count === 0) return null;

  switch (aggregation) {
    case "sum":
      return sum;
    case "avg":
      return sum / count;
    case "min":
      return min;
    case "max":
      return max;
    default:
      return count;
  }
}

function formatMeasure(
  value: number,
  measureKey: string,
  columns: ColumnMeta[],
  widget: WidgetConfig
): string {
  const col = columns.find((c) => c.key === measureKey);
  const isCurrency = shouldFormatAsCurrency(
    col ?? { key: measureKey, label: measureKey },
    widget.valueFormat ?? "auto"
  );
  return isCurrency ? formatCurrencyFull(value) : formatNumber(value);
}

export interface GaugeViewModel {
  label: string;
  displayValue: string;
  percent: number;
  mode: GaugeWidgetConfig["mode"];
  min: number;
  max: number;
  target?: number;
  zone?: "low" | "mid" | "high";
}

export function buildGaugeFromWidget(data: SheetData, widget: WidgetConfig): GaugeViewModel | null {
  const cfg: GaugeWidgetConfig = {
    mode: "value",
    min: 0,
    max: 100,
    target: 80,
    ...widget.gaugeConfig,
  };
  const rows = getWidgetRows(data, widget);
  const measure = resolvedMeasure(widget, data);
  if (!measure) return null;

  const raw = computeWidgetMeasureValue(rows, measure, resolvedAggregation(widget));
  if (raw === null) return null;

  const min = cfg.min ?? 0;
  const max = cfg.max ?? Math.max(raw, min + 1);
  const target = cfg.target ?? max;
  const col = data.columns.find((c) => c.key === measure);

  if (cfg.mode === "percent_target") {
    const pct = target > 0 ? Math.min(150, (raw / target) * 100) : 0;
    return {
      label: widget.title ?? col?.label ?? measure,
      displayValue: `${pct.toFixed(1)}%`,
      percent: Math.min(100, pct),
      mode: cfg.mode,
      min: 0,
      max: 100,
      target,
    };
  }

  const span = max - min || 1;
  const percent = Math.min(100, Math.max(0, ((raw - min) / span) * 100));
  let zone: GaugeViewModel["zone"];
  if (cfg.mode === "range") {
    if (percent < 33) zone = "low";
    else if (percent < 66) zone = "mid";
    else zone = "high";
  }

  return {
    label: widget.title ?? col?.label ?? measure,
    displayValue: formatMeasure(raw, measure, data.columns, widget),
    percent,
    mode: cfg.mode,
    min,
    max,
    target: cfg.mode === "range" ? target : undefined,
    zone,
  };
}

export function buildComparisonChartFromWidget(
  data: SheetData,
  widget: WidgetConfig
): ChartConfig | null {
  const cfg = widget.comparisonConfig;
  if (!cfg?.measureKeys?.length) return null;

  const rows = getWidgetRows(data, widget);
  const categoryKey =
    cfg.categoryKey ??
    widget.dataQuery?.groupByKey ??
    widget.categoryKey ??
    data.columns.find((c) => c.type === "category" || c.type === "text")?.key;
  if (!categoryKey) return null;

  const aggregation = resolvedAggregation(widget);
  const categories = [
    ...new Set(rows.map((r) => r[categoryKey]?.trim()).filter(Boolean) as string[]),
  ].slice(0, cfg.mode === "multi_line" ? 24 : 12);

  const series: ChartSeriesSpec[] = cfg.measureKeys.map((key) => {
    const col = data.columns.find((c) => c.key === key);
    return {
      key,
      label: col?.label ?? key,
      aggregation: aggregation ?? "sum",
      valueFormat:
        col && inferColumnIsCurrency(col) ? ("currency" as const) : ("number" as const),
    };
  });

  const multiSeriesData = categories.map((name) => {
    const catRows = rows.filter((r) => r[categoryKey] === name);
    const row: Record<string, string | number> & { name: string } = { name };
    for (const spec of series) {
      const val = computeWidgetMeasureValue(catRows, spec.key, spec.aggregation) ?? 0;
      row[spec.key] = val;
    }
    return row;
  });

  const catLabel = data.columns.find((c) => c.key === categoryKey)?.label ?? categoryKey;
  const chartType = cfg.mode === "multi_line" ? "line" : "bar";

  return {
    id: widget.id,
    title: widget.title ?? `Komparasi · ${catLabel}`,
    type: chartType,
    categoryKey,
    aggregation: aggregation ?? "sum",
    data: [],
    series,
    multiSeriesData,
    description: `${series.length} metrik · ${categories.length} kategori`,
  };
}

export function buildComparisonPeriodTable(
  data: SheetData,
  widget: WidgetConfig
): { periodColumn: string; deltas: import("./period-comparison").PeriodDelta[] } | null {
  const cfg = widget.comparisonConfig;
  const rows = getWidgetRows(data, widget);
  const periodKey = cfg?.periodKey;
  const result = computePeriodComparison(rows, data.columns, periodKey);
  if (!result) return null;

  const keys = cfg?.measureKeys?.length
    ? cfg.measureKeys
    : data.columns.filter((c) => c.type === "number").map((c) => c.key);

  return {
    periodColumn: result.periodColumn,
    deltas: result.deltas.filter((d) => keys.includes(d.measureKey)),
  };
}

export interface ThresholdViewModel {
  triggered: boolean;
  enabled: boolean;
  label: string;
  operator: ThresholdOperator;
  thresholdLabel: string;
  currentValue?: string;
  currentNumeric?: number;
  message: string;
  severity: "ok" | "warning" | "critical";
}

const THRESHOLD_OPERATOR_LABELS: Record<string, string> = {
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  equals: "=",
  not_equals: "≠",
  between: "antara",
  pct_change_gt: "Δ% >",
  pct_change_lt: "Δ% <",
};

function matchNumeric(
  value: number,
  operator: QueryOperator,
  threshold: string,
  thresholdTo?: string
): boolean {
  const a = parseNumber(threshold);
  const b = parseNumber(thresholdTo ?? "");
  if (a === null) return false;
  switch (operator) {
    case "gt":
      return value > a;
    case "gte":
      return value >= a;
    case "lt":
      return value < a;
    case "lte":
      return value <= a;
    case "equals":
      return value === a;
    case "not_equals":
      return value !== a;
    case "between":
      return b !== null && value >= a && value <= b;
    default:
      return false;
  }
}

export function evaluateThresholdFromWidget(
  data: SheetData,
  widget: WidgetConfig
): ThresholdViewModel | null {
  const cfg: ThresholdWidgetConfig = {
    enabled: true,
    operator: "gt",
    value: "0",
    showCurrentValue: true,
    ...widget.thresholdConfig,
  };
  if (!cfg.enabled) {
    return {
      triggered: false,
      enabled: false,
      label: widget.title ?? "Threshold",
      operator: cfg.operator,
      thresholdLabel: "—",
      message: "Monitoring dinonaktifkan",
      severity: "ok",
    };
  }

  const rows = getWidgetRows(data, widget);
  const measure = cfg.measureKey ?? resolvedMeasure(widget, data);
  if (!measure) return null;

  const aggregation = resolvedAggregation(widget);
  const current = computeWidgetMeasureValue(rows, measure, aggregation);
  if (current === null) return null;

  let compareValue = current;
  let displayCurrent = formatMeasure(current, measure, data.columns, widget);

  if (cfg.operator === "pct_change_gt" || cfg.operator === "pct_change_lt") {
    const periodResult = computePeriodComparison(
      rows,
      data.columns,
      cfg.periodKey
    );
    const delta = periodResult?.deltas.find((d) => d.measureKey === measure);
    if (!delta) return null;
    compareValue = delta.deltaPercent;
    displayCurrent = `${delta.deltaPercent >= 0 ? "+" : ""}${delta.deltaPercent.toFixed(1)}%`;
  }

  const op = cfg.operator === "pct_change_gt" || cfg.operator === "pct_change_lt"
    ? cfg.operator === "pct_change_gt"
      ? "gt"
      : "lt"
    : cfg.operator;

  const triggered = matchNumeric(compareValue, op as QueryOperator, cfg.value, cfg.valueTo);
  const opLabel = THRESHOLD_OPERATOR_LABELS[cfg.operator] ?? cfg.operator;
  const thresholdLabel =
    cfg.operator === "between"
      ? `${cfg.value} – ${cfg.valueTo ?? ""}`
      : `${opLabel} ${cfg.value}${cfg.operator.startsWith("pct_change") ? "%" : ""}`;

  return {
    triggered,
    enabled: true,
    label: cfg.alertLabel ?? widget.title ?? data.columns.find((c) => c.key === measure)?.label ?? measure,
    operator: cfg.operator,
    thresholdLabel,
    currentValue: cfg.showCurrentValue !== false ? displayCurrent : undefined,
    currentNumeric: compareValue,
    message: triggered
      ? `Ambang terlampaui (${thresholdLabel})`
      : `Dalam batas aman (${thresholdLabel})`,
    severity: triggered ? "critical" : "ok",
  };
}

export function defaultGaugeConfig(data: SheetData): GaugeWidgetConfig {
  const numeric = data.columns.find((c) => c.type === "number");
  return { mode: "value", min: 0, max: 100, target: 80 };
}

export function defaultComparisonConfig(data: SheetData): import("./types").ComparisonWidgetConfig {
  const nums = data.columns.filter((c) => c.type === "number").slice(0, 3);
  const cat = data.columns.find((c) => c.type === "category" || c.type === "text");
  return {
    mode: "side_by_side",
    categoryKey: cat?.key,
    measureKeys: nums.map((c) => c.key),
  };
}

export function defaultThresholdConfig(data: SheetData): ThresholdWidgetConfig {
  const numeric = data.columns.find((c) => c.type === "number");
  return {
    enabled: true,
    measureKey: numeric?.key,
    operator: "gt",
    value: "0",
    showCurrentValue: true,
  };
}

export { AGGREGATION_LABELS };
