import type { ChartType, WidgetConfig, WidgetType, WidgetVisualShape } from "./types";
import type { SheetData } from "./types";
import { EMPTY_WIDGET_DATA_QUERY, defaultTableDisplayColumns } from "./widget-data";
import { defaultLayoutWidth } from "./widget-layout";
import { defaultGridSize } from "./overview-grid";
import {
  defaultComparisonConfig,
  defaultGaugeConfig,
  defaultThresholdConfig,
} from "./widget-advanced";

export interface WidgetShapeDef {
  id: WidgetVisualShape;
  label: string;
  description: string;
  widgetType: WidgetType;
  chartType?: ChartType;
  needsGroupBy: boolean;
  needsAggregation: boolean;
}

export const WIDGET_SHAPES: WidgetShapeDef[] = [
  {
    id: "stat",
    label: "Big Number",
    description: "One headline metric (total, average, count…)",
    widgetType: "chart",
    needsGroupBy: false,
    needsAggregation: true,
  },
  {
    id: "bar",
    label: "Bar Chart",
    description: "Compare categories side by side",
    widgetType: "chart",
    chartType: "bar",
    needsGroupBy: true,
    needsAggregation: true,
  },
  {
    id: "line",
    label: "Line Chart",
    description: "Show trends over categories",
    widgetType: "chart",
    chartType: "line",
    needsGroupBy: true,
    needsAggregation: true,
  },
  {
    id: "donut",
    label: "Donut Chart",
    description: "Share of each category",
    widgetType: "chart",
    chartType: "donut",
    needsGroupBy: true,
    needsAggregation: true,
  },
  {
    id: "distribution",
    label: "Distribution",
    description: "Horizontal bars by group",
    widgetType: "distribution",
    needsGroupBy: true,
    needsAggregation: true,
  },
  {
    id: "ranking",
    label: "Top List",
    description: "Ranked rows by a numeric column",
    widgetType: "top_records",
    needsGroupBy: false,
    needsAggregation: false,
  },
  {
    id: "table",
    label: "Data Table",
    description: "Filtered rows with chosen columns",
    widgetType: "chart",
    needsGroupBy: false,
    needsAggregation: false,
  },
  {
    id: "gauge",
    label: "Gauge",
    description: "Single metric on a gauge (min/max, target %, zones)",
    widgetType: "chart",
    needsGroupBy: false,
    needsAggregation: true,
  },
  {
    id: "comparison",
    label: "Comparison Chart",
    description: "Compare multiple metrics side by side or over time",
    widgetType: "chart",
    needsGroupBy: true,
    needsAggregation: true,
  },
  {
    id: "threshold",
    label: "Threshold Alert",
    description: "Monitor a metric against configurable rules",
    widgetType: "chart",
    needsGroupBy: false,
    needsAggregation: true,
  },
];

export const WIDGET_SHAPE_GROUPS: {
  label: string;
  description: string;
  ids: WidgetVisualShape[];
}[] = [
  {
    label: "Numbers",
    description: "Single KPI-style values",
    ids: ["stat"],
  },
  {
    label: "Charts",
    description: "Visual comparisons",
    ids: ["bar", "line", "donut", "distribution"],
  },
  {
    label: "Lists & tables",
    description: "Rows you can scan",
    ids: ["ranking", "table"],
  },
  {
    label: "Advanced",
    description: "Gauge, comparison & threshold",
    ids: ["gauge", "comparison", "threshold"],
  },
];

export function getShapeDef(id: WidgetVisualShape): WidgetShapeDef | undefined {
  return WIDGET_SHAPES.find((s) => s.id === id);
}

