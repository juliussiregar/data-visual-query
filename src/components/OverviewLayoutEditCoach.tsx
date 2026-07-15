"use client";

import { useEffect, useState } from "react";
import { MousePointer2, Move, X, Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "overview-layout-coach-dismissed";

interface OverviewLayoutEditCoachProps {
  active: boolean;
  className?: string;
}

export function OverviewLayoutEditCoach({ active, className }: OverviewLayoutEditCoachProps) {
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    setDismissed(localStorage.getItem(STORAGE_KEY) === "1");
  }, []);

  if (!active || dismissed) return null;

  return (
    <div
      className={cn(
        "mb-3 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/90 to-white px-4 py-3 shadow-sm animate-fade-in",
        className
      )}
    >
      <div className="min-w-0 space-y-2">
        <p className="text-sm font-semibold text-slate-900">Mode atur layout aktif</p>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-800">
            <MousePointer2 className="h-3 w-3" />
            Klik widget untuk pilih
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-800">
            <Move className="h-3 w-3" />
            Drag di mana saja pada widget untuk pindah
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-800">
            <Maximize2 className="h-3 w-3" />
            Tarik tepi atau sudut untuk ubah ukuran
          </span>
        </div>
        <p className="text-[11px] text-slate-500">
          Grid 12 kolom · setiap widget = sekumpulan ubin · pindah/ubah ukuran hanya ke ubin kosong · tekan{" "}
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1">Esc</kbd> untuk batalkan pilihan
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem(STORAGE_KEY, "1");
          setDismissed(true);
        }}
        className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-600"
        aria-label="Tutup panduan"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
