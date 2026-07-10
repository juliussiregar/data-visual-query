"use client";

import type { ProjectRemakeState } from "@/lib/remake-types";
import { Database, Table2, RefreshCw } from "lucide-react";

interface MasterDataPlaceholderProps {
  projectName?: string;
  remakeState: ProjectRemakeState | null;
  rowCount?: number;
  columnCount?: number;
}

export function MasterDataPlaceholder({
  projectName,
  remakeState,
  rowCount = 0,
  columnCount = 0,
}: MasterDataPlaceholderProps) {
  const master = remakeState?.masterTable;
  const sourceCount = master?.sourceBindings.length ?? 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-4">
      <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
            <Table2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Master Data</h2>
            <p className="text-sm text-slate-500">
              {projectName ? `Project: ${projectName}` : "Satu tabel master per project"}
            </p>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-600">
          Fase 0 selesai — fondasi database & migrasi sudah siap. Editor spreadsheet,
          join antar sheet, combine, dan re-sync akan hadir di <strong>Fase 1</strong>.
        </p>

        <dl className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Status migrasi</dt>
            <dd className="mt-1 text-sm font-medium text-slate-800">
              {remakeState?.migrated ? "✓ Sudah dimigrasi" : "Menunggu migrasi…"}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Sumber terikat</dt>
            <dd className="mt-1 text-sm font-medium text-slate-800">{sourceCount} sheet</dd>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Baris (live data)</dt>
            <dd className="mt-1 text-sm font-medium text-slate-800">{rowCount.toLocaleString("id-ID")}</dd>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">Kolom (live data)</dt>
            <dd className="mt-1 text-sm font-medium text-slate-800">{columnCount.toLocaleString("id-ID")}</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <Database className="h-4 w-4" />
          Rencana Fase 1
        </h3>
        <ul className="mt-3 space-y-1.5 text-sm text-slate-600">
          <li>• Edit sel, tambah/hapus baris & kolom</li>
          <li>• Combine (append baris) & join sheet↔sheet</li>
          <li>• Re-sync + penandaan & perbaikan konflik</li>
        </ul>
      </div>

      <p className="flex items-center gap-2 text-xs text-slate-400">
        <RefreshCw className="h-3.5 w-3.5" />
        Data live masih dimuat dari sumber asli; master table DB akan diisi di Fase 1.
      </p>
    </div>
  );
}
