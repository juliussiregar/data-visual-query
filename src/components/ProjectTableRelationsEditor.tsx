"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Database, GitMerge, Loader2, Plus, Trash2 } from "lucide-react";
import type { DatabaseConnectionProfile } from "@/lib/types";
import type { SqlJoinType, TableRelation } from "@/lib/sql-query-types";
import { defaultRelationAlias, defaultRelationLabel } from "@/lib/sql-query-types";
import type { JoinKeySuggestion } from "@/lib/join-key-suggest";
import { buildJoinExampleFromTables } from "@/lib/join-key-suggest";
import {
  createEmptyRelation,
  formatDatasetLabel,
  isRelationExecutable,
} from "@/lib/table-relations";
import { qualifiedColumnAlias } from "@/lib/sql-join-builder";
import { connectionToApiPayload } from "@/lib/datasource-storage";
import { composeMasterTableFromDbJoin } from "@/lib/remake-storage";
import { DbTableSelect } from "./DbTableSelect";
import { useToast } from "./ToastProvider";
import { cn } from "@/lib/utils";

const JOIN_TYPE_LABELS: Record<SqlJoinType, string> = {
  inner: "Inner — hanya baris cocok",
  left: "Left — semua kiri + cocok kanan",
  right: "Right — semua kanan + cocok kiri",
  full: "Full outer — semua dari kedua sisi",
};

const JOIN_TYPE_HELP: Record<SqlJoinType, string> = {
  inner: "Hanya baris yang kuncinya cocok. _join_source = joined.",
  left: "Semua baris tabel kiri tetap ada. Cocok → joined; tidak cocok → left_only.",
  right: "Semua baris tabel kanan tetap ada. Cocok → joined; tidak cocok → right_only.",
  full: "Semua baris dari kedua tabel. Cocok → joined; hanya kiri → left_only; hanya kanan → right_only.",
};

interface ProjectTableRelationsEditorProps {
  dbTables: string[];
  relations: TableRelation[];
  connection: DatabaseConnectionProfile | null;
  onChange: (relations: TableRelation[]) => void;
  /**
   * `widget` = pengaturan project (dataset virtual saja).
   * `master` = Master Data (boleh materialize snapshot).
   */
  purpose?: "widget" | "master";
  /** Wajib jika purpose=master untuk tombol materialize. */
  projectId?: string | null;
  onMasterComposed?: () => void;
}

