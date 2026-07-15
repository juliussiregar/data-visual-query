"use client";

import { useMemo } from "react";
import { Columns3, Eye, EyeOff, Filter } from "lucide-react";
import type { MasterColumnDef } from "@/lib/remake-types";
import { isBusinessColumn } from "@/lib/master-bi-layers";
import { getFilterableColumns } from "@/lib/master-table-filters";
import { cn } from "@/lib/utils";

interface MasterDataColumnsPanelProps {
  columns: MasterColumnDef[];
  onToggleColumnFilterable: (columnKey: string, enabled: boolean) => void;
  onToggleColumnHiddenInTable: (columnKey: string, hidden: boolean) => void;
  className?: string;
}

export function MasterDataColumnsPanel({
  columns,
  onToggleColumnFilterable,
  onToggleColumnHiddenInTable,
  className,
}: MasterDataColumnsPanelProps) {
  const businessColumns = useMemo(() => columns.filter(isBusinessColumn), [columns]);
  const filterableCount = useMemo(() => getFilterableColumns(columns).length, [columns]);
  const visibleCount = useMemo(
    () => businessColumns.filter((col) => col.hiddenInTable !== true).length,
    [businessColumns]
  );

  if (businessColumns.length === 0) return null;

  return (
    <div className={cn("space-y-3", className)}>
      <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Filter className="h-4 w-4 text-indigo-600" />
              Kolom aktif overview
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Kolom yang muncul sebagai filter di halaman Overview — tidak menyembunyikan kolom di
              tabel Master Data.
            </p>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700">
            {filterableCount} / {businessColumns.length} aktif
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {businessColumns.map((col) => {
            const active = col.filterable !== false;
            const label = col.label || col.key;
            return (
              <button
                key={`filter-${col.key}`}
                type="button"
                onClick={() => onToggleColumnFilterable(col.key, !active)}
                title={active ? "Matikan filter overview" : "Aktifkan filter overview"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    : "border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600"
                )}
                aria-pressed={active}
              >
                <Filter className="h-3 w-3 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Columns3 className="h-4 w-4 text-indigo-600" />
              Kolom tampil di tabel
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Hanya tampilan tabel Master Data di bawah — data tetap tersimpan, bukan filter
              overview.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            {visibleCount} / {businessColumns.length} tampil
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {businessColumns.map((col) => {
            const visible = col.hiddenInTable !== true;
            const label = col.label || col.key;
            return (
              <button
                key={`table-${col.key}`}
                type="button"
                onClick={() => onToggleColumnHiddenInTable(col.key, visible)}
                title={visible ? "Sembunyikan dari tabel" : "Tampilkan di tabel"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                  visible
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    : "border-dashed border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600"
                )}
                aria-pressed={visible}
              >
                {visible ? (
                  <Eye className="h-3 w-3 shrink-0" />
                ) : (
                  <EyeOff className="h-3 w-3 shrink-0" />
                )}
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
