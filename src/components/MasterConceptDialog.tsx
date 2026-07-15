"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calculator,
  Copy,
  GitMerge,
  Layers,
  Sparkles,
  Code2,
} from "lucide-react";
import type { ConceptKind, MasterColumnDef } from "@/lib/remake-types";
import {
  CONCEPT_KINDS,
  buildBucketFormula,
  buildCalculateFormula,
  buildConcatFormula,
  buildCopyFormula,
  inferConceptType,
  type CalculateOperator,
  type ConceptDefinition,
} from "@/lib/master-bi-concepts";
import { validateFormula } from "@/lib/master-table-derived";
import { AppDialog } from "./AppDialog";
import { cn } from "@/lib/utils";

const KIND_ICONS: Record<ConceptKind, typeof Copy> = {
  copy: Copy,
  calculate: Calculator,
  bucket: Layers,
  concat: GitMerge,
  advanced: Code2,
};

interface MasterConceptDialogProps {
  open: boolean;
  columns: MasterColumnDef[];
  onClose: () => void;
  onAddConcept: (concept: ConceptDefinition) => void;
}

export function MasterConceptDialog({
  open,
  columns,
  onClose,
  onAddConcept,
}: MasterConceptDialogProps) {
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<ConceptKind>("copy");
  const [sourceKey, setSourceKey] = useState("");
  const [leftKey, setLeftKey] = useState("");
  const [rightKey, setRightKey] = useState("");
  const [operator, setOperator] = useState<CalculateOperator>("/");
  const [asPercent, setAsPercent] = useState(true);
  const [thresholds, setThresholds] = useState("12,24");
  const [concatKeys, setConcatKeys] = useState<string[]>([]);
  const [advancedFormula, setAdvancedFormula] = useState("");
  const [error, setError] = useState<string | null>(null);

  const businessColumns = useMemo(
    () => columns.filter((col) => col.key && !col.key.startsWith("_")),
    [columns]
  );

  const numericColumns = useMemo(
    () => businessColumns.filter((col) => col.type === "number"),
    [businessColumns]
  );
  const needsNumericColumns = kind === "calculate" || kind === "bucket";
  const hasNumericColumns = numericColumns.length > 0;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setLabel("");
    setKind("copy");
    setSourceKey(businessColumns[0]?.key ?? "");
    setLeftKey(numericColumns[0]?.key ?? "");
    setRightKey(numericColumns[1]?.key ?? numericColumns[0]?.key ?? "");
    setOperator("/");
    setAsPercent(true);
    setThresholds("12,24");
    setConcatKeys(businessColumns.slice(0, 2).map((col) => col.key));
    setAdvancedFormula("");
    setError(null);
  }, [open, businessColumns, numericColumns]);

  const previewFormula = useMemo(() => {
    if (kind === "copy" && sourceKey) return buildCopyFormula(sourceKey);
    if (kind === "calculate" && leftKey && rightKey) {
      return buildCalculateFormula(leftKey, operator, rightKey, asPercent);
    }
    if (kind === "bucket" && sourceKey) {
      const parsed = thresholds
        .split(",")
        .map((part) => Number(part.trim()))
        .filter((n) => Number.isFinite(n));
      if (parsed.length === 0) return "";
      return buildBucketFormula(sourceKey, parsed);
    }
    if (kind === "concat" && concatKeys.length > 0) {
      return buildConcatFormula(concatKeys);
    }
    if (kind === "advanced") return advancedFormula;
    return "";
  }, [
    kind,
    sourceKey,
    leftKey,
    rightKey,
    operator,
    asPercent,
    thresholds,
    concatKeys,
    advancedFormula,
  ]);

  const previewType = useMemo(
    () => (previewFormula ? inferConceptType(kind, previewFormula, columns) : "text"),
    [kind, previewFormula, columns]
  );

  const toggleConcatKey = (key: string) => {
    setConcatKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const submit = () => {
    if (kind === "calculate") {
      const numericKeySet = new Set(numericColumns.map((c) => c.key));
      if (!numericKeySet.has(leftKey) || !numericKeySet.has(rightKey)) {
        setError("Operasi hitung hanya boleh menggunakan kolom bertipe angka.");
        return;
      }
    }

    if (kind === "bucket") {
      const numericKeySet = new Set(numericColumns.map((c) => c.key));
      if (!numericKeySet.has(sourceKey)) {
        setError("Kelompokkan hanya boleh menggunakan kolom bertipe angka.");
        return;
      }
    }

    if (!label.trim()) {
      setError("Nama konsep wajib diisi.");
      return;
    }
    if (!previewFormula.trim()) {
      setError("Lengkapi konfigurasi konsep terlebih dahulu.");
      return;
    }
    const checked = validateFormula(previewFormula, columns);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    onAddConcept({
      kind,
      label: label.trim(),
      formula: checked.normalized,
      type: previewType,
    });
    onClose();
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title="+ Konsep"
      description="Buat konsep bisnis di lapisan transformasi. Hasilnya otomatis dihitung dari data sumber."
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="concept-label" className="text-xs font-medium text-slate-600">
            Nama konsep
          </label>
          <input
            id="concept-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Contoh: Utilization Rate"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-600">Jenis konsep</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CONCEPT_KINDS.map((item) => {
              const Icon = KIND_ICONS[item.id];
              const active = kind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setKind(item.id)}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left transition",
                    active
                      ? "border-violet-300 bg-violet-50 ring-2 ring-violet-100"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  )}
                >
                  <Icon className={cn("h-4 w-4", active ? "text-violet-600" : "text-slate-400")} />
                  <p className="mt-1 text-xs font-semibold text-slate-800">{item.label}</p>
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-500">{item.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-violet-100 bg-violet-50/40 p-3">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700">
            <Sparkles className="h-3.5 w-3.5" />
            Konfigurasi
          </p>

          {kind === "copy" && (
            <ColumnSelect
              id="concept-copy-source"
              label="Kolom sumber"
              value={sourceKey}
              options={businessColumns}
              onChange={setSourceKey}
            />
          )}

          {kind === "calculate" && (
            <div className="space-y-2">
              {numericColumns.length === 0 ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                  Belum ada kolom angka. Ubah tipe kolom sumber ke <code>number</code> dulu untuk
                  memakai operasi hitung.
                </p>
              ) : null}
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <ColumnSelect
                  id="concept-calc-left"
                  label="Kolom A"
                  value={leftKey}
                  options={numericColumns}
                  onChange={setLeftKey}
                />
                <select
                  value={operator}
                  onChange={(e) => setOperator(e.target.value as CalculateOperator)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm"
                  aria-label="Operator"
                >
                  <option value="+">+</option>
                  <option value="-">−</option>
                  <option value="*">×</option>
                  <option value="/">÷</option>
                </select>
                <ColumnSelect
                  id="concept-calc-right"
                  label="Kolom B"
                  value={rightKey}
                  options={numericColumns}
                  onChange={setRightKey}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={asPercent}
                  onChange={(e) => setAsPercent(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-violet-600"
                />
                <span>Tampilkan sebagai persentase (× 100)</span>
              </label>
            </div>
          )}

          {kind === "bucket" && (
            <div className="space-y-2">
              {numericColumns.length === 0 ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                  Belum ada kolom angka. Mode kelompokkan butuh kolom bertipe <code>number</code>.
                </p>
              ) : null}
              <ColumnSelect
                id="concept-bucket-source"
                label="Kolom angka"
                value={sourceKey}
                options={numericColumns}
                onChange={setSourceKey}
              />
              <div>
                <label htmlFor="concept-bucket-thresholds" className="text-xs font-medium text-slate-600">
                  Batas segment (pisahkan koma)
                </label>
                <input
                  id="concept-bucket-thresholds"
                  value={thresholds}
                  onChange={(e) => setThresholds(e.target.value)}
                  placeholder="12, 24"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  Contoh 12,24 → ≤12 · 13-24 · &gt;24
                </p>
              </div>
            </div>
          )}

          {kind === "concat" && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-600">Pilih kolom (urutan penting)</p>
              <div className="flex flex-wrap gap-1.5">
                {businessColumns.map((col) => {
                  const active = concatKeys.includes(col.key);
                  return (
                    <button
                      key={col.key}
                      type="button"
                      onClick={() => toggleConcatKey(col.key)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-xs",
                        active
                          ? "border-violet-300 bg-violet-100 text-violet-800"
                          : "border-slate-200 bg-white text-slate-600"
                      )}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {kind === "advanced" && (
            <div>
              <label htmlFor="concept-advanced-formula" className="text-xs font-medium text-slate-600">
                Rumus lanjutan
              </label>
              <textarea
                id="concept-advanced-formula"
                value={advancedFormula}
                onChange={(e) => setAdvancedFormula(e.target.value)}
                placeholder="=({plafond} - {outstanding}) / {plafond} * 100"
                className="mt-1 h-24 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-sm"
              />
            </div>
          )}

          {previewFormula ? (
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Preview</p>
              <p className="mt-1 text-sm font-medium text-slate-800">
                {label.trim() || "Konsep baru"} · {previewType}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-600">{previewFormula}</p>
            </div>
          ) : null}
        </div>

        {error ? <p className="text-xs text-red-600">{error}</p> : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!label.trim() || !previewFormula.trim() || (needsNumericColumns && !hasNumericColumns)}
            className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Tambah konsep
          </button>
        </div>
      </div>
    </AppDialog>
  );
}

function ColumnSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: MasterColumnDef[];
  onChange: (key: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-xs font-medium text-slate-600">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm"
      >
        {options.map((col) => (
          <option key={col.key} value={col.key}>
            {col.label}
          </option>
        ))}
      </select>
    </div>
  );
}
