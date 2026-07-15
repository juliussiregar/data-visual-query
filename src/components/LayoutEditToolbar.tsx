"use client";

import { Check, LayoutGrid, Pencil, Share2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  GRID_DENSITY_OPTIONS,
  normalizeGridDensity,
  type GridDensity,
} from "@/lib/grid-density";

interface LayoutEditToolbarProps {
  widgetCount: number;
  linkCopied: boolean;
  gridDensity?: GridDensity;
  layoutEditMode?: boolean;
  canEditLayout?: boolean;
  selectedWidgetId?: string | null;
  onGridDensityChange?: (density: GridDensity) => void;
  onLayoutEditModeChange?: (active: boolean) => void;
  onOpenBuilder: () => void;
  onCopyLink: () => void;
}

export function LayoutEditToolbar({
  widgetCount,
  linkCopied,
  gridDensity,
  layoutEditMode = false,
  canEditLayout = true,
  selectedWidgetId,
  onGridDensityChange,
  onLayoutEditModeChange,
  onOpenBuilder,
  onCopyLink,
}: LayoutEditToolbarProps) {
  if (widgetCount === 0) return null;

  const density = normalizeGridDensity(gridDensity);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors",
        layoutEditMode
          ? "border-indigo-200 bg-indigo-50/50 shadow-sm"
          : "surface-card"
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-xs text-slate-600">
          <span className="font-semibold text-slate-800">{widgetCount}</span> widget
          {layoutEditMode ? (
            <span className="text-indigo-700">
              {" "}
              · mode susun aktif
              {selectedWidgetId ? " · 1 dipilih" : " · pilih widget di bawah"}
            </span>
          ) : (
            <span className="text-slate-400">
              {" "}
              · Pindah & ukuran untuk susun layout
            </span>
          )}
        </p>
        {onGridDensityChange && !layoutEditMode && (
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {GRID_DENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onGridDensityChange(opt.id)}
                className={cn(
                  "rounded-md px-2 py-1 text-[10px] font-medium transition-colors",
                  density === opt.id
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-700"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canEditLayout && onLayoutEditModeChange && (
          <button
            type="button"
            onClick={() => onLayoutEditModeChange(!layoutEditMode)}
            className={cn(
              "flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all",
              layoutEditMode
                ? "border-indigo-500 bg-indigo-600 text-white shadow-md hover:bg-indigo-700"
                : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
            )}
            title="Pindahkan widget (drag) dan ubah ukuran lewat tepi ubin"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            {layoutEditMode ? "Selesai" : "Pindah & ukuran"}
          </button>
        )}
        <button
          type="button"
          onClick={onCopyLink}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
        >
          {linkCopied ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Share2 className="h-3.5 w-3.5" />
          )}
          {linkCopied ? "Tersalin" : "Bagikan"}
        </button>
        <button
          type="button"
          onClick={onOpenBuilder}
          className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition-all hover:bg-indigo-100"
        >
          <Pencil className="h-3.5 w-3.5" />
          Edit widget
        </button>
      </div>
    </div>
  );
}
