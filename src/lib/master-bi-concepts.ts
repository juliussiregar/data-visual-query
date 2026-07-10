import type { MasterColumnDef, ConceptKind } from "./remake-types";
import { extractFormulaRefs, inferDerivedType, normalizeFormula } from "./master-table-derived";

export interface ConceptKindMeta {
  id: ConceptKind;
  label: string;
  description: string;
}

export const CONCEPT_KINDS: ConceptKindMeta[] = [
  {
    id: "copy",
    label: "Salin kolom",
    description: "Referensi langsung dari kolom sumber",
  },
  {
    id: "calculate",
    label: "Hitung",
    description: "Operasi matematika antar kolom atau angka",
  },
  {
    id: "bucket",
    label: "Kelompokkan",
    description: "Segmentasi angka menjadi kategori",
  },
  {
    id: "concat",
    label: "Gabung teks",
    description: "Sambung beberapa kolom menjadi satu",
  },
  {
    id: "advanced",
    label: "Rumus lanjutan",
    description: "Tulis rumus custom dengan referensi {kolom}",
  },
];

export type CalculateOperator = "+" | "-" | "*" | "/";

export interface ConceptDefinition {
  kind: ConceptKind;
  label: string;
  formula: string;
  type: MasterColumnDef["type"];
}

export function buildCopyFormula(sourceKey: string): string {
  return `{${sourceKey}}`;
}

export function buildCalculateFormula(
  leftKey: string,
  operator: CalculateOperator,
  rightKey: string,
  asPercent = false
): string {
  const base = `({${leftKey}}) ${operator} ({${rightKey}})`;
  return asPercent ? `(${base}) * 100` : base;
}

export function buildBucketFormula(sourceKey: string, thresholds: number[]): string {
  return `bucket:{${sourceKey}}:${thresholds.join(",")}`;
}

export function buildConcatFormula(keys: string[], separator = " "): string {
  return keys.map((key) => `{${key}}`).join(separator);
}

export function inferConceptKind(formula: string): ConceptKind {
  const normalized = normalizeFormula(formula);
  if (normalized.startsWith("bucket:{")) return "bucket";
  const refs = extractFormulaRefs(normalized);
  if (refs.length === 1 && normalized === `{${refs[0]}}`) return "copy";
  if (/[+\-*/()]/.test(normalized) && refs.length > 0) return "calculate";
  if (refs.length > 1 && !/[+\-*/()]/.test(normalized)) return "concat";
  return "advanced";
}

export function describeConcept(col: MasterColumnDef, columns: MasterColumnDef[]): string {
  if (!col.formula) return col.label;
  const kind = col.conceptKind ?? inferConceptKind(col.formula);
  const labelFor = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
  const normalized = normalizeFormula(col.formula);

  if (kind === "copy") {
    const refs = extractFormulaRefs(normalized);
    if (refs[0]) return `= ${labelFor(refs[0])}`;
  }

  if (kind === "bucket") {
    const match = normalized.match(/^bucket:\{(\w+)\}:([\d.,]+)$/);
    if (match) {
      const [, key, rawThresholds] = match;
      return `kelompokkan ${labelFor(key!)} (${rawThresholds!.replaceAll(",", ", ")})`;
    }
  }

  if (kind === "concat") {
    const refs = extractFormulaRefs(normalized);
    return refs.map((key: string) => labelFor(key)).join(" + ");
  }

  if (kind === "calculate") {
    return normalized
      .replace(/{(\w+)}/g, (_match: string, key: string) => labelFor(key))
      .replaceAll("*", "×")
      .replaceAll("/", "÷");
  }

  return normalized.replace(/{(\w+)}/g, (_match: string, key: string) => labelFor(key));
}

export function inferConceptType(
  kind: ConceptKind,
  formula: string,
  columns: MasterColumnDef[]
): MasterColumnDef["type"] {
  if (kind === "bucket") return "category";
  if (kind === "calculate") return "number";
  if (kind === "concat") return "text";
  if (kind === "copy") return inferDerivedType(formula, columns);
  return inferDerivedType(formula, columns);
}
