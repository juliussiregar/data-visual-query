import type { GridDensity } from "./grid-density";
import { overviewGridGapPx, overviewGridRowHeightPx } from "./overview-grid";
import type { WidgetConfig } from "./types";

export const TABLE_PANEL_MIN_PX = 120;
export const TABLE_PANEL_MAX_PX = 900;
/** Title + padding widget + resize handle di luar area scroll tabel */
export const TABLE_WIDGET_CHROME_PX = 72;

/** Compact DataTable: thead + tbody row (py-3 ≈ 40–44px) */
const TABLE_HEADER_PX = 42;
const TABLE_ROW_HEIGHT_PX = 42;
const TABLE_SUMMARY_ROW_PX = 48;
const TABLE_FIT_BUFFER_PX = 4;
/** Auto-tinggi: tampilkan s.d. 15 baris; sisanya scroll di dalam widget */
export const TABLE_AUTO_FIT_MAX_ROWS = 15;

/** @deprecated Presets kept for legacy layout JSON — height is auto-fit by default. */
export const TABLE_PANEL_HEIGHTS = {
  sm: 240,
  md: 360,
  lg: 520,
  xl: 680,
} as const;

export type TablePanelHeight = keyof typeof TABLE_PANEL_HEIGHTS;

export const TABLE_PANEL_HEIGHT_LABELS: Record<TablePanelHeight, string> = {
  sm: "Ringkas",
  md: "Sedang",
  lg: "Tinggi",
  xl: "Sangat tinggi",
};

export function clampTablePanelHeight(px: number): number {
  return Math.min(TABLE_PANEL_MAX_PX, Math.max(TABLE_PANEL_MIN_PX, Math.round(px)));
}

export function naturalTablePanelHeight(rowCount: number, hasSummaryRow = false): number {
  const bodyRows = Math.max(0, rowCount);
  return (
    TABLE_HEADER_PX +
    bodyRows * TABLE_ROW_HEIGHT_PX +
    (hasSummaryRow ? TABLE_SUMMARY_ROW_PX + TABLE_FIT_BUFFER_PX : 0) +
    TABLE_FIT_BUFFER_PX
  );
}

export function tablePanelNeedsScroll(
  rowCount: number,
  heightPx: number,
  hasSummaryRow = false
): boolean {
  if (rowCount > TABLE_AUTO_FIT_MAX_ROWS) return true;
  const full = naturalTablePanelHeight(rowCount, hasSummaryRow);
  return heightPx < full - TABLE_FIT_BUFFER_PX;
}

/** Tinggi panel ideal: muat min(rowCount, 15) baris. */
export function preferredTablePanelHeight(rowCount: number, hasSummaryRow = false): number {
  if (rowCount <= 0) return TABLE_PANEL_HEIGHTS.md;
  const fitRows = Math.min(rowCount, TABLE_AUTO_FIT_MAX_ROWS);
  return clampTablePanelHeight(naturalTablePanelHeight(fitRows, hasSummaryRow));
}

export function resolveTablePanelHeight(
  widget: Pick<WidgetConfig, "tablePanelHeight" | "tablePanelHeightPx">,
  options?: { rowCount?: number; hasSummaryRow?: boolean }
): number {
  const rowCount = options?.rowCount ?? 0;
  const hasSummary = options?.hasSummaryRow ?? false;
  const preferred = preferredTablePanelHeight(rowCount, hasSummary);

  if (widget.tablePanelHeightPx != null && widget.tablePanelHeightPx >= TABLE_PANEL_MIN_PX) {
    const custom = clampTablePanelHeight(widget.tablePanelHeightPx);
    // Banyak baris tapi tinggi tersimpan terlalu pendek → naikkan ke preferensi
    if (rowCount > TABLE_AUTO_FIT_MAX_ROWS && custom < preferred * 0.85) {
      return preferred;
    }
    // Sedikit baris tapi tinggi tersimpan kebesaran (sisa layout lama) → rapatkan
    if (rowCount > 0 && rowCount <= TABLE_AUTO_FIT_MAX_ROWS && custom > preferred * 1.12) {
      return preferred;
    }
    return custom;
  }

  if (rowCount <= 0) {
    return TABLE_PANEL_HEIGHTS.md;
  }

  return preferred;
}

/** Tinggi ubin canvas (rowSpan) yang cukup untuk panel tinggi `panelHeightPx`. */
export function idealTableGridRowSpan(
  panelHeightPx: number,
  density?: GridDensity | null
): number {
  const rowHeight = overviewGridRowHeightPx(density);
  const gap = overviewGridGapPx(density);
  const needed = clampTablePanelHeight(panelHeightPx) + TABLE_WIDGET_CHROME_PX;
  return Math.max(1, Math.ceil((needed + gap) / (rowHeight + gap)));
}

/** Estimasi tinggi panel yang muat di ubin `rowSpan` (sisa setelah chrome). */
export function tablePanelHeightFromRowSpan(
  rowSpan: number,
  density?: GridDensity | null
): number {
  const rowHeight = overviewGridRowHeightPx(density);
  const gap = overviewGridGapPx(density);
  const tileH = Math.max(1, rowSpan) * rowHeight + Math.max(0, rowSpan - 1) * gap;
  return clampTablePanelHeight(tileH - TABLE_WIDGET_CHROME_PX);
}
