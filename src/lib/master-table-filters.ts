import type { MasterColumnDef, OverviewFilters } from "./remake-types";
import { isBusinessColumn } from "./master-bi-layers";
import { isSystemColumnKey } from "./master-table-import";

export function defaultFilterableForType(_type: MasterColumnDef["type"]): boolean {
  return true;
}

export function isFilterableMasterColumn(col: MasterColumnDef): boolean {
  // Kolom meta (_join_source, _row_id, …) bukan filter overview
  return col.filterable !== false && isBusinessColumn(col) && !isSystemColumnKey(col.key);
}

export function getFilterableColumns(columns: MasterColumnDef[]): MasterColumnDef[] {
  return columns.filter(isFilterableMasterColumn);
}

/** Drop filter values for columns that are no longer filterable. */
export function pruneFiltersToFilterableColumns(
  filters: OverviewFilters,
  columns: MasterColumnDef[]
): OverviewFilters {
  const allowed = new Set(getFilterableColumns(columns).map((c) => c.key));
  const next: OverviewFilters = {};
  for (const [key, value] of Object.entries(filters)) {
    if (allowed.has(key) && value?.trim()) next[key] = value;
  }
  return next;
}

export function applyOverviewFiltersToRows(
  rows: Record<string, string>[],
  filters: OverviewFilters
): Record<string, string>[] {
  const active = Object.entries(filters).filter(([, value]) => value?.trim());
  if (active.length === 0) return rows;
  return rows.filter((row) =>
    active.every(([key, value]) => (row[key] ?? "").trim() === value.trim())
  );
}

/** Subset filter yang kolomnya ada di dataset (hindari mengosongkan tabel tidak terkait). */
export function pickApplicableOverviewFilters(
  columns: { key: string }[],
  filters: OverviewFilters
): OverviewFilters {
  const keys = new Set(columns.map((c) => c.key));
  const next: OverviewFilters = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value?.trim() && keys.has(key)) next[key] = value.trim();
  }
  return next;
}

export function distinctValuesForColumn(
  rows: Record<string, string>[],
  columnKey: string,
  limit = 200
): string[] {
  const set = new Set<string>();
  for (const row of rows) {
    const value = (row[columnKey] ?? "").trim();
    if (value) set.add(value);
    if (set.size >= limit) break;
  }
  return [...set].sort((a, b) => a.localeCompare(b, "id"));
}

export function distinctValuesWithCascadingFilters(
  rows: Record<string, string>[],
  columnKey: string,
  filters: OverviewFilters,
  limit = 200
): string[] {
  const scoped = rows.filter((row) =>
    Object.entries(filters).every(([key, value]) => {
      if (!value?.trim()) return true;
      if (key === columnKey) return true;
      return (row[key] ?? "").trim() === value.trim();
    })
  );
  return distinctValuesForColumn(scoped, columnKey, limit);
}

export function countActiveFilters(filters: OverviewFilters): number {
  return Object.values(filters).filter((value) => value?.trim()).length;
}
