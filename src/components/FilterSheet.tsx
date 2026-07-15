"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Filter, X } from "lucide-react";
import type { ColumnMeta } from "@/lib/types";
import type { Filters } from "@/lib/filters";
import { cn } from "@/lib/utils";

interface FilterSheetProps {
  columns: ColumnMeta[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  rows: Record<string, string>[];
  totalRows: number;
  /** Max number of columns offered as filters in the sheet. */
  maxColumns?: number;
}

/**
 * Mobile-only filter entry point: a trigger button plus a bottom sheet with a
 * dropdown per column. Reuses the same filter model as the desktop filter bar.
 * Hidden on desktop (`lg:`), where inline filters / drill-down are used instead.
 */
export function FilterSheet({
  columns,
  filters,
  onChange,
  rows,
  totalRows,
  maxColumns = 8,
}: FilterSheetProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const activeCount = Object.values(filters).filter(Boolean).length;

  const filteredCount = (() => {
    const active = Object.entries(filters).filter(([, v]) => v);
    if (active.length === 0) return rows.length;
    return rows.filter((row) =>
      active.every(([key, value]) => row[key]?.trim() === value)
    ).length;
  })();

  const getOptions = (key: string) => {
    const values = new Set<string>();
    for (const row of rows) {
      const v = row[key]?.trim();
      if (v) values.add(v);
    }
    return [...values].sort();
  };

  const filterColumns = columns.slice(0, maxColumns);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="touch-target flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm lg:hidden"
      >
        <span className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-indigo-600" />
          Filter
          {activeCount > 0 && (
            <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
              {activeCount}
            </span>
          )}
        </span>
        <span className="text-xs tabular-nums text-slate-400">
          {filteredCount.toLocaleString("id-ID")} / {totalRows.toLocaleString("id-ID")}
        </span>
      </button>

      {open &&
        mounted &&
        createPortal(
          <div className="layer-modal fixed inset-0 z-[200] flex items-end justify-center lg:hidden">
            <button
              type="button"
              aria-label="Tutup filter"
              className="absolute inset-0 cursor-pointer bg-slate-900/30 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />
            <div className="chat-pop-in relative flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white pb-safe shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-slate-900">Filter data</span>
                  {activeCount > 0 && (
                    <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      {activeCount}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup"
                  className="touch-target flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
                {filterColumns.map((col) => (
                  <label key={col.key} className="block">
                    <span className="text-xs font-medium text-slate-600">{col.label}</span>
                    <select
                      value={filters[col.key] ?? ""}
                      onChange={(e) =>
                        onChange({ ...filters, [col.key]: e.target.value || "" })
                      }
                      className={cn(
                        "mt-1.5 w-full rounded-lg border bg-white px-3 py-2.5 text-base text-slate-700 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/15",
                        filters[col.key]
                          ? "border-indigo-300 font-medium text-indigo-700"
                          : "border-slate-200"
                      )}
                    >
                      <option value="">Semua</option>
                      {getOptions(col.key).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-3">
                <button
                  type="button"
                  onClick={() => onChange({})}
                  disabled={activeCount === 0}
                  className="touch-target flex-1 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-600 disabled:opacity-50"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="btn-primary flex-1"
                >
                  Terapkan
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
