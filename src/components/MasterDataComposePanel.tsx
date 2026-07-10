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

interface MasterDataComposePanelProps {
  projectId: string;
  sheetUrls: string[];
  sheetLabels?: Record<string, string>;
  onComposed: () => void;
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
  const [combineUrls, setCombineUrls] = useState<string[]>(sheetUrls);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = (url: string) => sheetLabels[url] ?? shortUrl(url);

  const joinPairs = useMemo(() => {
    if (!leftPreview || !rightPreview) return [];
    return suggestJoinColumnPairs(leftPreview, rightPreview);
  }, [leftPreview, rightPreview]);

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
        input = {
          operation: "join",
          urls: [leftUrl, rightUrl],
          urlLabels: sheetLabels,
          join: { leftUrl, rightUrl, leftKey, rightKey, joinType },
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
          </label>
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
