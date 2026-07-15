import type { GridDensity } from "./grid-density";
import { normalizeGridDensity } from "./grid-density";
import type { WidgetConfig } from "./types";
import { getWidgetLayoutWidth, isForcedFullWidth } from "./widget-layout";

export const OVERVIEW_GRID_COLS = 12;
/** Minimum visible tile rows on the overview canvas */
export const OVERVIEW_GRID_MIN_ROWS = 8;
/** Extra empty rows below the lowest widget while editing */
export const OVERVIEW_GRID_EDIT_PADDING_ROWS = 4;

export interface WidgetGridRect {
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
}

export interface GridMetrics {
  cols: number;
  rowHeight: number;
  gap: number;
  colWidth: number;
  left: number;
  top: number;
  width: number;
}

export function overviewGridGapPx(density?: GridDensity | null): number {
  switch (normalizeGridDensity(density)) {
    case "compact":
      return 8;
    case "relaxed":
      return 16;
    default:
      return 12;
  }
}

export function overviewGridRowHeightPx(density?: GridDensity | null): number {
  switch (normalizeGridDensity(density)) {
    case "compact":
      return 64;
    case "relaxed":
      return 96;
    default:
      return 80;
  }
}

export function gridSizeLabel(rect: WidgetGridRect): string {
  return `${rect.colSpan} kolom × ${rect.rowSpan} baris`;
}

function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

function markOccupied(occupied: Set<string>, rect: WidgetGridRect) {
  for (let c = rect.col; c < rect.col + rect.colSpan; c += 1) {
    for (let r = rect.row; r < rect.row + rect.rowSpan; r += 1) {
      occupied.add(cellKey(c, r));
    }
  }
}

function fitsAt(
  occupied: Set<string>,
  col: number,
  row: number,
  colSpan: number,
  rowSpan: number
): boolean {
  if (col < 1 || row < 1 || col + colSpan - 1 > OVERVIEW_GRID_COLS) return false;
  for (let c = col; c < col + colSpan; c += 1) {
    for (let r = row; r < row + rowSpan; r += 1) {
      if (occupied.has(cellKey(c, r))) return false;
    }
  }
  return true;
}

export function gridResizeBounds(widget: WidgetConfig): {
  minColSpan: number;
  minRowSpan: number;
  maxColSpan: number;
  maxRowSpan: number;
} {
  if (widget.visualShape === "stat") {
    return { minColSpan: 2, minRowSpan: 2, maxColSpan: 6, maxRowSpan: 4 };
  }
  if (widget.visualShape === "table") {
    return { minColSpan: 4, minRowSpan: 3, maxColSpan: 12, maxRowSpan: 16 };
  }
  if (isForcedFullWidth(widget)) {
    return { minColSpan: 6, minRowSpan: 3, maxColSpan: 12, maxRowSpan: 10 };
  }
  return { minColSpan: 3, minRowSpan: 3, maxColSpan: 12, maxRowSpan: 8 };
}

export function defaultGridSize(widget: WidgetConfig): Pick<WidgetGridRect, "colSpan" | "rowSpan"> {
  if (widget.gridColSpan && widget.gridRowSpan) {
    return { colSpan: widget.gridColSpan, rowSpan: widget.gridRowSpan };
  }

  if (widget.visualShape === "table") {
    return { colSpan: 12, rowSpan: 5 };
  }

  if (isForcedFullWidth(widget)) {
    return {
      colSpan: 12,
      rowSpan: 5,
    };
  }

  if (widget.visualShape === "stat") {
    return { colSpan: 3, rowSpan: 3 };
  }

  if (getWidgetLayoutWidth(widget) === "full") {
    return { colSpan: 12, rowSpan: 5 };
  }

  return { colSpan: 6, rowSpan: 5 };
}

export function hasStoredGridPlacement(widget: WidgetConfig): boolean {
  return (
    widget.gridCol != null ||
    widget.gridRow != null ||
    widget.gridColSpan != null ||
    widget.gridRowSpan != null
  );
}

export function clampGridRect(widget: WidgetConfig, rect: WidgetGridRect): WidgetGridRect {
  const bounds = gridResizeBounds(widget);
  const colSpan = Math.min(bounds.maxColSpan, Math.max(bounds.minColSpan, rect.colSpan));
  const rowSpan = Math.min(bounds.maxRowSpan, Math.max(bounds.minRowSpan, rect.rowSpan));
  const col = Math.min(Math.max(1, rect.col), OVERVIEW_GRID_COLS - colSpan + 1);
  const row = Math.max(1, rect.row);
  return { col, row, colSpan, rowSpan };
}