function RelationCard({
  relation,
  dbTables,
  connection,
  purpose = "widget",
  projectId,
  onUpdate,
  onRemove,
  onMasterComposed,
}: {
  relation: TableRelation;
  dbTables: string[];
  connection: DatabaseConnectionProfile | null;
  purpose?: "widget" | "master";
  projectId?: string | null;
  onUpdate: (next: TableRelation) => void;
  onRemove: () => void;
  onMasterComposed?: () => void;
}) {
  const join = relation.joins[0];
  const joinType: SqlJoinType = join?.joinType ?? "left";
  const [baseColumns, setBaseColumns] = useState<string[]>([]);
  const [joinColumns, setJoinColumns] = useState<string[]>([]);
  const [loadingCols, setLoadingCols] = useState(false);
  const [suggestionHint, setSuggestionHint] = useState<string | null>(null);
  const [materializing, setMaterializing] = useState(false);
  const { toast } = useToast();

  type OutputColOpt = {
    key: string;
    label: string;
    side: "left" | "right";
    required: boolean;
  };

  const outputColumnOptions = useMemo((): OutputColOpt[] => {
    if (!join?.table || (!baseColumns.length && !joinColumns.length)) return [];
    const leftKey = join.leftKey ?? "";
    const rightKey = join.rightKey ?? "";
    const opts: OutputColOpt[] = [];

    for (const col of baseColumns) {
      opts.push({
        key: qualifiedColumnAlias(relation.baseTable, col),
        label: col,
        side: "left",
        required: Boolean(leftKey) && col === leftKey,
      });
    }
    for (const col of joinColumns) {
      opts.push({
        key: qualifiedColumnAlias(join.table, col),
        label: col,
        side: "right",
        required: Boolean(rightKey) && col === rightKey,
      });
    }

    return opts.sort((a, b) => {
      if (a.required !== b.required) return a.required ? -1 : 1;
      if (a.side !== b.side) return a.side === "left" ? -1 : 1;
      return a.label.localeCompare(b.label, "id");
    });
  }, [baseColumns, joinColumns, relation.baseTable, join?.table, join?.leftKey, join?.rightKey]);

  const selectedOutput = useMemo(() => {
    if (relation.outputColumns?.length) return new Set(relation.outputColumns);
    return new Set(outputColumnOptions.map((o) => o.key));
  }, [relation.outputColumns, outputColumnOptions]);

  const selectedCount = outputColumnOptions.filter(
    (o) => o.required || selectedOutput.has(o.key)
  ).length;

  const setOutputColumns = (keys: string[]) => {
    onUpdate({ ...relation, outputColumns: keys });
  };

  const selectAllOutputColumns = () => {
    setOutputColumns(outputColumnOptions.map((o) => o.key));
  };

  const selectRequiredOutputColumns = () => {
    setOutputColumns(outputColumnOptions.filter((o) => o.required).map((o) => o.key));
  };

  const toggleOutputColumn = (key: string, required?: boolean) => {
    if (required) return;
    const next = new Set(selectedOutput);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    for (const opt of outputColumnOptions) {
      if (opt.required) next.add(opt.key);
    }
    setOutputColumns([...next]);
  };

  // Saat kolom baru dimuat & belum pernah set preference → default semua
  useEffect(() => {
    if (outputColumnOptions.length === 0) return;
    if (relation.outputColumns !== undefined) return;
    onUpdate({
      ...relation,
      outputColumns: outputColumnOptions.map((o) => o.key),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only seed once when columns arrive
  }, [outputColumnOptions.length]);

  const applySuggestion = useCallback(
    (suggestion: JoinKeySuggestion | null, force = false) => {
      if (!join || !suggestion) {
        setSuggestionHint(null);
        return;
      }
      const keysEmpty = !join.leftKey && !join.rightKey;
      if (!force && !keysEmpty) return;
      onUpdate({
        ...relation,
        joins: [
          {
            ...join,
            leftKey: suggestion.leftKey,
            rightKey: suggestion.rightKey,
          },
        ],
      });
      setSuggestionHint(suggestion.hint);
    },
    [join, onUpdate, relation]
  );

  const loadColumnsAndSuggest = useCallback(async () => {
    if (!connection || !relation.baseTable || !join?.table) {
      setBaseColumns([]);
      setJoinColumns([]);
      setSuggestionHint(null);
      return;
    }
    setLoadingCols(true);
    try {
      const res = await fetch("/api/datasource/suggest-join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...connectionToApiPayload(connection),
          baseTable: relation.baseTable,
          joinTable: join.table,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Gagal memuat kolom");
      setBaseColumns((json.baseColumns as string[]) ?? []);
      setJoinColumns((json.joinColumns as string[]) ?? []);
      applySuggestion((json.suggestion as JoinKeySuggestion | null) ?? null);
    } catch {
      setBaseColumns([]);
      setJoinColumns([]);
      setSuggestionHint(null);
    } finally {
      setLoadingCols(false);
    }
  }, [connection, relation.baseTable, join?.table, applySuggestion]);

  useEffect(() => {
    void loadColumnsAndSuggest();
  }, [loadColumnsAndSuggest]);

  const patchJoin = (patch: Partial<NonNullable<typeof join>>, resetKeys = false) => {
    if (!join) return;
    const nextJoin = {
      ...join,
      ...patch,
      ...(resetKeys ? { leftKey: "", rightKey: "" } : {}),
    };
    const joinTable = nextJoin.table;
    onUpdate({
      ...relation,
      alias:
        patch.table !== undefined
          ? defaultRelationAlias(relation.baseTable, joinTable)
          : relation.alias,
      label:
        patch.table !== undefined
          ? defaultRelationLabel(relation.baseTable, joinTable)
          : relation.label,
      joins: [nextJoin],
      ...(resetKeys || patch.table !== undefined ? { outputColumns: undefined } : {}),
    });
    if (resetKeys) setSuggestionHint(null);
  };

  const handleMaterialize = async () => {
    if (!projectId) {
      toast("Simpan project dulu, lalu jalankan join ke Master Data", "error");
      return;
    }
    if (!isRelationExecutable(relation)) {
      toast("Lengkapi kunci join terlebih dahulu", "error");
      return;
    }
    setMaterializing(true);
    try {
      const master = await composeMasterTableFromDbJoin(projectId, {
        relationId: relation.id,
        relationAlias: relation.alias,
        relation,
        connectionId: connection?.id,
      });
      if (!master) throw new Error("Gagal menulis Master Data");
      toast(
        `Master Data diperbarui · ${master.rows.length.toLocaleString("id-ID")} baris dari join DB`
      );
      onMasterComposed?.();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Gagal materialize join", "error");
    } finally {
      setMaterializing(false);
    }
  };

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-violet-900">
          <GitMerge className="h-3.5 w-3.5" />
          {formatDatasetLabel(relation.alias, [relation])}
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="rounded p-1 text-slate-400 hover:bg-white hover:text-red-600"
          title="Hapus relasi"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Tabel kiri (dasar)</span>
          <DbTableSelect
            value={relation.baseTable}
            onChange={(baseTable) => {
              const joinTable = join?.table ?? "";
              onUpdate({
                ...relation,
                baseTable,
                alias: joinTable ? defaultRelationAlias(baseTable, joinTable) : relation.alias,
                label: joinTable ? defaultRelationLabel(baseTable, joinTable) : relation.label,
                joins: join
                  ? [{ ...join, leftKey: "", rightKey: "" }]
                  : relation.joins,
                outputColumns: undefined,
              });
              setSuggestionHint(null);
            }}
            tables={dbTables}
            formatLabel={(table) => formatDatasetLabel(table) || table}
            size="md"
            className="w-full"
            placeholder="Pilih…"
            ariaLabel="Tabel dasar join"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Tabel kanan (join)</span>
          <DbTableSelect
            value={join?.table ?? ""}
            onChange={(table) => patchJoin({ table }, true)}
            tables={dbTables.filter((t) => t !== relation.baseTable)}
            formatLabel={(table) => formatDatasetLabel(table) || table}
            size="md"
            className="w-full"
            placeholder="Pilih…"
            ariaLabel="Tabel join"
          />
        </label>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Kunci kiri</span>
          <select
            value={join?.leftKey ?? ""}
            onChange={(e) => patchJoin({ leftKey: e.target.value })}
            disabled={loadingCols}
            className="input-field text-xs"
          >
            <option value="">Pilih kolom…</option>
            {baseColumns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Kunci kanan</span>
          <select
            value={join?.rightKey ?? ""}
            onChange={(e) => patchJoin({ rightKey: e.target.value })}
            disabled={loadingCols}
            className="input-field text-xs"
          >
            <option value="">Pilih kolom…</option>
            {joinColumns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-1">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Tipe join</span>
          <select
            value={joinType}
            onChange={(e) => patchJoin({ joinType: e.target.value as SqlJoinType })}
            className="input-field text-xs"
          >
            {(Object.keys(JOIN_TYPE_LABELS) as SqlJoinType[]).map((t) => (
              <option key={t} value={t}>
                {JOIN_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">{JOIN_TYPE_HELP[joinType]}</p>

      {purpose === "master" && (
        <div className="rounded-lg border border-violet-100 bg-white/70 px-2.5 py-2 text-[11px] text-slate-600">
          <p className="font-medium text-slate-700">
            Status baris (<code className="rounded bg-slate-100 px-1">_join_source</code>)
          </p>
          <ul className="mt-1 space-y-0.5">
            <li>
              <span className="font-medium text-emerald-700">joined</span> — kunci cocok, digabung
            </li>
            {(joinType === "left" || joinType === "full") && (
              <li>
                <span className="font-medium text-amber-700">left_only</span> — hanya tabel kiri
                (bukan error)
              </li>
            )}
            {(joinType === "right" || joinType === "full") && (
              <li>
                <span className="font-medium text-sky-700">right_only</span> — hanya tabel kanan
              </li>
            )}
          </ul>
        </div>
      )}

      {purpose === "master" && outputColumnOptions.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-slate-800">Kolom output ke Master Data</p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Kolom kunci join selalu ikut. Alias hasil:{" "}
                <code className="rounded bg-slate-100 px-1">tabel__kolom</code>.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={selectAllOutputColumns}
                className="rounded-md bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-white"
              >
                Semua
              </button>
              <button
                type="button"
                onClick={selectRequiredOutputColumns}
                className="rounded-md bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-white"
              >
                Hanya kunci
              </button>
              <span className="rounded-full bg-violet-50 px-2 py-1 text-[10px] font-medium text-violet-700">
                {selectedCount} dipilih · + _join_source
              </span>
            </div>
          </div>
          <div className="grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-2">
            {outputColumnOptions.map((opt) => {
              const checked = opt.required || selectedOutput.has(opt.key);
              return (
                <label
                  key={opt.key}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1 text-[11px]",
                    opt.required
                      ? "bg-violet-50/70 text-violet-900"
                      : "text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={opt.required}
                    onChange={() => toggleOutputColumn(opt.key, opt.required)}
                  />
                  <span className="min-w-0 flex-1 truncate" title={opt.key}>
                    {opt.label}
                  </span>
                  <span className="shrink-0 text-[9px] uppercase tracking-wide text-slate-400">
                    {opt.side === "left" ? "L" : "R"}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Alias dataset</span>
          <input
            value={relation.alias}
            onChange={(e) => onUpdate({ ...relation, alias: e.target.value })}
            className="input-field font-mono text-xs"
            placeholder={defaultRelationAlias(relation.baseTable, join?.table ?? "")}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-slate-600">Label tampilan</span>
          <input
            value={relation.label ?? ""}
            onChange={(e) => onUpdate({ ...relation, label: e.target.value })}
            className="input-field text-xs"
            placeholder={defaultRelationLabel(relation.baseTable, join?.table ?? "")}
          />
        </label>
      </div>

      {loadingCols && (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Loader2 className="h-3 w-3 animate-spin" />
          Memuat kolom &amp; menyarankan kunci join…
        </p>
      )}
      {!loadingCols && suggestionHint && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800">
          Disarankan: {suggestionHint}
        </p>
      )}

      {purpose === "master" && projectId && (
        <>
          <button
            type="button"
            disabled={materializing || !isRelationExecutable(relation)}
            onClick={() => void handleMaterialize()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {materializing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Database className="h-3.5 w-3.5" />
            )}
            Jalankan join → Master Data
          </button>
          <p className="text-[10px] text-slate-500">
            Menyimpan snapshot ke Master Data (termasuk{" "}
            <code className="rounded bg-slate-100 px-1">_join_source</code>). Relasi yang sama
            tetap dipakai sebagai dataset virtual di widget.
          </p>
        </>
      )}
    </div>
  );
}

export function ProjectTableRelationsEditor({
  dbTables,
  relations,
  connection,
  onChange,
  purpose = "master",
  projectId,
  onMasterComposed,
}: ProjectTableRelationsEditorProps) {
  if (dbTables.length < 2) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-[11px] text-slate-500">
        Pilih minimal 2 tabel untuk membuat relasi join.
      </p>
    );
  }

  const addRelation = () => {
    const base = dbTables[0];
    const joinTable = dbTables.find((t) => t !== base) ?? dbTables[1];
    onChange([...relations, createEmptyRelation(base, joinTable)]);
  };

  const joinExample = buildJoinExampleFromTables(dbTables);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">Join data</p>
          <p className="text-[11px] text-slate-500">
            Gabungkan dua tabel database menjadi Master Data — alur sama dengan join Google Sheet.
          </p>
        </div>
        <button
          type="button"
          onClick={addRelation}
          className={cn("btn-ghost shrink-0 gap-1 border border-slate-200 py-1.5 text-[11px]")}
        >
          <Plus className="h-3.5 w-3.5" />
          Tambah join
        </button>
      </div>

      {relations.length === 0 ? (
        <p className="rounded-lg border border-dashed border-violet-200 bg-violet-50/30 px-3 py-2 text-[11px] text-violet-800/80">
          {joinExample}
        </p>
      ) : (
        relations.map((relation) => (
          <RelationCard
            key={relation.id}
            relation={relation}
            dbTables={dbTables}
            connection={connection}
            purpose={purpose}
            projectId={projectId}
            onMasterComposed={onMasterComposed}
            onUpdate={(next) =>
              onChange(relations.map((r) => (r.id === relation.id ? next : r)))
            }
            onRemove={() => onChange(relations.filter((r) => r.id !== relation.id))}
          />
        ))
      )}
    </div>
  );
}
