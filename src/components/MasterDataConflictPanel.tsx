"use client";

import { useCallback, useState } from "react";
import type { MasterSyncConflict } from "@/lib/remake-types";
import {
  fetchMasterConflicts,
  fetchMasterTable,
  resolveMasterConflicts,
  resyncMasterTable,
  saveMasterTable,
} from "@/lib/remake-storage";
import { AlertTriangle, Check, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

interface MasterDataConflictPanelProps {
  projectId: string;
  openCount: number;
  onUpdated: () => void;
}

export function MasterDataConflictPanel({
  projectId,
  openCount: initialOpenCount,
  onUpdated,
}: MasterDataConflictPanelProps) {
  const [conflicts, setConflicts] = useState<MasterSyncConflict[]>([]);
  const [openCount, setOpenCount] = useState(initialOpenCount);
  const [expanded, setExpanded] = useState(initialOpenCount > 0);
  const [loading, setLoading] = useState(false);
  const [resyncing, setResyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customEdits, setCustomEdits] = useState<Record<string, string>>({});
  const [missingCols, setMissingCols] = useState<string[]>([]);

  const loadConflicts = useCallback(async () => {
    setLoading(true);
    const list = await fetchMasterConflicts(projectId, "open");
    setConflicts(list);
    setOpenCount(list.length);
    setLoading(false);
    if (list.length > 0) setExpanded(true);
  }, [projectId]);

  const handleResync = async () => {
    setResyncing(true);
    setError(null);
    try {
      const result = await resyncMasterTable(projectId);
      setOpenCount(result.conflicts.length);
      setConflicts(result.conflicts);
      if (result.conflicts.length > 0) setExpanded(true);
      onUpdated();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Re-sync gagal";
      setError(message);
      const start = message.indexOf("(");
      const end = message.indexOf(")", start + 1);
      const extracted = start >= 0 && end > start ? message.slice(start + 1, end) : "";
      if (message.includes("Schema conflict") && extracted) {
        setMissingCols(
          extracted
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        );
      } else {
        setMissingCols([]);
      }
    } finally {
      setResyncing(false);
    }
  };

  const handleRemoveMissingColumns = async () => {
    if (missingCols.length === 0) return;
    if (!confirm(`Hapus kolom bermasalah dari master data?\n\n${missingCols.join(", ")}`)) {
      return;
    }
    const master = await fetchMasterTable(projectId);
    if (!master) {
      setError("Master table tidak ditemukan.");
      return;
    }
    const removed = new Set(missingCols);
    const nextColumns = master.columns.filter((c) => !removed.has(c.key));
    const nextRows = master.rows.map((row) => {
      const next = { ...row };
      for (const key of missingCols) delete next[key];
      return next;
    });
    const saved = await saveMasterTable(projectId, { columns: nextColumns, rows: nextRows });
    if (!saved) {
      setError("Gagal menghapus kolom bermasalah.");
      return;
    }
    setMissingCols([]);
    setError(null);
    onUpdated();
  };

  const handleResolveOne = async (
    conflict: MasterSyncConflict,
    action: "source" | "manual" | "custom"
  ) => {
    setError(null);
    try {
      const customValue = customEdits[conflict.id];
      await resolveMasterConflicts(projectId, {
        resolutions: [
          {
            conflictId: conflict.id,
            action,
            customValue: action === "custom" ? customValue : undefined,
          },
        ],
      });
      await loadConflicts();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbaiki");
    }
  };

  const handleBulk = async (bulk: "all_source" | "all_manual") => {
    if (!confirm(bulk === "all_source" ? "Pakai semua nilai dari sumber?" : "Pertahankan semua nilai manual?")) {
      return;
    }
    setError(null);
    try {
      await resolveMasterConflicts(projectId, { bulk });
      await loadConflicts();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal bulk resolve");
    }
  };

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-800">Re-sync dari sumber</h3>
          {openCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
              <AlertTriangle className="h-3 w-3" />
              {openCount} konflik
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={resyncing}
            onClick={() => void handleResync()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {resyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Re-sync sekarang
          </button>
          {openCount > 0 && (
            <button
              type="button"
              onClick={() => void loadConflicts()}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {expanded ? "Refresh daftar" : "Lihat konflik"}
            </button>
          )}
        </div>
      </div>

      <p className="mt-2 text-xs text-slate-500">
        Bandingkan Master Data dengan sumber (sheet tunggal, join sheet, join database, atau combine).
        Perbedaan ditandai — pilih nilai sumber, manual, atau custom.
      </p>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {missingCols.length > 0 && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="font-medium">Kolom bermasalah: {missingCols.join(", ")}</p>
          <p className="mt-1">Pilih salah satu: perbaiki spreadsheet asli, atau hapus kolom bermasalah dari master.</p>
          <button
            type="button"
            onClick={() => void handleRemoveMissingColumns()}
            className="mt-2 rounded-md bg-white px-2.5 py-1.5 text-[11px] font-medium ring-1 ring-amber-300 hover:bg-amber-100"
          >
            Hapus kolom bermasalah
          </button>
        </div>
      )}

      {expanded && openCount > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleBulk("all_source")}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Pakai semua dari sumber
            </button>
            <button
              type="button"
              onClick={() => void handleBulk("all_manual")}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Pertahankan semua manual
            </button>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Memuat konflik…</p>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-y-auto">
              {conflicts.map((c) => (
                <li
                  key={c.id}
                  className="rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-xs"
                >
                  <p className="font-medium text-slate-800">
                    Baris <code className="text-[10px]">{c.rowKey.slice(0, 8)}…</code> · kolom{" "}
                    <strong>{c.columnKey}</strong>
                  </p>
                  <div className="mt-1 grid gap-1 sm:grid-cols-2">
                    <span className="text-slate-600">
                      Manual: <em>{c.manualValue || "—"}</em>
                    </span>
                    <span className="text-slate-600">
                      Sumber: <em>{c.sourceValue || "—"}</em>
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleResolveOne(c, "source")}
                      className="rounded bg-white px-2 py-1 text-[11px] font-medium ring-1 ring-slate-200 hover:bg-indigo-50"
                    >
                      Pakai sumber
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveOne(c, "manual")}
                      className="rounded bg-white px-2 py-1 text-[11px] font-medium ring-1 ring-slate-200 hover:bg-indigo-50"
                    >
                      Pertahankan manual
                    </button>
                    <input
                      type="text"
                      placeholder="Custom…"
                      value={customEdits[c.id] ?? ""}
                      onChange={(e) =>
                        setCustomEdits((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      className="w-24 rounded border border-slate-200 px-2 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleResolveOne(c, "custom")}
                      className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white"
                    >
                      <Check className="h-3 w-3" />
                      Custom
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Set sel key untuk highlight konflik di tabel */
export function conflictCellKey(rowKey: string, columnKey: string): string {
  return `${rowKey}::${columnKey}`;
}

export function isConflictCell(
  conflicts: MasterSyncConflict[],
  rowKey: string,
  columnKey: string
): boolean {
  return conflicts.some(
    (c) => c.status === "open" && c.rowKey === rowKey && c.columnKey === columnKey
  );
}

export function conflictCellClassName(active: boolean): string {
  return cn(
    active && "border-amber-400 bg-amber-50 ring-1 ring-amber-300"
  );
}
