"use client";

import { useMemo } from "react";
import { Filter, SlidersHorizontal } from "lucide-react";
import type { MasterColumnDef, OverviewFilters } from "@/lib/remake-types";
import {
  countActiveFilters,
  distinctValuesWithCascadingFilters,
  getFilterableColumns,
} from "@/lib/master-table-filters";
import { cn } from "@/lib/utils";

interface MasterDataFilterPanelProps {
  columns: MasterColumnDef[];
  rows: Record<string, string>[];
  filters: OverviewFilters;
  onFiltersChange: (filters: OverviewFilters) => void;
  onToggleColumnFilterable: (columnKey: string, enabled: boolean) => void;
  className?: string;
}

export function MasterDataFilterPanel({
  columns,
  rows,
  filters,
  onFiltersChange,
  onToggleColumnFilterable,
  className,
}: MasterDataFilterPanelProps) {
  const businessColumns = useMemo(
    () => columns.filter((col) => col.key && !col.key.startsWith("_")),
    [columns]
  );
  const filterableColumns = useMemo(() => getFilterableColumns(columns), [columns]);
  if (businessColumns.length === 0) return null;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
              Kolom aktif overview
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Tentukan kolom yang aktif dipakai di overview. Nilai/olahannya bisa diatur dinamis
              per overview di halaman overview.
            </p>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700">
            {filterableColumns.length} / {businessColumns.length} aktif
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {businessColumns.map((col) => {
            const enabled = Boolean(col.filterable);
            return (
              <button
                key={col.key}
                type="button"
                onClick={() => onToggleColumnFilterable(col.key, !enabled)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  enabled
                    ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-white"
                )}
              >
                <Filter className={cn("h-3 w-3", enabled ? "text-indigo-600" : "text-slate-400")} />
                {col.label || col.key}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
