"use client";

import { Database } from "lucide-react";
import { cn } from "@/lib/utils";

interface OverviewMasterSourceChipProps {
  totalRows: number;
  filteredRows: number;
  className?: string;
}

export function OverviewMasterSourceChip({
  totalRows,
  filteredRows,
  className,
}: OverviewMasterSourceChipProps) {
  const filtered = filteredRows !== totalRows;
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-medium text-indigo-800",
        className
      )}
    >
      <Database className="h-3.5 w-3.5" />
      <span>Master Data</span>
      <span className="text-indigo-500">·</span>
      <span>
        {filtered
          ? `${filteredRows.toLocaleString("id-ID")} / ${totalRows.toLocaleString("id-ID")} baris`
          : `${totalRows.toLocaleString("id-ID")} baris`}
      </span>
    </div>
  );
}