function findFirstFit(
  occupied: Set<string>,
  colSpan: number,
  rowSpan: number
): WidgetGridRect {
  for (let row = 1; row <= 200; row += 1) {
    for (let col = 1; col <= OVERVIEW_GRID_COLS - colSpan + 1; col += 1) {
      if (fitsAt(occupied, col, row, colSpan, rowSpan)) {
        return { col, row, colSpan, rowSpan };
      }
    }
  }
  return { col: 1, row: 1, colSpan, rowSpan };
}

function findFitNear(
  occupied: Set<string>,
  preferredCol: number,
  preferredRow: number,
  colSpan: number,
  rowSpan: number
): WidgetGridRect {
  const startCol = Math.min(Math.max(1, preferredCol), OVERVIEW_GRID_COLS - colSpan + 1);
  const startRow = Math.max(1, preferredRow);

  for (let radius = 0; radius < 32; radius += 1) {
    for (let row = startRow; row <= startRow + radius; row += 1) {
      for (let col = startCol - radius; col <= startCol + radius; col += 1) {
        if (col < 1 || col > OVERVIEW_GRID_COLS - colSpan + 1) continue;
        if (fitsAt(occupied, col, row, colSpan, rowSpan)) {
          return { col, row, colSpan, rowSpan };
        }
      }
    }
  }

  return findFirstFit(occupied, colSpan, rowSpan);
}

export function resolveOverviewGridLayout(
  widgets: WidgetConfig[]
): { widget: WidgetConfig; rect: WidgetGridRect }[] {
  const visible = [...widgets].filter((w) => w.visible).sort((a, b) => a.order - b.order);
  const occupied = new Set<string>();
  const results: { widget: WidgetConfig; rect: WidgetGridRect }[] = [];

  for (const widget of visible) {
    const size = defaultGridSize(widget);
    let rect: WidgetGridRect;

    if (hasStoredGridPlacement(widget)) {
      rect = clampGridRect(widget, {
        col: widget.gridCol ?? 1,
        row: widget.gridRow ?? 1,
        colSpan: widget.gridColSpan ?? size.colSpan,
        rowSpan: widget.gridRowSpan ?? size.rowSpan,
      });
      if (!fitsAt(occupied, rect.col, rect.row, rect.colSpan, rect.rowSpan)) {
        rect = findFitNear(occupied, rect.col, rect.row, rect.colSpan, rect.rowSpan);
      }
    } else {
      rect = findFirstFit(occupied, size.colSpan, size.rowSpan);
    }

    markOccupied(occupied, rect);
    results.push({ widget, rect });
  }

  return results;
}

export function layoutWidthFromGrid(colSpan: number): "full" | "half" {
  return colSpan > OVERVIEW_GRID_COLS / 2 ? "full" : "half";
}

export function widgetGridPatch(rect: WidgetGridRect): Partial<WidgetConfig> {
  return {
    gridCol: rect.col,
    gridRow: rect.row,
    gridColSpan: rect.colSpan,
    gridRowSpan: rect.rowSpan,
    layoutWidth: layoutWidthFromGrid(rect.colSpan),
  };
}

export function measureGridMetrics(
  element: HTMLElement,
  density?: GridDensity | null
): GridMetrics {
  const gap = overviewGridGapPx(density);
  const rowHeight = overviewGridRowHeightPx(density);
  const rect = element.getBoundingClientRect();
  const colWidth = (rect.width - gap * (OVERVIEW_GRID_COLS - 1)) / OVERVIEW_GRID_COLS;
  return {
    cols: OVERVIEW_GRID_COLS,
    rowHeight,
    gap,
    colWidth,
    left: rect.left,
    top: rect.top,
    width: rect.width,
  };
}

export function clientToGridCell(
  metrics: GridMetrics,
  clientX: number,
  clientY: number
): { col: number; row: number } {
  const x = Math.max(0, clientX - metrics.left);
  const y = Math.max(0, clientY - metrics.top);
  const unitX = metrics.colWidth + metrics.gap;
  const unitY = metrics.rowHeight + metrics.gap;
  const col = Math.min(
    OVERVIEW_GRID_COLS,
    Math.max(1, Math.floor(x / unitX) + 1)
  );
  const row = Math.max(1, Math.floor(y / unitY) + 1);
  return { col, row };
}

export type ResizeEdge = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

const RESIZE_CURSORS: Record<ResizeEdge, string> = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  se: "nwse-resize",
  nw: "nwse-resize",
};

export function resizeCursor(edge: ResizeEdge): string {
  return RESIZE_CURSORS[edge];
}

