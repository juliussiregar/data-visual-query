/**
 * Types for remake architecture (Fase 0+).
 * Kept separate from legacy types to avoid breaking existing imports.
 */

import type { DashboardLayout } from "./types";

export type ProjectMemberRole = "owner" | "co_owner" | "editor" | "viewer";

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectMemberRole;
  createdAt: string;
  updatedAt: string;
}

export type ConceptKind = "copy" | "calculate" | "bucket" | "concat" | "advanced";

export interface MasterColumnDef {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "category";
  source?: "manual" | "source" | "derived";
  formula?: string;
  /** Jenis konsep BI (lapisan transformasi) */
  conceptKind?: ConceptKind;
  /** Kolom ini muncul sebagai filter di overview dashboard */
  filterable?: boolean;
  /**
   * true = disembunyikan di UI tabel Master Data saja (data tetap tersimpan).
   * false/undefined = tampil di tabel.
   */
  hiddenInTable?: boolean;
}

export interface SheetSourceBinding {
  type: "google_sheet" | "database";
  url?: string;
  label?: string;
  connectionId?: string;
  relationAlias?: string;
}

export interface MasterTableRecipe {
  kind: "import" | "join" | "combine";
  config?: Record<string, unknown>;
}

export interface MasterTableSyncMeta {
  lastSyncedAt?: string;
  openConflictCount?: number;
  snapshots?: MasterTableSnapshot[];
}

export interface MasterTableSnapshot {
  id: string;
  label: string;
  createdAt: string;
  columns: MasterColumnDef[];
  rows: Record<string, string>[];
}

export interface MasterSyncConflict {
  id: string;
  masterTableId: string;
  rowKey: string;
  columnKey: string;
  sourceValue: string | null;
  manualValue: string | null;
  status: "open" | "resolved";
  resolvedValue: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface MasterTable {
  id: string;
  projectId: string;
  columns: MasterColumnDef[];
  rows: Record<string, string>[];
  sourceBindings: SheetSourceBinding[];
  recipe: MasterTableRecipe | null;
  syncMeta: MasterTableSyncMeta | null;
  createdAt: string;
  updatedAt: string;
}

export interface OverviewFilters {
  [columnKey: string]: string;
}

export interface ProjectOverview {
  id: string;
  projectId: string;
  name: string;
  sortOrder: number;
  layout: DashboardLayout | null;
  filters: OverviewFilters;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRemakeState {
  migrated: boolean;
  migratedAt: string | null;
  masterTable: MasterTable | null;
  overviews: ProjectOverview[];
  members: ProjectMember[];
}

/** New primary navigation views (remake) */
export type RemakeViewId =
  | "dashboard"
  | "master_data"
  | "example_charts"
  | "sources"
  | "audit";

/** Legacy views kept for URL compatibility during transition */
export type LegacyViewId =
  | "overview"
  | "charts"
  | "data"
  | "query"
  | "insights"
  | "columns"
  | "projects";

export type AppViewId = RemakeViewId | LegacyViewId;

export function normalizeAppView(view: AppViewId): RemakeViewId | LegacyViewId {
  if (view === "overview") return "dashboard";
  return view;
}

export function isRemakePrimaryView(view: AppViewId): view is RemakeViewId {
  return (
    view === "dashboard" ||
    view === "master_data" ||
    view === "example_charts" ||
    view === "sources" ||
    view === "audit"
  );
}
