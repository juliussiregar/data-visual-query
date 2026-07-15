import type { ColumnMeta, ColumnType, SheetData } from "./types";
import type { MasterColumnDef, MasterTable, MasterTableRecipe } from "./remake-types";
import { analyzeSheetData } from "./analyzer";
import { randomId } from "./random-id";
import { defaultFilterableForType } from "./master-table-filters";

/** Internal row key — tidak ditampilkan sebagai kolom bisnis di UI. */
export const MASTER_ROW_ID = "_row_id";

/** Index baris di sheet sumber saat impor terakhir */
export const MASTER_SOURCE_INDEX = "_source_index";

const SYSTEM_COLUMN_KEYS = new Set([MASTER_ROW_ID, MASTER_SOURCE_INDEX]);

export function isSystemColumnKey(key: string): boolean {
  return SYSTEM_COLUMN_KEYS.has(key);
}

function mapColumnType(type: ColumnType): MasterColumnDef["type"] {
  if (type === "number" || type === "date" || type === "category") return type;
  return "text";
}

export function columnMetaToMasterDef(col: ColumnMeta): MasterColumnDef {
  const type = mapColumnType(col.type);
  return {
    key: col.key,
    label: col.label,
    type,
    source: "source",
    filterable: defaultFilterableForType(type),
  };
}

/** Pertahankan preferensi UI kolom (filter overview / tampil tabel) saat re-import by key. */
export function preserveColumnUiPrefs(
  incoming: MasterColumnDef[],
  existing: MasterColumnDef[]
): MasterColumnDef[] {
  if (existing.length === 0) return incoming;
  const prev = new Map(existing.map((col) => [col.key, col]));
  return incoming.map((col) => {
    const old = prev.get(col.key);
    if (!old) return col;
    return {
      ...col,
      filterable: old.filterable,
      hiddenInTable: old.hiddenInTable,
    };
  });
}

/** Kolom bisnis yang tampil di grid Master Data. */
export function isColumnVisibleInMasterTable(col: MasterColumnDef): boolean {
  return !isSystemColumnKey(col.key) && col.hiddenInTable !== true;
}

export function sheetDataToMasterImport(data: SheetData): {
  columns: MasterColumnDef[];
  rows: Record<string, string>[];
  recipe: MasterTableRecipe;
} {
  const columns = data.columns
    .filter((c) => !isSystemColumnKey(c.key))
    .map(columnMetaToMasterDef);

  const rows = data.rows.map((row, index) => {
    const out: Record<string, string> = {
      [MASTER_ROW_ID]: randomId(),
      [MASTER_SOURCE_INDEX]: String(index),
    };
    for (const col of columns) {
      out[col.key] = row[col.key] ?? "";
    }
    return out;
  });

  return {
    columns,
    rows,
    recipe: { kind: "import", config: { sourceType: data.dataset?.sourceType ?? "google_sheets" } },
  };
}

export function masterColumnsToColumnMeta(columns: MasterColumnDef[]): ColumnMeta[] {
  return columns
    .filter((c) => !isSystemColumnKey(c.key))
    .map((col) => ({
      key: col.key,
      label: col.label,
      type: col.type === "category" ? "category" : col.type,
      uniqueCount: 0,
      sampleValues: [],
      fillRate: 100,
      semanticRole: col.type === "number" ? "measure" : "dimension",
    }));
}

/** Konversi master table → SheetData untuk dashboard/widget (tanpa kolom sistem). */
export function masterTableToSheetData(
  master: MasterTable,
  sourceUrl = "master://local"
): SheetData {
  const businessColumns = master.columns.filter((c) => !isSystemColumnKey(c.key));
  const rows = master.rows.map((row) => {
    const out: Record<string, string> = {};
    for (const col of businessColumns) {
      out[col.key] = row[col.key] ?? "";
    }
    return out;
  });
  const data = analyzeSheetData(rows, sourceUrl, undefined, {
    displayName: "Master Data",
  });
  const masterByKey = new Map(businessColumns.map((col) => [col.key, col]));
  const columns = data.columns.map((col) => {
    const def = masterByKey.get(col.key);
    if (!def) return col;
    const mappedType =
      def.type === "number" || def.type === "date" || def.type === "category"
        ? def.type
        : col.type;
    return {
      ...col,
      label: def.label || col.label,
      type: mappedType,
    };
  });
  return { ...data, columns };
}

export function ensureRowIds(rows: Record<string, string>[]): Record<string, string>[] {
  return rows.map((row) =>
    row[MASTER_ROW_ID]?.trim()
      ? row
      : { ...row, [MASTER_ROW_ID]: randomId() }
  );
}

export function createEmptyRow(columnKeys: string[]): Record<string, string> {
  const row: Record<string, string> = { [MASTER_ROW_ID]: randomId() };
  for (const key of columnKeys) {
    if (!isSystemColumnKey(key)) row[key] = "";
  }
  return row;
}

export function createManualColumn(existingKeys: Set<string>, label: string): MasterColumnDef {
  const base = label
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "") || "kolom_baru";
  let key = base;
  let n = 2;
  while (existingKeys.has(key)) {
    key = `${base}_${n}`;
    n += 1;
  }
  return {
    key,
    label: label.trim() || key,
    type: "text",
    source: "manual",
    filterable: true,
  };
}
