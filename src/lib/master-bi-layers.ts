import type { MasterColumnDef } from "./remake-types";

export type MasterBiLayer = "source" | "transform";

/** Status hasil join (joined / left_only / …) — meta, bukan kolom bisnis. */
export const JOIN_META_COLUMN_KEY = "_join_source";

export function isBusinessColumn(col: MasterColumnDef): boolean {
  return Boolean(col.key && !col.key.startsWith("_"));
}

export function isJoinMetaColumn(col: Pick<MasterColumnDef, "key"> | string): boolean {
  const key = typeof col === "string" ? col : col.key;
  return key === JOIN_META_COLUMN_KEY;
}

export function getColumnLayer(col: MasterColumnDef): MasterBiLayer {
  if (col.source === "derived") return "transform";
  return "source";
}

export function groupColumnsByLayer(columns: MasterColumnDef[]): {
  source: MasterColumnDef[];
  transform: MasterColumnDef[];
  overviewReady: MasterColumnDef[];
} {
  const business = columns.filter(isBusinessColumn);
  return {
    source: business.filter((col) => getColumnLayer(col) === "source"),
    transform: business.filter((col) => getColumnLayer(col) === "transform"),
    overviewReady: business.filter((col) => Boolean(col.filterable)),
  };
}

export const LAYER_META: Record<
  MasterBiLayer,
  { label: string; description: string; badgeClass: string; headerClass: string }
> = {
  source: {
    label: "Sumber",
    description: "Kolom dari spreadsheet — read-only, di-sync otomatis",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    headerClass: "border-t-2 border-t-slate-300",
  },
  transform: {
    label: "Transformasi",
    description: "Konsep bisnis — dihitung otomatis dan langsung tersedia untuk overview",
    badgeClass: "bg-violet-100 text-violet-800 border-violet-200",
    headerClass: "border-t-2 border-t-violet-400",
  },
};