export function resizeRectFromPointer(
  widget: WidgetConfig,
  origin: WidgetGridRect,
  metrics: GridMetrics,
  clientX: number,
  clientY: number,
  edge: ResizeEdge
): WidgetGridRect {
  const cell = clientToGridCell(metrics, clientX, clientY);

  let col = origin.col;
  let row = origin.row;
  let colSpan = origin.colSpan;
  let rowSpan = origin.rowSpan;

  const east = edge === "e" || edge === "ne" || edge === "se";
  const west = edge === "w" || edge === "nw" || edge === "sw";
  const south = edge === "s" || edge === "se" || edge === "sw";
  const north = edge === "n" || edge === "ne" || edge === "nw";

  if (east) {
    const endCol = Math.max(origin.col, Math.min(OVERVIEW_GRID_COLS, cell.col));
    colSpan = endCol - origin.col + 1;
  }
  if (west) {
    const startCol = Math.min(origin.col + origin.colSpan - 1, Math.max(1, cell.col));
    col = startCol;
    colSpan = origin.col + origin.colSpan - startCol;
  }
  if (south) {
    const endRow = Math.max(origin.row, cell.row);
    rowSpan = endRow - origin.row + 1;
  }
  if (north) {
    const startRow = Math.min(origin.row + origin.rowSpan - 1, Math.max(1, cell.row));
    row = startRow;
    rowSpan = origin.row + origin.rowSpan - startRow;
  }

  return clampGridRect(widget, { col, row, colSpan, rowSpan });
}

export function moveRectFromPointer(
  widget: WidgetConfig,
  origin: WidgetGridRect,
  metrics: GridMetrics,
  clientX: number,
  clientY: number,
  grabOffsetCol: number,
  grabOffsetRow: number
): WidgetGridRect {
  const cell = clientToGridCell(metrics, clientX, clientY);
  const col = Math.min(
    Math.max(1, cell.col - grabOffsetCol),
    OVERVIEW_GRID_COLS - origin.colSpan + 1
  );
  const row = Math.max(1, cell.row - grabOffsetRow);
  return clampGridRect(widget, { ...origin, col, row });
}

function buildOccupied(
  placements: { widget: WidgetConfig; rect: WidgetGridRect }[],
  excludeWidgetId?: string
): Set<string> {
  const occupied = new Set<string>();
  for (const p of placements) {
    if (p.widget.id === excludeWidgetId) continue;
    markOccupied(occupied, p.rect);
  }
  return occupied;
}

function clampRectToGrid(widget: WidgetConfig, rect: WidgetGridRect): WidgetGridRect {
  return clampGridRect(widget, rect);
}

/** Whether a rect fits inside the column grid without overlapping other widgets. */
export function canPlaceRect(
  placements: { widget: WidgetConfig; rect: WidgetGridRect }[],
  widgetId: string,
  rect: WidgetGridRect
): boolean {
  const widget = placements.find((p) => p.widget.id === widgetId)?.widget;
  if (!widget) return false;
  const occupied = buildOccupied(placements, widgetId);
  const clamped = clampRectToGrid(widget, rect);
  return fitsAt(occupied, clamped.col, clamped.row, clamped.colSpan, clamped.rowSpan);
}

/** Move target clamped to grid bounds; returns validity (no snap-jump to another slot). */
export function resolvePlacementAfterMove(
  placements: { widget: WidgetConfig; rect: WidgetGridRect }[],
  widgetId: string,
  target: WidgetGridRect
): { rect: WidgetGridRect; valid: boolean } {
  const widget = placements.find((p) => p.widget.id === widgetId)?.widget;
  if (!widget) return { rect: target, valid: false };

  const occupied = buildOccupied(placements, widgetId);
  const rect = clampRectToGrid(widget, target);
  const valid = fitsAt(occupied, rect.col, rect.row, rect.colSpan, rect.rowSpan);
  return { rect, valid };
}

