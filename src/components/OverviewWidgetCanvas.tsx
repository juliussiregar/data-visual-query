"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { GripHorizontal, Pencil } from "lucide-react";
import type { WidgetConfig } from "@/lib/types";
import type { GridDensity } from "@/lib/grid-density";
import { normalizeGridDensity } from "@/lib/grid-density";
import {
  clientToGridCell,
  gridItemMinHeight,
  gridSizeLabel,
  measureGridMetrics,
  moveRectFromPointer,
  overviewGridGapPx,
  overviewGridRowHeightPx,
  resizeCursor,
  resolveOverviewGridLayout,
  resolvePlacementAfterMove,
  resolvePlacementAfterResize,
  resizeRectFromPointer,
  smoothMoveOffset,
  smoothResizeVisual,
  gridRectToPixels,
  type SmoothResizeVisual,
  totalGridRows,
  type GridMetrics,
  type ResizeEdge,
  type WidgetGridRect,
} from "@/lib/overview-grid";
import { cn } from "@/lib/utils";

type Interaction =
  | {
      kind: "move";
      widgetId: string;
      origin: WidgetGridRect;
      grabCol: number;
      grabRow: number;
      grabPixelX: number;
      grabPixelY: number;
    }
  | {
      kind: "resize";
      widgetId: string;
      origin: WidgetGridRect;
      edge: ResizeEdge;
    };

export type OverviewCanvasCommit = {
  widgetId: string;
  rect: WidgetGridRect;
  kind: "move" | "resize";
};

const DRAG_START_PX = 5;

const RESIZE_TARGETS: { edge: ResizeEdge; className: string }[] = [
  { edge: "n", className: "overview-canvas__resize-edge--n" },
  { edge: "ne", className: "overview-canvas__resize-edge--ne" },
  { edge: "e", className: "overview-canvas__resize-edge--e" },
  { edge: "se", className: "overview-canvas__resize-edge--se" },
  { edge: "s", className: "overview-canvas__resize-edge--s" },
  { edge: "sw", className: "overview-canvas__resize-edge--sw" },
  { edge: "w", className: "overview-canvas__resize-edge--w" },
  { edge: "nw", className: "overview-canvas__resize-edge--nw" },
];

interface OverviewWidgetCanvasProps {
  widgets: WidgetConfig[];
  density?: GridDensity | null;
  editMode: boolean;
  canEdit?: boolean;
  selectedId: string | null;
  onSelect: (widgetId: string | null) => void;
  onCommit: (payload: OverviewCanvasCommit) => void;
  onEditWidget?: (widgetId: string) => void;
  renderWidget: (
    widget: WidgetConfig,
    ctx: { rect: WidgetGridRect; selected: boolean; compactStat: boolean; editMode: boolean }
  ) => ReactNode;
  className?: string;
}

function autoScrollViewport(clientY: number) {
  const margin = 72;
  const speed = 14;
  if (clientY < margin) window.scrollBy({ top: -speed, behavior: "auto" });
  else if (clientY > window.innerHeight - margin) window.scrollBy({ top: speed, behavior: "auto" });
}

