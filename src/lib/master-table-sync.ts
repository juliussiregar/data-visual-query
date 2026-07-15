import type { MasterColumnDef } from "./remake-types";
import type { SheetData } from "./types";
import { randomId } from "./random-id";
import {
  columnMetaToMasterDef,
  isSystemColumnKey,
  MASTER_ROW_ID,
  MASTER_SOURCE_INDEX,
} from "./master-table-import";

export interface SyncConflictDraft {
  rowKey: string;
  columnKey: string;
  sourceValue: string;
  manualValue: string;
}

export interface ResyncPlan {
  columns: MasterColumnDef[];
  rows: Record<string, string>[];
  conflicts: SyncConflictDraft[];
  appendedRowCount: number;
  newColumnKeys: string[];
  missingSourceColumnKeys: string[];
}

function norm(value: string): string {
  return value.trim();
}

/** Gabungkan kolom sumber baru ke definisi master (pertahankan kolom manual). */
export function mergeSourceColumns(
  existing: MasterColumnDef[],
  sheetData: SheetData
): { columns: MasterColumnDef[]; newKeys: string[] } {
  const byKey = new Map(existing.map((c) => [c.key, c]));
  const newKeys: string[] = [];

  for (const col of sheetData.columns) {
    if (isSystemColumnKey(col.key)) continue;
    if (!byKey.has(col.key)) {
      const def = columnMetaToMasterDef(col);
      byKey.set(col.key, def);
      newKeys.push(col.key);
    }
  }

  return { columns: Array.from(byKey.values()), newKeys };
}

/**
 * Rencanakan re-sync: bandingkan master dengan sheet sumber.
 * Sel yang berbeda → konflik (nilai master dipertahankan sampai diselesaikan).
 */
export function planResyncFromSheet(
  columns: MasterColumnDef[],
  rows: Record<string, string>[],
  sheetData: SheetData
): ResyncPlan {
  const { columns: mergedColumns, newKeys } = mergeSourceColumns(columns, sheetData);
  // Hanya kolom asli spreadsheet yang wajib ada di sumber saat re-sync.
  // Kolom derived/konsep adalah transformasi internal, bukan kolom sumber.
  const sourceCols = mergedColumns.filter((c) => c.source === "source");
  const sourceColKeys = new Set(
    sheetData.columns.filter((c) => !isSystemColumnKey(c.key)).map((c) => c.key)
  );
  const missingSourceColumnKeys = sourceCols
    .map((c) => c.key)
    .filter((key) => !sourceColKeys.has(key));

  const conflicts: SyncConflictDraft[] = [];
  const nextRows: Record<string, string>[] = rows.map((row) => ({ ...row }));

  const rowsByIndex = new Map<number, Record<string, string>>();
  for (const row of nextRows) {
    const idx = Number.parseInt(row[MASTER_SOURCE_INDEX] ?? "", 10);
    if (!Number.isNaN(idx)) rowsByIndex.set(idx, row);
  }

  for (let i = 0; i < sheetData.rows.length; i += 1) {
    const sourceRow = sheetData.rows[i];
    const masterRow = rowsByIndex.get(i);

    if (!masterRow) {
      const newRow: Record<string, string> = {
        [MASTER_ROW_ID]: randomId(),
        [MASTER_SOURCE_INDEX]: String(i),
      };
      for (const col of mergedColumns) {
        if (isSystemColumnKey(col.key)) continue;
        newRow[col.key] = sourceColKeys.has(col.key) ? (sourceRow[col.key] ?? "") : "";
      }
      nextRows.push(newRow);
      rowsByIndex.set(i, newRow);
      continue;
    }

    for (const col of sourceCols) {
      if (!sourceColKeys.has(col.key)) continue;
      const sourceVal = norm(sourceRow[col.key] ?? "");
      const manualVal = norm(masterRow[col.key] ?? "");
      if (sourceVal !== manualVal) {
        conflicts.push({
          rowKey: masterRow[MASTER_ROW_ID],
          columnKey: col.key,
          sourceValue: sourceRow[col.key] ?? "",
          manualValue: masterRow[col.key] ?? "",
        });
      }
    }
  }

  const appendedRowCount = nextRows.length - rows.length;

  return {
    columns: mergedColumns,
    rows: nextRows,
    conflicts,
    appendedRowCount,
    newColumnKeys: newKeys,
    missingSourceColumnKeys,
  };
}

/** Terapkan resolusi konflik ke salinan baris master. */
export function applyConflictResolutions(
  rows: Record<string, string>[],
  resolutions: Array<{
    rowKey: string;
    columnKey: string;
    resolvedValue: string;
  }>
): Record<string, string>[] {
  const map = new Map(resolutions.map((r) => [`${r.rowKey}::${r.columnKey}`, r.resolvedValue]));
  return rows.map((row) => {
    const rowId = row[MASTER_ROW_ID];
    if (!rowId) return row;
    let changed = false;
    const next = { ...row };
    for (const [key, value] of map) {
      const [rk, ck] = key.split("::");
      if (rk === rowId && ck) {
        next[ck] = value;
        changed = true;
      }
    }
    return changed ? next : row;
  });
}
