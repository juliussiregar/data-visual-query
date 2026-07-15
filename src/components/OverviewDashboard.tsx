"use client";

import { useEffect, useCallback, useState } from "react";
import type { DashboardLayout, SheetData, WidgetConfig, WidgetVisualShape, ChartType } from "@/lib/types";
import { getVisibleWidgets, updateWidget } from "@/lib/layout";
import { resolveChartForWidget } from "@/lib/chart-builder";
import type { TableRelation } from "@/lib/sql-query-types";
import type { DerivedField } from "@/lib/derived-fields";
import { sheetDataWithDerivedFields } from "@/lib/derived-fields";
import { resolveWidgetSheetData } from "@/lib/db-table-datasets";
import type { LayoutSyncStatus } from "@/hooks/useLayoutAutoSave";
import { ChartCard } from "./ChartCard";
import { StatusDistribution } from "./StatusDistribution";
import { TopRecords } from "./TopRecords";
import { LayoutEditToolbar } from "./LayoutEditToolbar";
import { DashboardBuilderModal } from "./DashboardBuilderModal";
import { OverviewEmptyRecommendations } from "./OverviewEmptyRecommendations";
import { WidgetStatCard } from "./WidgetStatCard";
import {
  buildDistributionFromWidget,
  buildStatFromWidget,
  buildTableFromWidget,
  buildTopRecordsFromWidget,
} from "@/lib/widget-data";
import { DataTable } from "./DataTable";
import { TableWidgetPanel } from "./TableWidgetPanel";
import {
  TABLE_AUTO_FIT_MAX_ROWS,
  idealTableGridRowSpan,
  preferredTablePanelHeight,
  resolveTablePanelHeight,
  tablePanelHeightFromRowSpan,
  tablePanelNeedsScroll,
} from "@/lib/table-panel";
import { cn } from "@/lib/utils";
import { Pencil, Download, ChevronLeft } from "lucide-react";
import { buildLayoutFromTemplate } from "@/lib/dashboard-templates";
import { buildCsvFromRows, downloadCsv } from "@/lib/report-schedule";
import { useToast } from "./ToastProvider";
import { WidgetGauge } from "./WidgetGauge";
import { WidgetComparison } from "./WidgetComparison";
import { WidgetThreshold } from "./WidgetThreshold";
import {
  buildGaugeFromWidget,
  buildComparisonChartFromWidget,
  buildComparisonPeriodTable,
  evaluateThresholdFromWidget,
} from "@/lib/widget-advanced";
import {
  normalizeGridDensity,
  overviewRootSpacing,
  type GridDensity,
} from "@/lib/grid-density";
import { gridResizeBounds, widgetGridPatch } from "@/lib/overview-grid";
import { OverviewWidgetCanvas } from "./OverviewWidgetCanvas";
import { OverviewLayoutEditCoach } from "./OverviewLayoutEditCoach";

interface OverviewDashboardProps {
  data: SheetData;
  derivedFields?: DerivedField[];
  dbDatasets?: Record<string, SheetData> | null;
  activeDbTables?: string[];
  tableRelations?: TableRelation[];
  layout: DashboardLayout;
  sheetUrls: string[];
  syncStatus: LayoutSyncStatus;
  linkCopied: boolean;
  onBuilderOpenChange?: (open: boolean) => void;
  onSaveLayout: (layout: DashboardLayout) => void;
  onSaveNow: (layout?: DashboardLayout) => void;
  onResetLayout: () => void;
  onCopyLink: () => void;
  onAddSheet: (url: string) => void;
  onRemoveSheet: (url: string) => void;
  onToggleMerge: (enabled: boolean) => void;
  onReloadMerged: () => void;
  onDerivedFieldsChange?: (fields: DerivedField[]) => void | Promise<void>;
  onBackToGallery?: () => void;
  overviewName?: string;
  canEditLayout?: boolean;
}

