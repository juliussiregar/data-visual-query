"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Database,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { MasterColumnDef } from "@/lib/remake-types";
import type { SheetData } from "@/lib/types";
import type { OverviewFilters } from "@/lib/remake-types";
import {
  countActiveFilters,
  distinctValuesWithCascadingFilters,
  getFilterableColumns,
} from "@/lib/master-table-filters";
import { cn } from "@/lib/utils";

const AUTO_EXPAND_MAX_COLUMNS = 3;
const COLUMN_SEARCH_THRESHOLD = 5;

interface OverviewFiltersBarProps {
  columns: MasterColumnDef[];
  data: SheetData;
  filters: OverviewFilters;
  onChange: (filters: OverviewFilters) => void;
  totalRows?: number;
  filteredRows?: number;
  className?: string;
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const active = Boolean(value);

  return (
    <label className="group flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "truncate text-[11px] font-medium tracking-wide",
            active ? "text-indigo-700" : "text-slate-500"
          )}
        >
          {label}
        </span>
        {options.length > 0 && (
          <span className="shrink-0 text-[10px] text-slate-400">{options.length} opsi</span>
        )}
      </div>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            "h-9 w-full appearance-none rounded-lg border bg-white pl-3 pr-8 text-xs font-medium text-slate-800 shadow-sm transition-colors",
            "focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100",
            active
              ? "border-indigo-300 bg-indigo-50/60 text-indigo-900"
              : "border-slate-200 hover:border-slate-300"
          )}
        >
          <option value="">Semua</option>
          {options.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <ChevronDown
          className={cn(
            "pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2",
            active ? "text-indigo-500" : "text-slate-400"
          )}
        />
      </div>
    </label>
  );
}

export function OverviewFiltersBar({
  columns,
  data,
  filters,
  onChange,
  totalRows,
  filteredRows,
  className,
}: OverviewFiltersBarProps) {
  const filterable = useMemo(() => getFilterableColumns(columns), [columns]);
  const activeCount = useMemo(() => countActiveFilters(filters), [filters]);
  const [expanded, setExpanded] = useState(
    () => activeCount > 0 || filterable.length <= AUTO_EXPAND_MAX_COLUMNS
  );
  const [columnQuery, setColumnQuery] = useState("");

  const distinctByKey = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const col of filterable) {
      map[col.key] = distinctValuesWithCascadingFilters(data.rows, col.key, filters);
    }
    return map;
  }, [data.rows, filterable, filters]);

  const activeEntries = useMemo(
    () =>
      Object.entries(filters).filter(([, value]) => value?.trim()) as [string, string][],
    [filters]
  );

  const visibleColumns = useMemo(() => {
    const query = columnQuery.trim().toLowerCase();
    if (!query) return filterable;
    return filterable.filter((col) => {
      const label = (col.label || col.key).toLowerCase();
      return label.includes(query) || col.key.toLowerCase().includes(query);
    });
  }, [columnQuery, filterable]);

  const labelFor = (key: string) =>
    filterable.find((col) => col.key === key)?.label ?? key;

  const updateFilter = (key: string, value: string) => {
    const next = { ...filters };
    if (value) next[key] = value;
    else delete next[key];
    onChange(next);
  };

  const removeFilter = (key: string) => {
    const next = { ...filters };
    delete next[key];
    onChange(next);
  };

  useEffect(() => {
    if (activeCount > 0) setExpanded(true);
  }, [activeCount]);

  useEffect(() => {
    setColumnQuery("");
  }, [filterable.length]);

  if (filterable.length === 0) return null;

  const filtered =
    totalRows != null && filteredRows != null && filteredRows !== totalRows;

  const rowSummary = (() => {
    if (totalRows == null || filteredRows == null) {
      return "Saring data yang ditampilkan di widget";
    }
    if (filtered) {
      return `${filteredRows.toLocaleString("id-ID")} dari ${totalRows.toLocaleString("id-ID")} baris`;
    }
    return `${totalRows.toLocaleString("id-ID")} baris dari Master Data`;
  })();

  const showColumnSearch = filterable.length >= COLUMN_SEARCH_THRESHOLD;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-indigo-50/70 via-white to-white px-4 py-3">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-expanded={expanded}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
            <SlidersHorizontal className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Filter Overview</h3>
              {activeCount > 0 && (
                <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {activeCount}
                </span>
              )}
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                {filterable.length} kolom
              </span>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              <Database className="h-3 w-3 shrink-0 text-indigo-400" />
              {filtered && totalRows != null && filteredRows != null ? (
                <>
                  <span className="font-medium text-indigo-700">
                    {filteredRows.toLocaleString("id-ID")}
                  </span>
                  <span>dari</span>
                  <span>{totalRows.toLocaleString("id-ID")} baris</span>
                </>
              ) : (
                <span>{rowSummary}</span>
              )}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-2">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => onChange({})}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm transition-colors hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100"
          >
            {expanded ? (
              <>
                Sembunyikan
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Atur filter
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {activeEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-indigo-100/80 bg-indigo-50/50 px-4 py-2">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-500">
            Aktif
          </span>
          {activeEntries.map(([key, value]) => (
            <button
              key={key}
              type="button"
              onClick={() => removeFilter(key)}
              className="inline-flex max-w-48 items-center gap-1 truncate rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-800 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50"
              title={`Hapus filter ${labelFor(key)}`}
            >
              <span className="truncate">
                {labelFor(key)}: {value}
              </span>
              <X className="h-3 w-3 shrink-0 opacity-60" />
            </button>
          ))}
        </div>
      )}

      {!expanded && activeEntries.length === 0 && (
        <div className="px-4 py-2.5 text-[11px] text-slate-500">
          Klik <span className="font-medium text-indigo-700">Atur filter</span> untuk menyaring data
          berdasarkan {filterable.length} kolom yang tersedia.
        </div>
      )}

      {expanded && (
        <div className="border-t border-slate-100">
          {showColumnSearch && (
            <div className="border-b border-slate-100 px-4 py-3">
              <div className="relative max-w-sm">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={columnQuery}
                  onChange={(e) => setColumnQuery(e.target.value)}
                  placeholder="Cari kolom filter…"
                  className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>
          )}

          {visibleColumns.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleColumns.map((col) => (
                <FilterSelect
                  key={col.key}
                  label={col.label || col.key}
                  value={filters[col.key] ?? ""}
                  options={distinctByKey[col.key] ?? []}
                  onChange={(value) => updateFilter(col.key, value)}
                />
              ))}
            </div>
          ) : (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              Tidak ada kolom yang cocok dengan pencarian &ldquo;{columnQuery}&rdquo;.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
