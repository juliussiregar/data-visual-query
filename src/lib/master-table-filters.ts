import type { MasterColumnDef, OverviewFilters } from "./remake-types";
import { isSystemColumnKey } from "./master-table-import";

export function defaultFilterableForType(_type: MasterColumnDef["type"]): boolean {
  return true;
}

export function isFilterableMasterColumn(col: MasterColumnDef): boolean {
  return Boolean(col.filterable) && !isSystemColumnKey(col.key);
}

export function getFilterableColumns(columns: MasterColumnDef[]): MasterColumnDef[] {
  return columns.filter(isFilterableMasterColumn);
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
