import type { MasterColumnDef } from "./remake-types";
import { parseNumber } from "./format";

const REF_PATTERN = /\{([a-zA-Z_]\w*)\}/g;
const BUCKET_PATTERN = /^bucket:\{(\w+)\}:([\d.,]+)$/;
const DIRECT_REF_PATTERN = /^\{([a-zA-Z_]\w*)\}$/;

/** Normalisasi rumus: buang spasi berlebih dan prefix "=" seperti spreadsheet. */
export function normalizeFormula(raw: string): string {
  return raw.trim().replace(/^=/, "").trim();
}

export function extractFormulaRefs(formula: string): string[] {
  const refs: string[] = [];
  const normalized = normalizeFormula(formula);
  for (const match of normalized.matchAll(REF_PATTERN)) {
    const key = match[1];
    if (key && !refs.includes(key)) refs.push(key);
  }
  return refs;
}

export function inferDerivedType(
  formula: string,
  columns: MasterColumnDef[]
): MasterColumnDef["type"] {
  const normalized = normalizeFormula(formula);
  const refs = extractFormulaRefs(normalized);
  if (refs.length === 1 && normalized === `{${refs[0]}}`) {
    const source = columns.find((c) => c.key === refs[0]);
    if (source) return source.type;
  }
  return "text";
}

export function validateFormula(
  formula: string,
  columns: MasterColumnDef[]
): { ok: true; normalized: string } | { ok: false; message: string } {
  const normalized = normalizeFormula(formula);
  if (!normalized) {
    return { ok: false, message: "Rumus wajib diisi. Minimal referensi kolom, contoh: ={nominal}" };
  }
  const refs = extractFormulaRefs(normalized);
  if (refs.length === 0) {
    return {
      ok: false,
      message: "Rumus harus memakai referensi kolom dengan {nama_kolom}, contoh: ={nominal}",
    };
  }
  const known = new Set(columns.map((c) => c.key));
  const missing = refs.filter((key) => !known.has(key));
  if (missing.length > 0) {
    return { ok: false, message: `Kolom tidak ditemukan: ${missing.join(", ")}` };
  }
  return { ok: true, normalized };
}

function tokenizeExpression(input: string): string[] {
  const clean = input.replace(/\s+/g, "");
  const tokens: string[] = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i]!;
    if ("+-*/()".includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i + 1;
      while (j < clean.length && /[0-9.]/.test(clean[j]!)) j += 1;
      tokens.push(clean.slice(i, j));
      i = j;
      continue;
    }
    return [];
  }
  return tokens;
}

function evalNumericTokens(tokens: string[]): number | null {
  let index = 0;

  const parseFactor = (): number | null => {
    const token = tokens.at(index);
    if (!token) return null;
    if (token === "(") {
      index += 1;
      const inner = parseExpression();
      if (tokens.at(index) !== ")") return null;
      index += 1;
      return inner;
    }
    if (!/^[0-9.]+$/.test(token)) return null;
    index += 1;
    const n = Number(token);
    return Number.isFinite(n) ? n : null;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (tokens.at(index) === "*" || tokens.at(index) === "/") {
      const op = tokens.at(index);
      index += 1;
      const right = parseFactor();
      if (right === null) return null;
      if (op === "*") {
        left *= right;
      } else {
        left = right === 0 ? Number.NaN : left / right;
      }
    }
    return left;
  };

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (tokens.at(index) === "+" || tokens.at(index) === "-") {
      const op = tokens.at(index);
      index += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const result = parseExpression();
  if (result === null || index !== tokens.length) return null;
  return result;
}

function evalNumericFormula(formula: string, row: Record<string, string>): string {
  const expression = normalizeFormula(formula).replace(REF_PATTERN, (_, key: string) => {
    const n = parseNumber((row[key] ?? "").trim());
    return String(n ?? 0);
  });
  const tokens = tokenizeExpression(expression);
  if (tokens.length === 0) return "";
  const value = evalNumericTokens(tokens);
  if (value === null || !Number.isFinite(value)) return "";
  return String(Math.round(value * 10000) / 10000);
}

function evalTextFormula(formula: string, row: Record<string, string>): string {
  return normalizeFormula(formula).replace(REF_PATTERN, (_, key: string) => row[key] ?? "");
}

function evalBucketFormula(formula: string, row: Record<string, string>): string {
  const normalized = normalizeFormula(formula);
  const match = BUCKET_PATTERN.exec(normalized);
  if (!match) return "";
  const key = match[1]!;
  const thresholds = match[2]!
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  const n = parseNumber((row[key] ?? "").trim());
  if (n === null || thresholds.length === 0) return "";

  let prev = Number.NEGATIVE_INFINITY;
  for (const threshold of thresholds) {
    if (n <= threshold) {
      return prev === Number.NEGATIVE_INFINITY ? `<=${threshold}` : `${prev + 1}-${threshold}`;
    }
    prev = threshold;
  }
  return `>${thresholds.at(-1)}`;
}

function evalFormulaValue(
  formula: string,
  type: MasterColumnDef["type"],
  row: Record<string, string>
): string {
  const normalized = normalizeFormula(formula);
  // Formula copy langsung (contoh: {nama_kolom}) harus selalu menyalin nilai mentah.
  const directRef = DIRECT_REF_PATTERN.exec(normalized);
  if (directRef?.[1]) {
    return row[directRef[1]] ?? "";
  }
  if (normalized.startsWith("bucket:{")) {
    return evalBucketFormula(formula, row);
  }
  if (type === "number") {
    return evalNumericFormula(formula, row);
  }
  return evalTextFormula(formula, row);
}

export function buildDerivedColumn(
  _columns: MasterColumnDef[],
  rows: Record<string, string>[],
  newKey: string,
  newLabel: string,
  formula: string,
  type: MasterColumnDef["type"],
  options?: { filterable?: boolean; conceptKind?: MasterColumnDef["conceptKind"] }
): { column: MasterColumnDef; rows: Record<string, string>[] } {
  const col: MasterColumnDef = {
    key: newKey,
    label: newLabel,
    type,
    source: "derived",
    formula,
    conceptKind: options?.conceptKind,
    filterable: options?.filterable ?? true,
  };

  const nextRows = rows.map((row) => {
    const value = evalFormulaValue(formula, type, row);
    return { ...row, [newKey]: value };
  });

  return { column: col, rows: nextRows };
}

export function uniqueColumnKey(existing: Set<string>, preferred: string): string {
  let key = preferred;
  let i = 2;
  while (existing.has(key)) {
    key = `${preferred}_${i}`;
    i += 1;
  }
  return key;
}

export function recomputeDerivedColumns(
  columns: MasterColumnDef[],
  rows: Record<string, string>[]
): Record<string, string>[] {
  let nextRows = rows.map((r) => ({ ...r }));
  for (const col of columns) {
    if (col.source !== "derived" || !col.formula) continue;
    nextRows = buildDerivedColumn(
      columns,
      nextRows,
      col.key,
      col.label,
      col.formula,
      col.type
    ).rows;
  }
  return nextRows;
}