export function createWidgetFromShape(
  shapeId: WidgetVisualShape,
  data: SheetData,
  maxOrder: number,
  sourceTable?: string
): WidgetConfig {
  const shape = getShapeDef(shapeId)!;
  const categoryCol = data.columns.find((c) => c.type === "category" || c.type === "text");
  const numericCol = data.columns.find((c) => c.type === "number");
  const groupBy = categoryCol?.key;
  const measure = numericCol?.key;
  const defaultColumns = defaultTableDisplayColumns(data.columns);
  const layoutWidth = defaultLayoutWidth(shapeId);
  const gridDefaults = defaultGridSize({
    visualShape: shapeId,
    layoutWidth,
  } as WidgetConfig);

  const base: WidgetConfig = {
    id: `w-${crypto.randomUUID()}`,
    type: shape.widgetType,
    visualShape: shapeId,
    visible: true,
    order: maxOrder + 1,
    layoutWidth,
    gridColSpan: gridDefaults.colSpan,
    gridRowSpan: gridDefaults.rowSpan,
    span: shapeId === "stat" ? 1 : shapeId === "bar" || shapeId === "line" || shapeId === "table" || shapeId === "comparison" ? 2 : 1,
    chartType: shape.chartType,
    categoryKey: groupBy,
    valueKey: measure,
    aggregation: "count",
    title: shape.label,
    ...(sourceTable ? { sourceTable } : {}),
    dataQuery: {
      ...EMPTY_WIDGET_DATA_QUERY,
      groupByKey: groupBy,
      measureKey: measure,
      aggregation: shapeId === "stat" && measure ? "sum" : "count",
      limit: shapeId === "ranking" ? 10 : shapeId === "table" ? undefined : 12,
      displayColumns: shapeId === "table" ? defaultColumns : undefined,
      sort:
        shapeId === "ranking" && measure
          ? { columnKey: measure, direction: "desc" }
          : shapeId === "table" && defaultColumns[0]
            ? { columnKey: defaultColumns[0], direction: "asc" }
            : null,
    },
  };

  if (shapeId === "gauge") {
    return { ...base, gaugeConfig: defaultGaugeConfig(data), aggregation: "sum" };
  }
  if (shapeId === "comparison") {
    const comp = defaultComparisonConfig(data);
    return {
      ...base,
      layoutWidth: "full",
      comparisonConfig: comp,
      categoryKey: comp.categoryKey,
      dataQuery: {
        ...base.dataQuery!,
        groupByKey: comp.categoryKey,
        aggregation: "sum",
      },
    };
  }
  if (shapeId === "threshold") {
    const thr = defaultThresholdConfig(data);
    return {
      ...base,
      thresholdConfig: thr,
      valueKey: thr.measureKey,
      dataQuery: {
        ...base.dataQuery!,
        measureKey: thr.measureKey,
        aggregation: "sum",
      },
    };
  }

  return base;
}

/** Switch visual shape while keeping identity, title, source, and shared query fields. */
export function applyShapeToWidget(
  widget: WidgetConfig,
  shapeId: WidgetVisualShape,
  data: SheetData
): WidgetConfig {
  const next = createWidgetFromShape(shapeId, data, widget.order - 1, widget.sourceTable);
  const prevQ = widget.dataQuery ?? EMPTY_WIDGET_DATA_QUERY;
  const nextQ = next.dataQuery ?? EMPTY_WIDGET_DATA_QUERY;

  return {
    ...next,
    id: widget.id,
    order: widget.order,
    visible: widget.visible !== false,
    title: widget.title?.trim() ? widget.title : next.title,
    sourceTable: widget.sourceTable ?? next.sourceTable,
    layoutWidth: widget.layoutWidth ?? next.layoutWidth,
    gridColSpan: widget.gridColSpan ?? next.gridColSpan,
    gridRowSpan: widget.gridRowSpan ?? next.gridRowSpan,
    tablePanelHeightPx: shapeId === "table" ? widget.tablePanelHeightPx : undefined,
    dataQuery: {
      ...nextQ,
      conditions: prevQ.conditions ?? [],
      groupByKey: prevQ.groupByKey ?? nextQ.groupByKey,
      measureKey: prevQ.measureKey ?? nextQ.measureKey,
      aggregation: prevQ.aggregation ?? nextQ.aggregation,
      limit: shapeId === "table" ? prevQ.limit : nextQ.limit ?? prevQ.limit,
      displayColumns:
        shapeId === "table"
          ? prevQ.displayColumns?.length
            ? prevQ.displayColumns
            : nextQ.displayColumns
          : undefined,
      tableSummary: shapeId === "table" ? prevQ.tableSummary : undefined,
      sort: shapeId === "ranking" || shapeId === "table" ? prevQ.sort ?? nextQ.sort : nextQ.sort,
      visualSql: prevQ.visualSql,
    },
    categoryKey: prevQ.groupByKey ?? widget.categoryKey ?? next.categoryKey,
    valueKey: prevQ.measureKey ?? widget.valueKey ?? next.valueKey,
    aggregation: prevQ.aggregation ?? widget.aggregation ?? next.aggregation,
    gaugeConfig: shapeId === "gauge" ? next.gaugeConfig ?? widget.gaugeConfig : undefined,
    comparisonConfig:
      shapeId === "comparison" ? next.comparisonConfig ?? widget.comparisonConfig : undefined,
    thresholdConfig:
      shapeId === "threshold" ? next.thresholdConfig ?? widget.thresholdConfig : undefined,
  };
}
