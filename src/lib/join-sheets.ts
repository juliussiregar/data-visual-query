import { analyzeSheetData } from "./analyzer";
import type { SheetData } from "./types";

const JOIN_SOURCE = "_join_source";

/** Alias publik untuk meta kolom status join (joined / left_only / …). */
export const JOIN_SOURCE_COLUMN = JOIN_SOURCE;
export const JOIN_META_COLUMN_KEY = JOIN_SOURCE;

export type JoinType = "inner" | "left" | "right" | "full";

export interface JoinConfig {
  leftKey: string;
  rightKey: string;
  joinType?: JoinType;
  /** If set, only these columns (+ keys + `_join_source`) are kept in the result. */
  outputColumns?: string[];
}

const JOIN_KEY_CANDIDATES = [
  ["No_Fasilitas", "No_Fasilitas_Referensi"],
  ["no_fasilitas", "no_fasilitas_referensi"],
  ["ID", "ID_Referensi"],
  ["id", "id_referensi"],
];

export function suggestJoinColumnPairs(
  left: SheetData,
  right: SheetData
): Array<{ leftKey: string; rightKey: string; label: string }> {
  const pairs: Array<{ leftKey: string; rightKey: string; label: string }> = [];
  const seen = new Set<string>();

  const add = (leftKey: string, rightKey: string) => {
    const id = `${leftKey}::${rightKey}`;
    if (seen.has(id)) return;
    seen.add(id);
    pairs.push({ leftKey, rightKey, label: `${leftKey} = ${rightKey}` });
  };

  const suggested = suggestJoinConfig(left, right);
  if (suggested) add(suggested.leftKey, suggested.rightKey);

  const rightKeys = new Set(right.columns.map((c) => c.key));
  for (const col of left.columns) {
    if (rightKeys.has(col.key)) add(col.key, col.key);
  }

  return pairs;
}

export function suggestJoinConfig(left: SheetData, right: SheetData): JoinConfig | null {
  for (const [lk, rk] of JOIN_KEY_CANDIDATES) {
    const leftHas = left.columns.some((c) => c.key === lk);
    const rightHas = right.columns.some((c) => c.key === rk);
    if (leftHas && rightHas) return { leftKey: lk, rightKey: rk, joinType: "left" };
  }

  const leftKeys = new Set(left.columns.map((c) => c.key));
  for (const col of right.columns) {
    if (leftKeys.has(col.key) && /referensi|ref|fasilitas|id/i.test(col.key)) {
      return { leftKey: col.key, rightKey: col.key, joinType: "left" };
    }
  }
  return null;
}

export function joinSheetDataSets(
  left: SheetData,
  right: SheetData,
  config: JoinConfig
): SheetData {
  const { leftKey, rightKey, joinType = "left" } = config;
  const rightIndex = new Map<string, Record<string, string>[]>();

  for (const row of right.rows) {
    const key = (row[rightKey] ?? "").trim();
    if (!key) continue;
    const list = rightIndex.get(key) ?? [];
    list.push(row);
    rightIndex.set(key, list);
  }

  const allKeys = new Set<string>();
  for (const col of [...left.columns, ...right.columns]) allKeys.add(col.key);
  allKeys.add(JOIN_SOURCE);

  const mergedRows: Record<string, string>[] = [];
  const matchedRightKeys = new Set<string>();

  const includeLeftOnly = joinType === "left" || joinType === "full";
  const includeRightOnly = joinType === "right" || joinType === "full";
  const requireMatch = joinType === "inner" || joinType === "right";

  for (const leftRow of left.rows) {
    const key = (leftRow[leftKey] ?? "").trim();
    const matches = key ? rightIndex.get(key) : undefined;

    if (matches && matches.length > 0) {
      for (const rightRow of matches) {
        if (key) matchedRightKeys.add(key);
        mergedRows.push(mergeRows(leftRow, rightRow, allKeys, "joined"));
      }
    } else if (!requireMatch && includeLeftOnly) {
      mergedRows.push(mergeRows(leftRow, {}, allKeys, "left_only"));
    }
  }

  if (includeRightOnly) {
    for (const [key, rightRowsList] of rightIndex) {
      if (matchedRightKeys.has(key)) continue;
      for (const rightRow of rightRowsList) {
        mergedRows.push(mergeRows({}, rightRow, allKeys, "right_only"));
      }
    }
    // Baris kanan dengan kunci join kosong — hanya untuk right/full
    for (const rightRow of right.rows) {
      const key = (rightRow[rightKey] ?? "").trim();
      if (key) continue;
      mergedRows.push(mergeRows({}, rightRow, allKeys, "right_only"));
    }
  }

  const sourceUrls = `${left.sourceUrl} ⨝ ${right.sourceUrl}`;
  const fetchedAt = left.fetchedAt;
  const result = analyzeSheetData(mergedRows, sourceUrls, fetchedAt, {
    mergeMode: false,
    joinMode: true,
  });

  const joined: SheetData = {
    ...result,
    dataset: result.dataset
      ? {
          ...result.dataset,
          sourceType: "merged",
          name: "Joined dataset",
        }
      : undefined,
  };

  return projectJoinOutputColumns(joined, config.outputColumns, [leftKey, rightKey]);
}

