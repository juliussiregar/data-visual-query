"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { JoinType } from "@/lib/join-sheets";
import { suggestJoinColumnPairs } from "@/lib/join-sheets";
import type { SheetData } from "@/lib/types";
import { composeMasterTable, type ComposeMasterInput } from "@/lib/remake-storage";
import { GitMerge, Layers, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const JOIN_TYPE_LABELS: Record<JoinType, string> = {
  inner: "Inner — hanya baris cocok",
  left: "Left — semua kiri + cocok kanan",
  right: "Right — semua kanan + cocok kiri",
  full: "Full outer — semua dari kedua sisi",
};

const JOIN_TYPE_HELP: Record<JoinType, string> = {
  inner: "Hanya baris yang kuncinya cocok di kedua sheet. Hasil _join_source = joined.",
  left: "Semua baris sheet kiri tetap ada. Cocok → joined; tidak cocok → left_only (kolom kanan kosong).",
  right: "Semua baris sheet kanan tetap ada. Cocok → joined; tidak cocok → right_only (kolom kiri kosong).",
  full: "Semua baris dari kedua sheet. Cocok → joined; hanya kiri → left_only; hanya kanan → right_only.",
};

interface MasterDataComposePanelProps {
  projectId: string;
  sheetUrls: string[];
  sheetLabels?: Record<string, string>;
  onComposed: () => void;
}

interface OutputColumnOption {
  key: string;
  label: string;
  side: "left" | "right" | "both";
  required?: boolean;
}

async function fetchSheetPreview(url: string): Promise<SheetData | null> {
  try {
    const res = await fetch("/api/sheet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) return null;
    return (await res.json()) as SheetData;
  } catch {
    return null;
  }
}

function shortUrl(url: string): string {
  try {
    const id = url.match(/\/d\/([a-zA-Z0-9-_]+)/)?.[1];
    return id ? `…${id.slice(-8)}` : url.slice(0, 40);
  } catch {
    return url.slice(0, 40);
  }
}

export function MasterDataComposePanel({
  projectId,
  sheetUrls,
  sheetLabels = {},
  onComposed,
}: MasterDataComposePanelProps) {
  const [mode, setMode] = useState<"join" | "combine">("join");
  const [leftUrl, setLeftUrl] = useState(sheetUrls[0] ?? "");
  const [rightUrl, setRightUrl] = useState(sheetUrls[1] ?? sheetUrls[0] ?? "");
  const [leftPreview, setLeftPreview] = useState<SheetData | null>(null);
  const [rightPreview, setRightPreview] = useState<SheetData | null>(null);
  const [leftKey, setLeftKey] = useState("");
  const [rightKey, setRightKey] = useState("");
  const [joinType, setJoinType] = useState<JoinType>("left");
  const [outputColumns, setOutputColumns] = useState<string[]>([]);
  const [combineUrls, setCombineUrls] = useState<string[]>(sheetUrls);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = (url: string) => sheetLabels[url] ?? shortUrl(url);

  const joinPairs = useMemo(() => {
    if (!leftPreview || !rightPreview) return [];
    return suggestJoinColumnPairs(leftPreview, rightPreview);
  }, [leftPreview, rightPreview]);

  const outputColumnOptions = useMemo((): OutputColumnOption[] => {
    if (!leftPreview || !rightPreview) return [];
    const rightKeys = new Set(rightPreview.columns.map((c) => c.key));
    const byKey = new Map<string, OutputColumnOption>();

    for (const col of leftPreview.columns) {
      byKey.set(col.key, {
        key: col.key,
        label: col.label || col.key,
        side: rightKeys.has(col.key) ? "both" : "left",
        required: col.key === leftKey || col.key === rightKey,
      });
    }
    for (const col of rightPreview.columns) {
      const existing = byKey.get(col.key);
      if (existing) {
        existing.side = "both";
        existing.required = existing.required || col.key === leftKey || col.key === rightKey;
        continue;
      }
      byKey.set(col.key, {
        key: col.key,
        label: col.label || col.key,
        side: "right",
        required: col.key === rightKey || col.key === leftKey,
      });
    }

    return [...byKey.values()].sort((a, b) => {
      if (a.required !== b.required) return a.required ? -1 : 1;
      return a.label.localeCompare(b.label, "id");
    });
  }, [leftPreview, rightPreview, leftKey, rightKey]);

  const loadPreviews = useCallback(async () => {
    if (!leftUrl || !rightUrl) return;
    setLoadingPreview(true);
    const [left, right] = await Promise.all([
      fetchSheetPreview(leftUrl),
      fetchSheetPreview(rightUrl),
    ]);
    setLeftPreview(left);
    setRightPreview(right);
    setLoadingPreview(false);

    if (left && right) {
      const pairs = suggestJoinColumnPairs(left, right);
      if (pairs[0]) {
        setLeftKey(pairs[0].leftKey);
        setRightKey(pairs[0].rightKey);
      }
      const allKeys = [
        ...new Set([...left.columns.map((c) => c.key), ...right.columns.map((c) => c.key)]),
      ];
      setOutputColumns(allKeys);
    } else {
      setOutputColumns([]);
    }
  }, [leftUrl, rightUrl]);

  useEffect(() => {
    if (mode === "join" && leftUrl && rightUrl) {
      void loadPreviews();
    }
  }, [mode, leftUrl, rightUrl, loadPreviews]);

  useEffect(() => {
    setCombineUrls(sheetUrls);
  }, [sheetUrls]);

  useEffect(() => {
    if (!leftKey && !rightKey) return;
    setOutputColumns((prev) => {
      const next = new Set(prev);
      if (leftKey) next.add(leftKey);
      if (rightKey) next.add(rightKey);
      return [...next];
    });
  }, [leftKey, rightKey]);

  const toggleOutputColumn = (key: string, required?: boolean) => {
    if (required) return;
    setOutputColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const selectAllOutputColumns = () => {
    setOutputColumns(outputColumnOptions.map((o) => o.key));
  };

  const selectRequiredOutputColumns = () => {
    const keys = new Set<string>();
    if (leftKey) keys.add(leftKey);
    if (rightKey) keys.add(rightKey);
    setOutputColumns([...keys]);
  };

  const handleCompose = async () => {
    setError(null);
    setComposing(true);
    try {
      let input: ComposeMasterInput;
      if (mode === "combine") {
        if (combineUrls.length < 2) {
          throw new Error("Pilih minimal 2 sheet untuk combine");
        }
        input = { operation: "combine", urls: combineUrls, urlLabels: sheetLabels };
      } else {
        if (!leftUrl || !rightUrl || leftUrl === rightUrl) {
          throw new Error("Pilih dua sheet berbeda untuk join");
        }
        if (!leftKey || !rightKey) {
          throw new Error("Pilih kolom kunci join");
        }
        if (outputColumns.length === 0) {
          throw new Error("Pilih minimal satu kolom output");
        }
        const selected = new Set(outputColumns);
        if (leftKey) selected.add(leftKey);
        if (rightKey) selected.add(rightKey);
        input = {
          operation: "join",
          urls: [leftUrl, rightUrl],
          urlLabels: sheetLabels,
          join: {
            leftUrl,
            rightUrl,
            leftKey,
            rightKey,
            joinType,
            outputColumns: [...selected],
          },
        };
      }

      const result = await composeMasterTable(projectId, input);
      if (!result) throw new Error("Gagal menyimpan hasil ke master table");
      onComposed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menggabungkan");
    } finally {
      setComposing(false);
    }
  };

  if (sheetUrls.length < 2) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Tambahkan minimal <strong>2 Google Sheet</strong> di pengaturan project untuk join atau combine.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
      <div className="mb-3">
        <p className="text-xs font-semibold text-slate-800">Join data</p>
        <p className="text-[11px] text-slate-500">
          Gabungkan dua Google Sheet menjadi Master Data — alur sama dengan join tabel database.
        </p>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMode("join")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium",
            mode === "join"
              ? "bg-indigo-600 text-white"
              : "bg-white text-slate-600 ring-1 ring-slate-200"
          )}
        >
          <GitMerge className="h-3.5 w-3.5" />
          Join
        </button>
        <button
          type="button"
          onClick={() => setMode("combine")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium",
            mode === "combine"
              ? "bg-indigo-600 text-white"
              : "bg-white text-slate-600 ring-1 ring-slate-200"
          )}
        >
          <Layers className="h-3.5 w-3.5" />
          Combine (append baris)
        </button>
      </div>

      {mode === "join" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Sheet kiri
            <select
              value={leftUrl}
              onChange={(e) => setLeftUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"
            >
              {sheetUrls.map((url) => (
                <option key={`l-${url}`} value={url}>
                  {label(url)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Sheet kanan
            <select
              value={rightUrl}
              onChange={(e) => setRightUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"
            >
              {sheetUrls.map((url) => (
                <option key={`r-${url}`} value={url}>
                  {label(url)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Kolom kunci (kiri)
            <select
              value={leftKey}
              onChange={(e) => setLeftKey(e.target.value)}
              disabled={loadingPreview}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"
            >
              <option value="">— pilih —</option>
              {(leftPreview?.columns ?? []).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Kolom kunci (kanan)
            <select
              value={rightKey}
              onChange={(e) => setRightKey(e.target.value)}
              disabled={loadingPreview}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"
            >
              <option value="">— pilih —</option>
              {(rightPreview?.columns ?? []).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600 sm:col-span-2">
            Tipe join
            <select
              value={joinType}
              onChange={(e) => setJoinType(e.target.value as JoinType)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm"
            >
              {(Object.keys(JOIN_TYPE_LABELS) as JoinType[]).map((t) => (
                <option key={t} value={t}>
                  {JOIN_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
              {JOIN_TYPE_HELP[joinType]}
            </p>
          </label>
          <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5">
            <p className="text-[11px] font-semibold text-slate-700">
              Kolom <code className="rounded bg-white px-1 py-0.5 text-[10px]">_join_source</code> di hasil
            </p>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
              <li>
                <span className="font-medium text-emerald-700">joined</span> — kunci cocok; data kiri + kanan digabung
              </li>
              {(joinType === "left" || joinType === "full") && (
                <li>
                  <span className="font-medium text-amber-700">left_only</span> — ada di sheet kiri, tidak ada match di kanan
                </li>
              )}
              {(joinType === "right" || joinType === "full") && (
                <li>
                  <span className="font-medium text-sky-700">right_only</span> — ada di sheet kanan, tidak ada match di kiri
                </li>
              )}
              {joinType === "inner" && (
                <li className="text-slate-500">Inner join hanya menyimpan baris <span className="font-medium text-emerald-700">joined</span>.</li>
              )}
            </ul>
          </div>
          {joinPairs.length > 0 && (
            <div className="sm:col-span-2">
              <p className="mb-1 text-xs text-slate-500">Saran kolom:</p>
              <div className="flex flex-wrap gap-1.5">
                {joinPairs.slice(0, 6).map((p) => (
                  <button
                    key={`${p.leftKey}-${p.rightKey}`}
                    type="button"
                    onClick={() => {
                      setLeftKey(p.leftKey);
                      setRightKey(p.rightKey);
                    }}
                    className="rounded-md bg-white px-2 py-1 text-xs text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {outputColumnOptions.length > 0 && (
            <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Kolom output ke Master Data</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Kolom kunci join selalu ikut tersimpan.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllOutputColumns}
                    className="rounded-md bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-white"
                  >
                    Semua
                  </button>
                  <button
                    type="button"
                    onClick={selectRequiredOutputColumns}
                    className="rounded-md bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-white"
                  >
                    Hanya kunci
                  </button>
                  <span className="rounded-full bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700">
                    {outputColumns.length} dipilih · + _join_source
                  </span>
                </div>
              </div>
              <div className="grid max-h-48 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {outputColumnOptions.map((opt) => {
                  const checked = outputColumns.includes(opt.key) || Boolean(opt.required);
                  return (
                    <label
                      key={opt.key}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs",
                        opt.required ? "bg-indigo-50/70 text-indigo-900" : "text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={opt.required}
                        onChange={() => toggleOutputColumn(opt.key, opt.required)}
                      />
                      <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                      <span className="shrink-0 text-[10px] uppercase tracking-wide text-slate-400">
                        {opt.side === "both" ? "L+R" : opt.side === "left" ? "L" : "R"}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            Gabungkan baris dari beberapa sheet (kolom diselaraskan, sel kosong jika tidak ada).
          </p>
          {sheetUrls.map((url) => (
            <label key={url} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={combineUrls.includes(url)}
                onChange={(e) => {
                  setCombineUrls((prev) =>
                    e.target.checked ? [...prev, url] : prev.filter((u) => u !== url)
                  );
                }}
              />
              {label(url)}
            </label>
          ))}
        </div>
      )}

      {error && (
        <p className="mt-3 text-sm text-red-600">{error}</p>
      )}

      <button
        type="button"
        disabled={composing}
        onClick={() => void handleCompose()}
        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
      >
        {composing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {mode === "join" ? "Jalankan join → Master Data" : "Jalankan combine → Master Data"}
      </button>
      <p className="mt-2 text-xs text-slate-400">
        Hasil akan menggantikan isi master table saat ini.
      </p>
    </div>
  );
}
