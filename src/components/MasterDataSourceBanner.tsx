"use client";

import { Database } from "lucide-react";
import { cn } from "@/lib/utils";

interface MasterDataSourceBannerProps {
  rowCount: number;
  columnCount: number;
  filteredPreviewCount?: number;
  className?: string;
}

export function MasterDataSourceBanner({
  rowCount,
  columnCount,
  filteredPreviewCount,
  className,
}: MasterDataSourceBannerProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3",
        className
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
          <Database className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-semibold text-indigo-900">Model data BI</p>
          <p className="mt-0.5 text-xs leading-relaxed text-indigo-800/80">
            Spreadsheet → lapisan sumber → konsep transformasi. Semua kolom otomatis tersedia untuk overview.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-[11px] font-medium text-indigo-700">
        <span className="rounded-full bg-white/80 px-2.5 py-1">
          {rowCount.toLocaleString("id-ID")} baris
        </span>
        <span className="rounded-full bg-white/80 px-2.5 py-1">
          {columnCount.toLocaleString("id-ID")} kolom untuk overview
        </span>
        {filteredPreviewCount !== undefined && filteredPreviewCount !== rowCount && (
          <span className="rounded-full bg-indigo-100 px-2.5 py-1">
            preview {filteredPreviewCount.toLocaleString("id-ID")} baris
          </span>
        )}
      </div>
    </div>
  );
}