export function OverviewWidgetCanvas({
  widgets,
  density,
  editMode,
  canEdit = true,
  selectedId,
  onSelect,
  onCommit,
  onEditWidget,
  renderWidget,
  className,
}: OverviewWidgetCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef<GridMetrics | null>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const previewRef = useRef<WidgetGridRect | null>(null);
  const lastValidRef = useRef<WidgetGridRect | null>(null);
  const pendingDragRef = useRef<{
    widgetId: string;
    rect: WidgetGridRect;
    startX: number;
    startY: number;
    pointerId: number;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });

  const [metrics, setMetrics] = useState<GridMetrics | null>(null);
  const [interaction, setInteraction] = useState<Interaction | null>(null);
  const [previewRect, setPreviewRect] = useState<WidgetGridRect | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [resizeVisual, setResizeVisual] = useState<SmoothResizeVisual | null>(null);
  const [placementInvalid, setPlacementInvalid] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);

  const normalizedDensity = normalizeGridDensity(density);
  const rowHeight = overviewGridRowHeightPx(normalizedDensity);
  const gap = overviewGridGapPx(normalizedDensity);

  const placements = useMemo(() => resolveOverviewGridLayout(widgets), [widgets]);
  const rowCount = totalGridRows(placements, editMode);

  const remeasure = useCallback(() => {
    if (!canvasRef.current) return;
    const next = measureGridMetrics(canvasRef.current, normalizedDensity);
    metricsRef.current = next;
    setMetrics(next);
  }, [normalizedDensity]);

  useEffect(() => {
    remeasure();
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => remeasure());
    ro.observe(el);
    return () => ro.disconnect();
  }, [remeasure, placements.length, editMode]);

  const displayRectFor = (widgetId: string, rect: WidgetGridRect) => {
    if (interaction?.widgetId === widgetId && previewRect) return previewRect;
    return rect;
  };

  const applyPointer = useCallback(() => {
    rafRef.current = null;
    const currentInteraction = interactionRef.current;
    const currentMetrics = metricsRef.current;
    const { x, y } = pointerRef.current;
    if (!currentInteraction || !currentMetrics) return;

    const widget = placements.find((p) => p.widget.id === currentInteraction.widgetId)?.widget;
    if (!widget) return;

    autoScrollViewport(y);

    let next: WidgetGridRect;
    let invalid = false;

    if (currentInteraction.kind === "resize") {
      const desired = resizeRectFromPointer(
        widget,
        currentInteraction.origin,
        currentMetrics,
        x,
        y,
        currentInteraction.edge
      );
      next = resolvePlacementAfterResize(
        placements,
        currentInteraction.widgetId,
        currentInteraction.origin,
        desired,
        currentInteraction.edge
      );
    } else {
      const moved = moveRectFromPointer(
        widget,
        currentInteraction.origin,
        currentMetrics,
        x,
        y,
        currentInteraction.grabCol,
        currentInteraction.grabRow
      );
      const { rect, valid } = resolvePlacementAfterMove(
        placements,
        currentInteraction.widgetId,
        moved
      );
      if (valid) {
        lastValidRef.current = rect;
        next = rect;
      } else {
        next = lastValidRef.current ?? currentInteraction.origin;
        invalid = true;
      }
    }

    previewRef.current = next;
    setPlacementInvalid(invalid);

    if (currentInteraction.kind === "move") {
      const offset = smoothMoveOffset(
        next,
        currentMetrics,
        x,
        y,
        currentInteraction.grabPixelX,
        currentInteraction.grabPixelY
      );
      setPreviewRect(next);
      setDragOffset(offset);
      setResizeVisual(null);
    } else {
      const visual = smoothResizeVisual(
        next,
        currentMetrics,
        x,
        y,
        currentInteraction.edge
      );
      setPreviewRect(next);
      setDragOffset({ x: visual.x, y: visual.y });
      setResizeVisual(visual);
    }
  }, [placements]);

  const queuePointer = useCallback(
    (x: number, y: number) => {
      pointerRef.current = { x, y };
      if (rafRef.current != null) return;
      rafRef.current = window.requestAnimationFrame(applyPointer);
    },
    [applyPointer]
  );

  const finishInteraction = useCallback(() => {
    if (rafRef.current != null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const currentInteraction = interactionRef.current;
    const finalRect = previewRef.current;

    if (currentInteraction && finalRect) {
      const { origin } = currentInteraction;
      const changed =
        origin.col !== finalRect.col ||
        origin.row !== finalRect.row ||
        origin.colSpan !== finalRect.colSpan ||
        origin.rowSpan !== finalRect.rowSpan;
      if (changed) {
        onCommit({
          widgetId: currentInteraction.widgetId,
          rect: finalRect,
          kind: currentInteraction.kind,
        });
      }
    }

    interactionRef.current = null;
    previewRef.current = null;
    setInteraction(null);
    setPreviewRect(null);
    setDragOffset(null);
    setResizeVisual(null);
    setPlacementInvalid(false);
  }, [onCommit]);

  useEffect(() => {
    if (!interaction) return;

    const cursor =
      interaction.kind === "move" ? "grabbing" : resizeCursor(interaction.edge);

    document.body.style.userSelect = "none";
    document.body.style.cursor = cursor;

    const onMove = (e: PointerEvent) => queuePointer(e.clientX, e.clientY);
    const onUp = () => finishInteraction();

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [interaction, queuePointer, finishInteraction]);

  useEffect(() => {
    if (!editMode) return;

    const onMove = (e: PointerEvent) => tryStartPendingDrag(e.clientX, e.clientY);
    const onUp = () => cancelPendingDrag();

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [editMode]);

  useEffect(() => {
    if (!editMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSelect(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editMode, onSelect]);

  const beginInteraction = (next: Interaction, clientX: number, clientY: number) => {
    interactionRef.current = next;
    previewRef.current = next.origin;
    lastValidRef.current = next.origin;
    setInteraction(next);
    setPreviewRect(next.origin);
    setPlacementInvalid(false);
    queuePointer(clientX, clientY);
  };

  const isExcludedPointerTarget = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(
      target.closest(
        ".overview-canvas__resize-edge, .overview-canvas__edit-btn, .table-widget-resize-handle, button, a, input, select, textarea"
      )
    );
  };

  const handleItemPointerDown = (
    widgetId: string,
    rect: WidgetGridRect,
    e: React.PointerEvent
  ) => {
    if (!editMode || !canEdit || interaction) return;
    if (isExcludedPointerTarget(e.target)) return;

    e.preventDefault();
    e.stopPropagation();
    onSelect(widgetId);
    pendingDragRef.current = {
      widgetId,
      rect,
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const cancelPendingDrag = () => {
    pendingDragRef.current = null;
  };

  const tryStartPendingDrag = (clientX: number, clientY: number) => {
    const pending = pendingDragRef.current;
    if (!pending || interactionRef.current) return;
    const dx = clientX - pending.startX;
    const dy = clientY - pending.startY;
    if (Math.hypot(dx, dy) < DRAG_START_PX) return;
    pendingDragRef.current = null;
    startMove(pending.widgetId, pending.rect, clientX, clientY);
  };

  const startMove = (
    widgetId: string,
    rect: WidgetGridRect,
    clientX: number,
    clientY: number
  ) => {
    if (!metricsRef.current) return;
    const metrics = metricsRef.current;
    const cell = clientToGridCell(metrics, clientX, clientY);
    const pixel = gridRectToPixels(rect, metrics);
    beginInteraction(
      {
        kind: "move",
        widgetId,
        origin: rect,
        grabCol: Math.max(0, cell.col - rect.col),
        grabRow: Math.max(0, cell.row - rect.row),
        grabPixelX: clientX - pixel.left,
        grabPixelY: clientY - pixel.top,
      },
      clientX,
      clientY
    );
  };

  const startResize = (
    widgetId: string,
    rect: WidgetGridRect,
    edge: ResizeEdge,
    clientX: number,
    clientY: number
  ) => {
    beginInteraction({ kind: "resize", widgetId, origin: rect, edge }, clientX, clientY);
  };

  return (
    <div
      className={cn("overview-canvas-wrap", editMode && "overview-canvas-wrap--edit", className)}
      style={editMode ? ({ "--canvas-gap": `${gap}px` } as CSSProperties) : undefined}
      onClick={() => {
        if (editMode && !interaction) onSelect(null);
      }}
    >
      {editMode && (
        <>
          <div className="overview-canvas-ruler" aria-hidden>
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i} className="overview-canvas-ruler__tick">
                {i + 1}
              </span>
            ))}
          </div>
          <div
            aria-hidden
            className={cn(
              "overview-canvas-grid-bg",
              normalizedDensity === "compact" && "overview-canvas-grid-bg--compact",
              normalizedDensity === "relaxed" && "overview-canvas-grid-bg--relaxed"
            )}
            style={
              {
                "--canvas-row-h": `${rowHeight}px`,
                "--canvas-gap": `${gap}px`,
              } as CSSProperties
            }
          >
            {Array.from({ length: rowCount * 12 }).map((_, i) => (
              <div key={i} className="overview-canvas-grid-bg__cell" />
            ))}
          </div>
        </>
      )}

      <div
        ref={canvasRef}
        className={cn(
          "overview-canvas",
          editMode && "overview-canvas--edit",
          interaction && "overview-canvas--dragging",
          normalizedDensity === "compact" && "overview-canvas--compact",
          normalizedDensity === "relaxed" && "overview-canvas--relaxed"
        )}
        style={
          {
            "--canvas-row-h": `${rowHeight}px`,
            "--canvas-gap": `${gap}px`,
          } as CSSProperties
        }
      >
        {placements.map(({ widget, rect }) => {
          const displayRect = displayRectFor(widget.id, rect);
          const selected = selectedId === widget.id;
          const hovered = hoverId === widget.id;
          const isDragging = interaction?.widgetId === widget.id;
          const baseMinHeight = metrics
            ? gridItemMinHeight(displayRect.rowSpan, metrics)
            : undefined;
          const content = renderWidget(widget, {
            rect: displayRect,
            selected,
            editMode,
            compactStat:
              widget.visualShape === "stat" &&
              (displayRect.colSpan <= 3 || displayRect.rowSpan <= 3),
          });
          if (!content) return null;

          return (
            <div
              key={widget.id}
              id={`widget-${widget.id}`}
              className={cn(
                "overview-canvas__item",
                editMode && canEdit && "overview-canvas__item--editable",
                selected && "overview-canvas__item--selected",
                hovered && !selected && "overview-canvas__item--hover",
                isDragging && "overview-canvas__item--dragging",
                isDragging && placementInvalid && "overview-canvas__item--invalid"
              )}
              style={{
                gridColumn: `${displayRect.col} / span ${displayRect.colSpan}`,
                gridRow: `${displayRect.row} / span ${displayRect.rowSpan}`,
                minHeight:
                  baseMinHeight != null && resizeVisual && isDragging
                    ? baseMinHeight + resizeVisual.extraHeight
                    : baseMinHeight,
                width:
                  resizeVisual && isDragging && resizeVisual.extraWidth > 0
                    ? `calc(100% + ${resizeVisual.extraWidth}px)`
                    : undefined,
                transform:
                  isDragging && dragOffset
                    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`
                    : undefined,
              }}
              onMouseEnter={() => editMode && setHoverId(widget.id)}
              onMouseLeave={() => setHoverId((id) => (id === widget.id ? null : id))}
              onPointerDown={(e) => handleItemPointerDown(widget.id, rect, e)}
              onClick={(e) => {
                if (!editMode || interaction) return;
                e.stopPropagation();
                onSelect(widget.id);
              }}
              onDoubleClick={(e) => {
                if (!editMode || !onEditWidget) return;
                e.stopPropagation();
                onEditWidget(widget.id);
              }}
            >
              {editMode && canEdit && (
                <>
                  {selected && (
                    <div className="overview-canvas__toolbar">
                      <div className="overview-canvas__drag-btn">
                        <GripHorizontal className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{widget.title ?? "Widget"}</span>
                      </div>
                      <span className="overview-canvas__size-badge">
                        {gridSizeLabel(displayRect)}
                      </span>
                      {onEditWidget && (
                        <button
                          type="button"
                          className="overview-canvas__edit-btn"
                          title="Edit data widget"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditWidget(widget.id);
                          }}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {selected &&
                    RESIZE_TARGETS.map(({ edge, className: edgeClass }) => (
                      <div
                        key={edge}
                        role="separator"
                        aria-label={`Resize ${edge}`}
                        className={cn("overview-canvas__resize-edge", edgeClass)}
                        style={{ cursor: resizeCursor(edge) }}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                          startResize(widget.id, rect, edge, e.clientX, e.clientY);
                        }}
                      />
                    ))}
                </>
              )}

              {!editMode && (
                <div className="overview-canvas__body overview-canvas__body--view">{content}</div>
              )}

              {editMode && (
                <div className="overview-canvas__body overview-canvas__body--edit">{content}</div>
              )}

              {editMode && canEdit && hovered && !selected && !interaction && (
                <div className="overview-canvas__hover-hint">Drag untuk pindah · klik untuk pilih</div>
              )}
            </div>
          );
        })}
      </div>

      {interaction && previewRect && (
        <div
          className={cn(
            "overview-canvas__floating-label",
            placementInvalid && "overview-canvas__floating-label--invalid"
          )}
          aria-live="polite"
        >
          {gridSizeLabel(previewRect)}
          {interaction.kind === "move"
            ? ` · ubin kol ${previewRect.col}, baris ${previewRect.row}`
            : ""}
          {placementInvalid ? " · posisi bentrok" : ""}
        </div>
      )}
    </div>
  );
}