export function OverviewDashboard({
  data,
  derivedFields = [],
  dbDatasets,
  activeDbTables = [],
  tableRelations,
  layout,
  sheetUrls,
  syncStatus,
  linkCopied,
  onBuilderOpenChange,
  onSaveLayout,
  onSaveNow,
  onResetLayout,
  onCopyLink,
  onAddSheet,
  onRemoveSheet,
  onToggleMerge,
  onReloadMerged,
  onDerivedFieldsChange,
  onBackToGallery,
  overviewName,
  canEditLayout = true,
}: OverviewDashboardProps) {
  const [builderOpen, setBuilderOpen] = useState(false);
  const [layoutEditMode, setLayoutEditMode] = useState(false);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  const [builderInitialShape, setBuilderInitialShape] = useState<WidgetVisualShape | undefined>();
  const [editWidgetId, setEditWidgetId] = useState<string | undefined>();
  const visible = getVisibleWidgets(layout);
  const { toast } = useToast();
  const gridDensity = normalizeGridDensity(layout.gridDensity);

  const dataForWidget = (widget: WidgetConfig) =>
    sheetDataWithDerivedFields(
      resolveWidgetSheetData(data, dbDatasets, widget),
      derivedFields
    );

  /** Samakan tinggi ubin/panel tabel dengan data (tumbuh ke bawah s.d. ~15 baris). */
  useEffect(() => {
    if (!canEditLayout || layoutEditMode) return;

    let next = layout;
    let changed = false;

    for (const w of layout.widgets) {
      if (w.visualShape !== "table" || w.visible === false) continue;
      const table = buildTableFromWidget(dataForWidget(w), w);
      if (!table.rows.length) continue;

      const preferredH = preferredTablePanelHeight(
        table.totalRows,
        Boolean(table.summaryRow)
      );
      const bounds = gridResizeBounds(w);
      const patch: Partial<WidgetConfig> = {};

      const tooShortSaved =
        table.totalRows >= TABLE_AUTO_FIT_MAX_ROWS &&
        (w.tablePanelHeightPx == null || w.tablePanelHeightPx < preferredH * 0.85);
      const tooTallSaved =
        table.totalRows > 0 &&
        table.totalRows <= TABLE_AUTO_FIT_MAX_ROWS &&
        w.tablePanelHeightPx != null &&
        w.tablePanelHeightPx > preferredH * 1.12;

      if (tooShortSaved || tooTallSaved || w.tablePanelHeightPx == null) {
        patch.tablePanelHeightPx = preferredH;
      }

      const panelH = patch.tablePanelHeightPx ??
        resolveTablePanelHeight(w, {
          rowCount: table.totalRows,
          hasSummaryRow: Boolean(table.summaryRow),
        });
      const ideal = Math.min(
        bounds.maxRowSpan,
        Math.max(bounds.minRowSpan, idealTableGridRowSpan(panelH, gridDensity))
      );
      const current = w.gridRowSpan ?? ideal;
      // Sync ubin dengan tinggi panel (ikut membesar/menyusut); hindari ubin jauh lebih tinggi dari isi
      const shouldShrink = current > ideal + 1;
      const shouldGrow = current < ideal;

      if (shouldShrink || shouldGrow) {
        patch.gridRowSpan = ideal;
      }

      if (Object.keys(patch).length === 0) continue;
      if (
        patch.tablePanelHeightPx === w.tablePanelHeightPx &&
        patch.gridRowSpan === w.gridRowSpan
      ) {
        continue;
      }
      next = updateWidget(next, w.id, patch);
      changed = true;
    }

    if (!changed) return;
    onSaveLayout(next);
    onSaveNow(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, gridDensity, canEditLayout, layoutEditMode, data, dbDatasets, derivedFields]);

  useEffect(() => {
    onBuilderOpenChange?.(builderOpen);
  }, [builderOpen, onBuilderOpenChange]);

  const openBuilder = (shape?: WidgetVisualShape) => {
    setEditWidgetId(undefined);
    setBuilderInitialShape(shape);
    setBuilderOpen(true);
  };

  const openEditWidget = (widgetId: string) => {
    setBuilderInitialShape(undefined);
    setEditWidgetId(widgetId);
    setBuilderOpen(true);
  };

  const handleUpdateWidget = (widgetId: string, patch: Partial<WidgetConfig>) => {
    const next = updateWidget(layout, widgetId, patch);
    onSaveLayout(next);
    onSaveNow(next);
  };

  const applyTemplate = (templateId: string) => {
    const next = buildLayoutFromTemplate(templateId, data, sheetUrls);
    if (!next) return;
    onSaveLayout(next);
    onSaveNow(next);
    toast("Template applied — edit widgets anytime");
  };

  const handleTableHeightChange = (widgetId: string, px: number) => {
    const widget = layout.widgets.find((w) => w.id === widgetId);
    const bounds = widget ? gridResizeBounds(widget) : null;
    const rowSpan = Math.min(
      bounds?.maxRowSpan ?? 16,
      Math.max(bounds?.minRowSpan ?? 4, idealTableGridRowSpan(px, gridDensity))
    );
    const next = updateWidget(layout, widgetId, {
      tablePanelHeightPx: px,
      gridRowSpan: rowSpan,
    });
    onSaveLayout(next);
    onSaveNow(next);
  };

  const exportTableWidget = (widget: WidgetConfig) => {
    const table = buildTableFromWidget(dataForWidget(widget), widget);
    const keys = table.columns.map((c) => c.key);
    const csvRows = [...table.rows];
    if (table.summaryRow) csvRows.push(table.summaryRow);
    const csv = buildCsvFromRows(csvRows, keys);
    downloadCsv(`widget-${widget.title ?? widget.id}.csv`, csv);
    toast("Table exported to CSV");
  };

  const renderWidgetEditButton = (widget: WidgetConfig, className?: string) => (
    <button
      type="button"
      onClick={() => openEditWidget(widget.id)}
      className={cn(
        "flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700",
        className
      )}
      aria-label={`Edit ${widget.title ?? "widget"}`}
    >
      <Pencil className="h-3 w-3" />
      Edit
    </button>
  );

  const widgetUsesInlineEdit = (shape?: WidgetVisualShape) =>
    shape === "table" ||
    shape === "bar" ||
    shape === "line" ||
    shape === "donut" ||
    shape === "comparison";

  const handleGridDensityChange = (density: GridDensity) => {
    const next = { ...layout, gridDensity: density };
    onSaveLayout(next);
    onSaveNow(next);
  };

  const renderWidgetContent = (
    widget: WidgetConfig,
    opts?: { compactStat?: boolean }
  ) => {
    if (!widget.visualShape) return null;

    switch (widget.visualShape) {
      case "stat": {
        const stat = buildStatFromWidget(dataForWidget(widget), widget);
        if (!stat) return null;
        return <WidgetStatCard label={stat.label} value={stat.value} compact={opts?.compactStat} />;
      }
      case "distribution":
        return (
          <StatusDistribution
            items={buildDistributionFromWidget(dataForWidget(widget), widget)}
            title={widget.title ?? "Distribusi"}
          />
        );
      case "ranking":
        return (
          <TopRecords
            records={buildTopRecordsFromWidget(dataForWidget(widget), widget)}
            title={widget.title ?? "Ranking"}
          />
        );
      case "bar":
      case "line":
      case "donut": {
        const chart = resolveChartForWidget(dataForWidget(widget), widget);
        if (!chart) return null;
        return (
          <div className="flex h-full min-h-0 flex-col">
            <ChartCard
              chart={chart}
              controlledType={widget.chartType ?? chart.type}
              showTypePicker
              pickerStyle="select"
              className="flex h-full min-h-0 flex-col border-0 bg-transparent p-0 shadow-none"
              headerActions={renderWidgetEditButton(widget)}
            onTypeChange={(chartType: ChartType) => {
              handleUpdateWidget(widget.id, { chartType });
              toast("Chart type saved");
            }}
          />
          </div>
        );
      }
      case "table": {
        const table = buildTableFromWidget(dataForWidget(widget), widget);
        if (!table.rows.length) return null;
        const panelHeight = resolveTablePanelHeight(widget, {
          rowCount: table.totalRows,
          hasSummaryRow: Boolean(table.summaryRow),
        });
        const showScrollHint = tablePanelNeedsScroll(
          table.totalRows,
          panelHeight,
          Boolean(table.summaryRow)
        );
        return (
          <TableWidgetPanel
            height={panelHeight}
            onHeightChange={(px) => handleTableHeightChange(widget.id, px)}
            header={
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {widget.title ? (
                    <h3 className="text-sm font-semibold text-slate-900">{widget.title}</h3>
                  ) : null}
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {table.totalRows.toLocaleString("id-ID")} baris
                    {showScrollHint ? " · scroll" : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => exportTableWidget(widget)}
                    className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" />
                    CSV
                  </button>
                  {renderWidgetEditButton(widget)}
                </div>
              </div>
            }
          >
            <DataTable
              rows={table.rows}
              columns={table.columns}
              canExport={false}
              compact
              fitContainer
              maxColumns={0}
              paginationMode="off"
              summaryRow={table.summaryRow}
            />
          </TableWidgetPanel>
        );
      }
      case "gauge": {
        const gauge = buildGaugeFromWidget(dataForWidget(widget), widget);
        if (!gauge) return null;
        return <WidgetGauge gauge={gauge} />;
      }
      case "comparison": {
        const mode = widget.comparisonConfig?.mode ?? "side_by_side";
        if (mode === "period_table") {
          const periodTable = buildComparisonPeriodTable(dataForWidget(widget), widget);
          if (!periodTable?.deltas.length) return null;
          return (
            <WidgetComparison
              mode="period_table"
              periodTable={periodTable}
              headerActions={renderWidgetEditButton(widget)}
            />
          );
        }
        const chart = buildComparisonChartFromWidget(dataForWidget(widget), widget);
        if (!chart) return null;
        return (
          <WidgetComparison
            mode={mode}
            chart={chart}
            headerActions={renderWidgetEditButton(widget)}
            onTypeChange={(t) => {
              handleUpdateWidget(widget.id, {
                comparisonConfig: {
                  mode: t === "line" ? "multi_line" : "side_by_side",
                  measureKeys: widget.comparisonConfig?.measureKeys ?? [],
                  categoryKey: widget.comparisonConfig?.categoryKey,
                  periodKey: widget.comparisonConfig?.periodKey,
                },
              });
              toast("Mode komparasi disimpan");
            }}
          />
        );
      }
      case "threshold": {
        const threshold = evaluateThresholdFromWidget(dataForWidget(widget), widget);
        if (!threshold) return null;
        return <WidgetThreshold threshold={threshold} />;
      }
      default:
        return null;
    }
  };

  const handleCanvasCommit = useCallback(
    (payload: {
      widgetId: string;
      rect: import("@/lib/overview-grid").WidgetGridRect;
      kind: "move" | "resize";
    }) => {
      const widget = layout.widgets.find((w) => w.id === payload.widgetId);
      let patch: Partial<WidgetConfig> = widgetGridPatch(payload.rect);
      if (widget?.visualShape === "table" && payload.kind === "resize") {
        patch = {
          ...patch,
          tablePanelHeightPx: tablePanelHeightFromRowSpan(payload.rect.rowSpan, gridDensity),
        };
      }
      const next = updateWidget(layout, payload.widgetId, patch);
      onSaveLayout(next);
      window.setTimeout(() => onSaveNow(next), 120);
    },
    [layout, onSaveLayout, onSaveNow, gridDensity]
  );

  const renderWidget = (
    widget: WidgetConfig,
    ctx: { compactStat?: boolean; selected?: boolean; editMode?: boolean }
  ) => {
    const content = renderWidgetContent(widget, { compactStat: ctx.compactStat });
    if (!content) return null;
    const usesInlineEdit = widgetUsesInlineEdit(widget.visualShape);
    const isTableWidget = widget.visualShape === "table";

    return (
      <div
        className={cn(
          "group relative flex min-h-0 flex-col rounded-xl transition-shadow",
          isTableWidget ? "h-auto" : "h-full",
          !layoutEditMode && "animate-fade-in-up"
        )}
      >
        {!usesInlineEdit && !layoutEditMode && (
          <button
            type="button"
            onClick={() => openEditWidget(widget.id)}
            className="absolute right-3 top-3 z-10 hidden items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm transition-all hover:border-indigo-300 hover:text-indigo-700 lg:flex lg:opacity-0 lg:group-hover:opacity-100"
            aria-label={`Edit ${widget.title ?? "widget"}`}
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
        )}
        <div
          className={cn(
            "flex min-h-0 flex-col overflow-hidden",
            !isTableWidget && "flex-1"
          )}
        >
          {content}
        </div>
      </div>
    );
  };

  useEffect(() => {
    if (!layoutEditMode) setSelectedWidgetId(null);
  }, [layoutEditMode]);

  return (
    <div className={cn("overview-root relative", overviewRootSpacing(gridDensity))}>
      {onBackToGallery && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToGallery}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition-colors hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Semua overview
          </button>
          {overviewName && (
            <span className="text-sm font-semibold text-slate-800">{overviewName}</span>
          )}
        </div>
      )}

      <LayoutEditToolbar
        widgetCount={visible.length}
        linkCopied={linkCopied}
        gridDensity={gridDensity}
        layoutEditMode={layoutEditMode}
        canEditLayout={canEditLayout}
        selectedWidgetId={selectedWidgetId}
        onGridDensityChange={handleGridDensityChange}
        onLayoutEditModeChange={(active) => {
          setLayoutEditMode(active);
          if (!active) setSelectedWidgetId(null);
        }}
        onOpenBuilder={() => openBuilder()}
        onCopyLink={onCopyLink}
      />

      {visible.length === 0 ? (
        <OverviewEmptyRecommendations
          data={data}
          onOpenBuilder={() => openBuilder()}
          onApplyTemplate={applyTemplate}
        />
      ) : (
        <>
          <OverviewLayoutEditCoach active={layoutEditMode && canEditLayout} />
          <OverviewWidgetCanvas
            widgets={layout.widgets}
            density={gridDensity}
            editMode={layoutEditMode}
            canEdit={canEditLayout}
            selectedId={selectedWidgetId}
            onSelect={setSelectedWidgetId}
            onCommit={handleCanvasCommit}
            onEditWidget={openEditWidget}
            renderWidget={(widget, ctx) =>
              renderWidget(widget, {
                compactStat: ctx.compactStat,
                selected: ctx.selected,
                editMode: ctx.editMode,
              })
            }
          />
        </>
      )}

      <DashboardBuilderModal
        open={builderOpen}
        layout={layout}
        data={data}
        derivedFields={derivedFields}
        dbDatasets={dbDatasets}
        activeDbTables={activeDbTables}
        tableRelations={tableRelations}
        sheetUrls={sheetUrls}
        syncStatus={syncStatus}
        initialShape={builderInitialShape}
        initialEditWidgetId={editWidgetId}
        onClose={() => {
          setBuilderOpen(false);
          setBuilderInitialShape(undefined);
          setEditWidgetId(undefined);
        }}
        onSave={(newLayout) => {
          onSaveLayout(newLayout);
          onSaveNow(newLayout);
          toast("Dashboard saved");
        }}
        onReset={onResetLayout}
        onAddSheet={onAddSheet}
        onRemoveSheet={onRemoveSheet}
        onToggleMerge={onToggleMerge}
        onReloadMerged={onReloadMerged}
        onDerivedFieldsChange={onDerivedFieldsChange}
      />
    </div>
  );
}