/** Resize target limited by widget bounds, grid edge, and neighbouring empty tiles. */
export function resolvePlacementAfterResize(
  placements: { widget: WidgetConfig; rect: WidgetGridRect }[],
  widgetId: string,
  origin: WidgetGridRect,
  desired: WidgetGridRect,
  edge: ResizeEdge
): WidgetGridRect {
  const widget = placements.find((p) => p.widget.id === widgetId)?.widget;
  if (!widget) return origin;

  const occupied = buildOccupied(placements, widgetId);
  const bounds = gridResizeBounds(widget);

  let col = desired.col;
  let row = desired.row;
  let colSpan = desired.colSpan;
  let rowSpan = desired.rowSpan;

  colSpan = Math.min(bounds.maxColSpan, Math.max(bounds.minColSpan, colSpan));
  rowSpan = Math.min(bounds.maxRowSpan, Math.max(bounds.minRowSpan, rowSpan));
  col = Math.min(Math.max(1, col), OVERVIEW_GRID_COLS - colSpan + 1);
  row = Math.max(1, row);

  const east = edge === "e" || edge === "ne" || edge === "se";
  const west = edge === "w" || edge === "nw" || edge === "sw";
  const south = edge === "s" || edge === "se" || edge === "sw";
  const north = edge === "n" || edge === "ne" || edge === "nw";

  while (!fitsAt(occupied, col, row, colSpan, rowSpan)) {
    const prev = { col, row, colSpan, rowSpan };

    if (east && !west && colSpan > bounds.minColSpan) {
      colSpan -= 1;
    } else if (west && !east && colSpan > bounds.minColSpan) {
      col += 1;
      colSpan -= 1;
    } else if (south && !north && rowSpan > bounds.minRowSpan) {
      rowSpan -= 1;
    } else if (north && !south && rowSpan > bounds.minRowSpan) {
      row += 1;
      rowSpan -= 1;
    } else if (colSpan > bounds.minColSpan) {
      if (east) colSpan -= 1;
      else if (west) {
        col += 1;
        colSpan -= 1;
      } else colSpan -= 1;
    } else if (rowSpan > bounds.minRowSpan) {
      if (south) rowSpan -= 1;
      else if (north) {
        row += 1;
        rowSpan -= 1;
      } else rowSpan -= 1;
    } else {
      return clampRectToGrid(widget, origin);
    }

    if (
      prev.col === col &&
      prev.row === row &&
      prev.colSpan === colSpan &&
      prev.rowSpan === rowSpan
    ) {
      return clampRectToGrid(widget, origin);
    }
  }

  return { col, row, colSpan, rowSpan };
}

export function totalGridRows(
  placements: { rect: WidgetGridRect }[],
  editMode = false
): number {
  const contentRows =
    placements.length === 0
      ? OVERVIEW_GRID_MIN_ROWS
      : Math.max(...placements.map((p) => p.rect.row + p.rect.rowSpan - 1));
  const base = Math.max(OVERVIEW_GRID_MIN_ROWS, contentRows + 1);
  return editMode ? base + OVERVIEW_GRID_EDIT_PADDING_ROWS : base;
}

export function gridRectToPixels(
  rect: WidgetGridRect,
  metrics: GridMetrics
): { left: number; top: number; width: number; height: number } {
  const unitX = metrics.colWidth + metrics.gap;
  const unitY = metrics.rowHeight + metrics.gap;
  return {
    left: metrics.left + (rect.col - 1) * unitX,
    top: metrics.top + (rect.row - 1) * unitY,
    width: rect.colSpan * metrics.colWidth + (rect.colSpan - 1) * metrics.gap,
    height: rect.rowSpan * metrics.rowHeight + (rect.rowSpan - 1) * metrics.gap,
  };
}

/** Pixel offset so the widget follows the pointer smoothly between grid snaps. */
export function smoothMoveOffset(
  preview: WidgetGridRect,
  metrics: GridMetrics,
  clientX: number,
  clientY: number,
  grabPixelX: number,
  grabPixelY: number
): { x: number; y: number } {
  const px = gridRectToPixels(preview, metrics);
  return {
    x: clientX - grabPixelX - px.left,
    y: clientY - grabPixelY - px.top,
  };
}

export type SmoothResizeVisual = {
  x: number;
  y: number;
  extraWidth: number;
  extraHeight: number;
};

/** Pixel follow for resize handles — north/west via translate, south/east via extra size. */
export function smoothResizeVisual(
  preview: WidgetGridRect,
  metrics: GridMetrics,
  clientX: number,
  clientY: number,
  edge: ResizeEdge
): SmoothResizeVisual {
  const px = gridRectToPixels(preview, metrics);
  const north = edge === "n" || edge === "ne" || edge === "nw";
  const south = edge === "s" || edge === "se" || edge === "sw";
  const east = edge === "e" || edge === "ne" || edge === "se";
  const west = edge === "w" || edge === "nw" || edge === "sw";

  let x = 0;
  let y = 0;
  let extraWidth = 0;
  let extraHeight = 0;

  if (north) y = clientY - px.top;
  else if (south) extraHeight = Math.max(0, clientY - (px.top + px.height));

  if (west) x = clientX - px.left;
  else if (east) extraWidth = Math.max(0, clientX - (px.left + px.width));

  return { x, y, extraWidth, extraHeight };
}

export function gridItemMinHeight(rowSpan: number, metrics: GridMetrics): number {
  return rowSpan * metrics.rowHeight + metrics.gap * (rowSpan - 1);
}