/** Keep only selected output columns (+ join keys + `_join_source` + matching `__right` twins). */
export function projectJoinOutputColumns(
  data: SheetData,
  outputColumns: string[] | undefined,
  requiredKeys: string[]
): SheetData {
  if (!outputColumns?.length) return data;

  const keep = new Set<string>([JOIN_SOURCE, ...requiredKeys, ...outputColumns]);
  for (const col of data.columns) {
    if (!col.key.endsWith("__right")) continue;
    const base = col.key.slice(0, -"__right".length);
    if (keep.has(base) || keep.has(col.key)) keep.add(col.key);
  }

  const filteredRows = data.rows.map((row) => {
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      if (keep.has(key)) next[key] = value;
    }
    return next;
  });

  const projected = analyzeSheetData(filteredRows, data.sourceUrl, data.fetchedAt, {
    mergeMode: false,
    joinMode: true,
  });

  return {
    ...projected,
    dataset: projected.dataset
      ? {
          ...projected.dataset,
          sourceType: data.dataset?.sourceType ?? "merged",
          name: data.dataset?.name ?? "Joined dataset",
        }
      : data.dataset,
  };
}

function mergeRows(
  left: Record<string, string>,
  right: Record<string, string>,
  allKeys: Set<string>,
  source: string
): Record<string, string> {
  const row: Record<string, string> = { [JOIN_SOURCE]: source };
  for (const key of allKeys) {
    if (key === JOIN_SOURCE) continue;
    const lv = left[key];
    const rv = right[key];
    if (lv && rv && lv !== rv && !key.startsWith("_")) {
      row[key] = lv;
      row[`${key}__right`] = rv;
    } else {
      row[key] = lv ?? rv ?? "";
    }
  }
  return row;
}

export function computeFunnelMetrics(left: SheetData, right: SheetData, config: JoinConfig) {
  const rightStatuses = right.columns.find((c) => /status/i.test(c.key));
  if (!rightStatuses) return null;

  const statusKey = rightStatuses.key;
  const totalPengajuan = right.rows.length;
  const approved = right.rows.filter((r) =>
    /approved|disbursement|akad|setuju/i.test(r[statusKey] ?? "")
  ).length;
  const joined = joinSheetDataSets(left, right, config);
  const conversionRate = totalPengajuan > 0 ? (approved / totalPengajuan) * 100 : 0;

  return {
    totalPengajuan,
    approved,
    conversionRate,
    joinedRowCount: joined.rows.length,
    joinConfig: config,
  };
}

export function getJoinSourceColumn() {
  return JOIN_SOURCE;
}
