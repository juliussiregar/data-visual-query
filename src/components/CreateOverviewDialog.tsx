"use client";

import { useEffect, useState } from "react";
import { LayoutGrid, Loader2 } from "lucide-react";
import { AppDialog } from "./AppDialog";

interface CreateOverviewDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void;
  submitting?: boolean;
}

export function CreateOverviewDialog({
  open,
  onClose,
  onSubmit,
  submitting = false,
}: CreateOverviewDialogProps) {
  const [name, setName] = useState("");

  useEffect(() => {
    if (open) setName("");
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    onSubmit(trimmed);
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="Tambah overview"
      description="Overview baru dimulai kosong — tambahkan widget setelah dibuat."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3.5 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
            <LayoutGrid className="h-4 w-4" />
          </span>
          <p className="text-xs leading-relaxed text-slate-600">
            Setiap overview punya layout dan filter sendiri. Cocok untuk tim, divisi, atau
            periode laporan berbeda.
          </p>
        </div>

        <div>
          <label htmlFor="overview-name" className="mb-1.5 block text-xs font-medium text-slate-700">
            Nama overview
          </label>
          <input
            id="overview-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Penjualan Q1, KPI Cabang"
            maxLength={80}
            disabled={submitting}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
          />
          <p className="mt-1.5 text-[10px] text-slate-400">
            {name.trim().length}/80 karakter
          </p>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-xl px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!name.trim() || submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? "Membuat…" : "Buat overview"}
          </button>
        </div>
      </form>
    </AppDialog>
  );
}
