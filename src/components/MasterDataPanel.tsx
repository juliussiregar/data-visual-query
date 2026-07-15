"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type {
  MasterColumnDef,
  MasterTable,
  MasterTableSnapshot,
  MasterTableSyncMeta,
} from "@/lib/remake-types";
import type { SheetData } from "@/lib/types";
import {
  isColumnVisibleInMasterTable,
  MASTER_ROW_ID,
} from "@/lib/master-table-import";
import { randomId } from "@/lib/random-id";
import {
  fetchMasterTable,
  importMasterTableFromSheet,
  saveMasterTable,
} from "@/lib/remake-storage";
import { MasterDataSourceBanner } from "./MasterDataSourceBanner";
import { MasterDataComposePanel } from "./MasterDataComposePanel";
import { ProjectTableRelationsEditor } from "./ProjectTableRelationsEditor";
import { detectSourcesKind, isDatabaseSourceUrl } from "@/lib/data-source-labels";
import { fetchDbConnections } from "@/lib/datasource-storage";
import type { DatabaseConnectionProfile } from "@/lib/types";
import type { TableRelation } from "@/lib/sql-query-types";
import { updateProject } from "@/lib/project-storage";
import { MasterDataLayersPanel } from "./MasterDataLayersPanel";
import { MasterDataColumnsPanel } from "./MasterDataColumnsPanel";
import { MasterConceptDialog } from "./MasterConceptDialog";
import {
  MasterDataConflictPanel,
  isConflictCell,
  conflictCellClassName,
} from "./MasterDataConflictPanel";
import {
  fetchMasterConflicts,
} from "@/lib/remake-storage";
import type { MasterSyncConflict, OverviewFilters } from "@/lib/remake-types";
import {
  applyOverviewFiltersToRows,
  countActiveFilters,
  pruneFiltersToFilterableColumns,
} from "@/lib/master-table-filters";
import {
  RefreshCw,
  Trash2,
  Download,
  Maximize2,
  Minimize2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  History,
  Undo2,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logAuditClient } from "@/lib/audit-log";
import { validateMasterCellValue } from "@/lib/master-table-validation";
import type { ConceptDefinition } from "@/lib/master-bi-concepts";
import { getColumnLayer, LAYER_META } from "@/lib/master-bi-layers";
import {
  buildDerivedColumn,
  uniqueColumnKey,
  validateFormula,
} from "@/lib/master-table-derived";

interface MasterDataPanelProps {
  projectId: string;
  projectName?: string;
  sheetUrls?: string[];
  sheetLabels?: Record<string, string>;
  sheetData?: SheetData | null;
  /** Tabel aktif project database (untuk join SQL → Master Data). */
  activeDbTables?: string[];
  activeDbConnectionId?: string | null;
  tableRelations?: TableRelation[];
  onTableRelationsChange?: (relations: TableRelation[]) => void;
  onMasterChange?: (master: MasterTable) => void;
  fullView?: boolean;
  onToggleFullView?: () => void;
}

interface MasterAuditItem {
  id: string;
  at: number;
  text: string;
}

export function MasterDataPanel({
  projectId,
  projectName,
  sheetUrls = [],
  sheetLabels = {},
  sheetData,
  activeDbTables = [],
  activeDbConnectionId = null,
  tableRelations: tableRelationsProp,
  onTableRelationsChange,
  onMasterChange,
  fullView = false,
  onToggleFullView,
}: MasterDataPanelProps) {
  const MIN_COL_WIDTH = 88;
  const MAX_COL_WIDTH = 600;
  const DEFAULT_COL_WIDTH = 160;
  const INDEX_COL_WIDTH = 44;
  const ACTIONS_COL_WIDTH = 44;
  const [columns, setColumns] = useState<MasterColumnDef[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [openConflictCount, setOpenConflictCount] = useState(0);
  const [conflicts, setConflicts] = useState<MasterSyncConflict[]>([]);
  const [search, setSearch] = useState("");
  const [columnFilters, setColumnFilters] = useState<OverviewFilters>({});
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [resizingColumn, setResizingColumn] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [auditTrail, setAuditTrail] = useState<MasterAuditItem[]>([]);
  const [syncMeta, setSyncMeta] = useState<MasterTableSyncMeta | null>(null);
  const [invalidCell, setInvalidCell] = useState<{ rowId: string; columnKey: string } | null>(null);
  const [actionDialogOpen, setActionDialogOpen] = useState(false);
  const [dbConnection, setDbConnection] = useState<DatabaseConnectionProfile | null>(null);
  const [tableRelations, setTableRelations] = useState<TableRelation[]>(tableRelationsProp ?? []);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipSave = useRef(false);
  const columnWidthsStorageKey = `master-col-widths:${projectId}`;
  const sortStorageKey = `master-sort:${projectId}`;

  useEffect(() => {
    setTableRelations(tableRelationsProp ?? []);
  }, [tableRelationsProp]);

  useEffect(() => {
    if (!activeDbConnectionId) {
      setDbConnection(null);
      return;
    }
    let cancelled = false;
    void fetchDbConnections().then((list) => {
      if (cancelled) return;
      setDbConnection(list.find((c) => c.id === activeDbConnectionId) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [activeDbConnectionId]);

  const googleSheetUrls = useMemo(
    () => sheetUrls.filter((url) => !isDatabaseSourceUrl(url)),
    [sheetUrls]
  );

  const dbTablesForJoin = useMemo(() => {
    if (activeDbTables.length > 0) return activeDbTables;
    // Ambil nama tabel dari hash URL postgres://…#table jika ada
    const fromUrls = sheetUrls
      .map((u) => u.split("#")[1]?.trim())
      .filter((t): t is string => Boolean(t));
    return [...new Set(fromUrls)];
  }, [activeDbTables, sheetUrls]);

  const isDatabaseProject =
    Boolean(activeDbConnectionId) ||
    detectSourcesKind(sheetUrls) === "database" ||
    sheetUrls.some(isDatabaseSourceUrl);

  const handleTableRelationsChange = useCallback(
    (next: TableRelation[]) => {
      setTableRelations(next);
      onTableRelationsChange?.(next);
      void updateProject(projectId, { tableRelations: next });
    },
    [onTableRelationsChange, projectId]
  );

  const applyMaster = useCallback(
    (master: MasterTable) => {
      skipSave.current = true;
      setColumns(
        master.columns.map((col) => ({
          ...col,
          filterable: col.filterable !== false,
        }))
      );
      setRows(master.rows);
      setSyncMeta(master.syncMeta ?? null);
      setLastSyncedAt(master.syncMeta?.lastSyncedAt ?? null);
      setOpenConflictCount(master.syncMeta?.openConflictCount ?? 0);
      setColumnFilters((prev) => pruneFiltersToFilterableColumns(prev, master.columns));
      onMasterChange?.(master);
    },
    [onMasterChange]
  );

  const persist = useCallback(
    async (nextColumns: MasterColumnDef[], nextRows: Record<string, string>[]) => {
      setSaving(true);
      setError(null);
      const saved = await saveMasterTable(projectId, {
        columns: nextColumns,
        rows: nextRows,
        syncMeta,
      });
      setSaving(false);
      if (!saved) {
        setError("Gagal menyimpan perubahan");
        return;
      }
      applyMaster(saved);
    },
    [projectId, applyMaster, syncMeta]
  );

  const scheduleSave = useCallback(
    (nextColumns: MasterColumnDef[], nextRows: Record<string, string>[]) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        void persist(nextColumns, nextRows);
      }, 600);
    },
    [persist]
  );

  const handleToggleColumnFilterable = useCallback(
    (columnKey: string, enabled: boolean) => {
      const nextColumns = columns.map((col) =>
        col.key === columnKey ? { ...col, filterable: enabled } : col
      );
      setColumns(nextColumns);
      if (!enabled) {
        setColumnFilters((prev) => {
          if (!(columnKey in prev)) return prev;
          const next = { ...prev };
          delete next[columnKey];
          return next;
        });
      }
      scheduleSave(nextColumns, rows);
    },
    [columns, rows, scheduleSave]
  );

  const handleToggleColumnHiddenInTable = useCallback(
    (columnKey: string, hidden: boolean) => {
      const nextColumns = columns.map((col) =>
        col.key === columnKey ? { ...col, hiddenInTable: hidden } : col
      );
      setColumns(nextColumns);
      scheduleSave(nextColumns, rows);
    },
    [columns, rows, scheduleSave]
  );

  const loadMaster = useCallback(async () => {
    setLoading(true);
    setError(null);
    const master = await fetchMasterTable(projectId);
    if (master) {
      applyMaster(master);
      const list = await fetchMasterConflicts(projectId, "open");
      setConflicts(list);
      setOpenConflictCount(list.length);
    }
    else setError("Master table tidak ditemukan");
    setLoading(false);
    return master;
  }, [projectId, applyMaster]);

  const handleImport = useCallback(
    async (replace: boolean) => {
      if (!sheetData?.rows.length) {
        setError("Tidak ada data sheet untuk diimpor. Muat sumber data dulu.");
        return;
      }
      setImporting(true);
      setError(null);
      const master = await importMasterTableFromSheet(projectId, sheetData, replace);
      setImporting(false);
      if (!master) {
        setError("Gagal impor dari sheet");
        return;
      }
      applyMaster(master);
    },
    [projectId, sheetData, applyMaster]
  );

  useEffect(() => {
    void loadMaster().then((master) => {
      if (
        master &&
        master.rows.length === 0 &&
        sheetData &&
        sheetData.rows.length > 0
      ) {
        void handleImport(false);
      }
    });
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    if (loading || columns.length === 0) return;
    scheduleSave(columns, rows);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [columns, rows, loading, scheduleSave]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(columnWidthsStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, number>;
      if (!parsed || typeof parsed !== "object") return;
      const sanitized: Record<string, number> = {};
      Object.entries(parsed).forEach(([key, value]) => {
        if (Number.isFinite(value)) {
          sanitized[key] = Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, Number(value)));
        }
      });
      setColumnWidths(sanitized);
    } catch {
      // ignore invalid local state
    }
  }, [columnWidthsStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(columnWidthsStorageKey, JSON.stringify(columnWidths));
    } catch {
      // ignore storage errors
    }
  }, [columnWidths, columnWidthsStorageKey]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(sortStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { sortBy?: string | null; sortDir?: "asc" | "desc" };
      if (parsed.sortBy && typeof parsed.sortBy === "string") {
        setSortBy(parsed.sortBy);
      }
      if (parsed.sortDir === "asc" || parsed.sortDir === "desc") {
        setSortDir(parsed.sortDir);
      }
    } catch {
      // ignore invalid local state
    }
  }, [sortStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(sortStorageKey, JSON.stringify({ sortBy, sortDir }));
    } catch {
      // ignore storage errors
    }
  }, [sortBy, sortDir, sortStorageKey]);

  const visibleColumns = useMemo(
    () => columns.filter(isColumnVisibleInMasterTable),
    [columns]
  );

  const businessColumnCount = useMemo(
    () => columns.filter((c) => c.key && !c.key.startsWith("_")).length,
    [columns]
  );

  const hasJoinSourceColumn = useMemo(
    () => columns.some((c) => c.key === "_join_source"),
    [columns]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let result = rows;
    if (q) {
      result = result.filter((row) =>
        visibleColumns.some((col) => (row[col.key] ?? "").toLowerCase().includes(q))
      );
    }
    return applyOverviewFiltersToRows(result, columnFilters);
  }, [rows, search, visibleColumns, columnFilters]);

  const activeFilterCount = countActiveFilters(columnFilters);
  const conceptCount = useMemo(
    () => columns.filter((col) => col.source === "derived").length,
    [columns]
  );
  const firstColumnKey = visibleColumns[0]?.key ?? null;

  let importButtonLabel = "Impor dari sheet";
  if (rows.length > 0) importButtonLabel = "Impor ulang dari sheet";
  if (importing) importButtonLabel = "Mengimpor…";

  const updateCell = (rowId: string, columnKey: string, value: string) => {
    const currentRow = rows.find((row) => row[MASTER_ROW_ID] === rowId);
    const before = currentRow?.[columnKey] ?? "";
    if (before === value) return;
    setRows((prev) =>
      prev.map((row) =>
        row[MASTER_ROW_ID] === rowId ? { ...row, [columnKey]: value } : row
      )
    );
    const colLabel = visibleColumns.find((col) => col.key === columnKey)?.label ?? columnKey;
    const text = `Edit sel ${colLabel}`;
    setAuditTrail((prev) => [{ id: randomId(), at: Date.now(), text }, ...prev].slice(0, 8));
    logAuditClient("layout_change", text, { column: columnKey });
  };

  const commitCell = (rowId: string, columnKey: string, rawValue: string) => {
    const column = columns.find((col) => col.key === columnKey);
    if (!column) return;
    const checked = validateMasterCellValue(column, rawValue);
    if (!checked.ok) {
      setError(checked.message);
      setInvalidCell({ rowId, columnKey });
      return;
    }
    setInvalidCell(null);
    if (checked.normalized !== rawValue) {
      updateCell(rowId, columnKey, checked.normalized);
    }
  };

  const deleteRow = (rowId: string) => {
    if (!confirm("Hapus baris ini?")) return;
    setRows((prev) => prev.filter((row) => row[MASTER_ROW_ID] !== rowId));
    const text = "Hapus baris master data";
    setAuditTrail((prev) => [{ id: randomId(), at: Date.now(), text }, ...prev].slice(0, 8));
    logAuditClient("layout_change", text, { projectId, rowId });
  };

  const deleteColumn = (key: string) => {
    if (!confirm(`Hapus kolom "${key}"?`)) return;
    setColumns((prev) => prev.filter((c) => c.key !== key));
    setColumnFilters((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setRows((prev) =>
      prev.map((row) => {
        const next = { ...row };
        delete next[key];
        return next;
      })
    );
    const text = `Hapus kolom ${key}`;
    setAuditTrail((prev) => [{ id: randomId(), at: Date.now(), text }, ...prev].slice(0, 8));
    logAuditClient("layout_change", text, { column: key });
  };

  const createSnapshot = () => {
    const label = prompt("Label snapshot:", `Snapshot ${new Date().toLocaleString("id-ID")}`);
    if (!label?.trim()) return;
    const snapshot: MasterTableSnapshot = {
      id: randomId(),
      label: label.trim(),
      createdAt: new Date().toISOString(),
      columns,
      rows,
    };
    setSyncMeta((prev) => ({
      lastSyncedAt: prev?.lastSyncedAt,
      openConflictCount: prev?.openConflictCount,
      snapshots: [snapshot, ...(prev?.snapshots ?? [])].slice(0, 10),
    }));
    logAuditClient("layout_change", `Snapshot dibuat: ${snapshot.label}`, { snapshotId: snapshot.id });
  };

  const rollbackLatestSnapshot = () => {
    const latest = syncMeta?.snapshots?.[0];
    if (!latest) {
      setError("Belum ada snapshot untuk rollback.");
      return;
    }
    if (!confirm(`Rollback ke snapshot "${latest.label}"?`)) return;
    skipSave.current = true;
    setColumns(latest.columns);
    setRows(latest.rows);
    setSyncMeta((prev) => ({
      lastSyncedAt: prev?.lastSyncedAt,
      openConflictCount: prev?.openConflictCount,
      snapshots: (prev?.snapshots ?? []).filter((s) => s.id !== latest.id),
    }));
    logAuditClient("layout_change", `Rollback snapshot: ${latest.label}`, { snapshotId: latest.id });
  };

  const addConcept = (concept: ConceptDefinition) => {
    const checked = validateFormula(concept.formula, columns);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    const existing = new Set(columns.map((c) => c.key));
    const finalLabel = concept.label.trim() || "konsep";
    const baseKey = finalLabel.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "") || "konsep";
    const newKey = uniqueColumnKey(existing, baseKey);
    const built = buildDerivedColumn(
      columns,
      rows,
      newKey,
      finalLabel,
      checked.normalized,
      concept.type,
      { conceptKind: concept.kind }
    );
    setColumns((prev) => {
      if (prev.length <= 1) return [...prev, built.column];
      const head = prev[0]!;
      const tail = prev.slice(1);
      // Taruh konsep baru dekat depan supaya langsung terlihat tanpa scroll jauh ke kanan.
      return [head, built.column, ...tail];
    });
    setRows(built.rows);
    const text = `Tambah konsep ${built.column.label}`;
    setAuditTrail((prev) => [{ id: randomId(), at: Date.now(), text }, ...prev].slice(0, 8));
    logAuditClient("layout_change", text, {
      formula: concept.formula,
      type: concept.type,
      kind: concept.kind,
    });
  };

  const displayRows = useMemo(() => {
    if (!sortBy || !visibleColumns.some((col) => col.key === sortBy)) return filteredRows;
    const list = [...filteredRows];
    list.sort((a, b) => {
      const av = (a[sortBy] ?? "").trim();
      const bv = (b[sortBy] ?? "").trim();
      const cmp = av.localeCompare(bv, "id", { numeric: true, sensitivity: "base" });
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [filteredRows, sortBy, sortDir]);

  const renderSortIcon = (columnKey: string) => {
    if (sortBy !== columnKey) return <ArrowUpDown className="h-3 w-3 shrink-0 text-slate-300" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 shrink-0 text-indigo-600" />
    ) : (
      <ArrowDown className="h-3 w-3 shrink-0 text-indigo-600" />
    );
  };

  const toggleSort = (columnKey: string) => {
    if (sortBy !== columnKey) {
      setSortBy(columnKey);
      setSortDir("asc");
      return;
    }
    if (sortDir === "asc") {
      setSortDir("desc");
      return;
    }
    setSortBy(null);
    setSortDir("asc");
  };

  const getColumnWidth = useCallback(
    (columnKey: string) => columnWidths[columnKey] ?? DEFAULT_COL_WIDTH,
    [columnWidths]
  );

  const tableWidth = useMemo(() => {
    const dataWidth = visibleColumns.reduce((sum, col) => sum + getColumnWidth(col.key), 0);
    return INDEX_COL_WIDTH + ACTIONS_COL_WIDTH + dataWidth;
  }, [visibleColumns, getColumnWidth]);

  const resetColumnWidth = (columnKey: string) => {
    setColumnWidths((prev) => {
      const next = { ...prev };
      delete next[columnKey];
      return next;
    });
  };

  const onResizePointerDown = useCallback(
    (columnKey: string, event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);

      const startX = event.clientX;
      const startWidth = getColumnWidth(columnKey);
      setResizingColumn(columnKey);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const onPointerMove = (ev: PointerEvent) => {
        if (!handle.hasPointerCapture(ev.pointerId)) return;
        const delta = ev.clientX - startX;
        const nextWidth = Math.max(
          MIN_COL_WIDTH,
          Math.min(MAX_COL_WIDTH, startWidth + delta)
        );
        setColumnWidths((prev) => ({ ...prev, [columnKey]: nextWidth }));
      };

      const endResize = (ev: PointerEvent) => {
        if (handle.hasPointerCapture(ev.pointerId)) {
          handle.releasePointerCapture(ev.pointerId);
        }
        handle.removeEventListener("pointermove", onPointerMove);
        handle.removeEventListener("pointerup", endResize);
        handle.removeEventListener("pointercancel", endResize);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        setResizingColumn(null);
      };

      handle.addEventListener("pointermove", onPointerMove);
      handle.addEventListener("pointerup", endResize);
      handle.addEventListener("pointercancel", endResize);
    },
    [getColumnWidth]
  );

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-slate-500">
        Memuat master data…
      </div>
    );
  }

  return (
    <div className="space-y-4 py-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Master Data</h2>
          <p className="text-sm text-slate-500">
            {projectName ? `${projectName} · ` : ""}
            {rows.length.toLocaleString("id-ID")} baris · {businessColumnCount} kolom
            {hasJoinSourceColumn ? " · + _join_source" : ""}
            {conceptCount > 0 && ` · ${conceptCount} konsep`}
            {lastSyncedAt && (
              <span className="text-slate-400">
                {" "}
                · terakhir impor {new Date(lastSyncedAt).toLocaleString("id-ID")}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saving && (
            <span className="text-xs text-indigo-600">Menyimpan…</span>
          )}
          <button
            type="button"
            disabled={importing || !sheetData?.rows.length}
            onClick={() => {
              if (rows.length > 0 && !confirm("Timpa semua data master dengan isi sheet saat ini?")) return;
              void handleImport(rows.length > 0);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {importButtonLabel}
          </button>
          <button
            type="button"
            onClick={() => void loadMaster()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={createSnapshot}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" />
            Snapshot
          </button>
          <button
            type="button"
            disabled={!syncMeta?.snapshots?.length}
            onClick={rollbackLatestSnapshot}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Rollback
          </button>
          {onToggleFullView && (
            <button
              type="button"
              onClick={onToggleFullView}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {fullView ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              {fullView ? "Exit full view" : "Full view"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {isDatabaseProject ? (
        dbTablesForJoin.length >= 2 ? (
          <div className="rounded-xl border border-violet-200 bg-violet-50/30 p-4">
            <ProjectTableRelationsEditor
              purpose="master"
              projectId={projectId}
              dbTables={dbTablesForJoin}
              relations={tableRelations}
              connection={dbConnection}
              onChange={handleTableRelationsChange}
              onMasterComposed={() => void loadMaster()}
            />
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-violet-200 bg-violet-50/40 px-4 py-3 text-xs text-violet-900/80">
            Project database butuh minimal <strong>2 tabel</strong> di sumber untuk join. Tambahkan
            tabel di pengaturan project, lalu kembali ke sini.
          </div>
        )
      ) : (
        googleSheetUrls.length >= 2 && (
          <MasterDataComposePanel
            projectId={projectId}
            sheetUrls={googleSheetUrls}
            sheetLabels={sheetLabels}
            onComposed={() => void loadMaster()}
          />
        )
      )}

      <MasterDataConflictPanel
        projectId={projectId}
        openCount={openConflictCount}
        onUpdated={() => void loadMaster()}
      />

      {visibleColumns.length > 0 && (
        <>
          <MasterDataSourceBanner
            rowCount={rows.length}
            columnCount={businessColumnCount}
            filteredPreviewCount={filteredRows.length}
          />
          {hasJoinSourceColumn && (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-[11px] text-slate-600 shadow-sm">
              <p className="font-semibold text-slate-800">
                Status join (<code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">_join_source</code>)
              </p>
              <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                <li>
                  <span className="font-medium text-emerald-700">joined</span> — kunci cocok, digabung
                </li>
                <li>
                  <span className="font-medium text-amber-700">left_only</span> — hanya sheet kiri (normal di left join)
                </li>
                <li>
                  <span className="font-medium text-sky-700">right_only</span> — hanya sheet kanan
                </li>
              </ul>
            </div>
          )}
          <MasterDataColumnsPanel
            columns={columns}
            onToggleColumnFilterable={handleToggleColumnFilterable}
            onToggleColumnHiddenInTable={handleToggleColumnHiddenInTable}
          />
          <MasterDataLayersPanel
            columns={columns}
            onDeleteConcept={deleteColumn}
            onAddConcept={() => setActionDialogOpen(true)}
          />
        </>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-6 py-10 text-center">
          <p className="text-sm text-slate-600">Master table masih kosong.</p>
          <p className="mt-1 text-xs text-slate-400">
            Muat Google Sheet di project ini, lalu klik &quot;Impor dari sheet&quot;.
          </p>
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              disabled={!sheetData?.rows.length}
              onClick={() => void handleImport(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Impor dari sheet
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari di master data…"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            />
            <button
              type="button"
              onClick={() => setActionDialogOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-medium text-violet-800 hover:bg-violet-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              + Konsep
            </button>
          </div>

          <p className="text-xs text-slate-500">
            Menampilkan {displayRows.length.toLocaleString("id-ID")} dari{" "}
            {rows.length.toLocaleString("id-ID")} baris
            {activeFilterCount > 0 && ` · ${activeFilterCount} filter aktif`}
            {sortBy && ` · urut ${sortDir === "asc" ? "A-Z" : "Z-A"}`}
            {syncMeta?.snapshots?.length ? ` · ${syncMeta.snapshots.length} snapshot` : ""}
          </p>

          {auditTrail.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2">
              <p className="mb-1 text-[11px] font-medium text-slate-600">Perubahan terbaru</p>
              <div className="space-y-0.5 text-[11px] text-slate-500">
                {auditTrail.slice(0, 4).map((item) => (
                  <p key={item.id}>
                    {new Date(item.at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · {item.text}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-sm">
            <table
              className="table-fixed text-left text-sm"
              style={{ width: Math.max(tableWidth, 720), minWidth: "100%" }}
            >
              <colgroup>
                <col style={{ width: INDEX_COL_WIDTH }} />
                {visibleColumns.map((col) => (
                  <col key={col.key} style={{ width: getColumnWidth(col.key) }} />
                ))}
                <col style={{ width: ACTIONS_COL_WIDTH }} />
              </colgroup>
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-slate-100 bg-slate-50/95 backdrop-blur-sm">
                  <th className="sticky left-0 z-30 bg-slate-50/95 px-2 py-2 text-xs font-medium text-slate-400">
                    #
                  </th>
                  {visibleColumns.map((col) => (
                    <th
                      key={col.key}
                      className={cn(
                        "group relative overflow-visible px-3 py-2 text-xs font-semibold text-slate-600",
                        firstColumnKey === col.key && "sticky left-[44px] z-20 bg-slate-50/95",
                        LAYER_META[getColumnLayer(col)].headerClass,
                        resizingColumn === col.key && "z-20"
                      )}
                    >
                      <div className="flex items-center gap-1 truncate pr-3">
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className="inline-flex items-center gap-1 truncate"
                          title="Urutkan kolom"
                        >
                        <span className="truncate">{col.label}</span>
                          {renderSortIcon(col.key)}
                        </button>
                        {(col.source === "manual" || col.source === "derived") && (
                          <button
                            type="button"
                            title="Hapus kolom"
                            onClick={() => deleteColumn(col.key)}
                            className="shrink-0 opacity-0 transition group-hover:opacity-100"
                          >
                            <Trash2 className="h-3 w-3 text-red-400" />
                          </button>
                        )}
                      </div>
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Resize kolom ${col.label}`}
                        title="Klik-tahan lalu geser untuk ubah lebar. Double click untuk reset."
                        onPointerDown={(e) => onResizePointerDown(col.key, e)}
                        onDoubleClick={() => resetColumnWidth(col.key)}
                        className={cn(
                          "absolute right-0 top-0 z-30 h-full w-3 cursor-col-resize touch-none select-none",
                          "bg-transparent transition-colors hover:bg-indigo-300/40",
                          resizingColumn === col.key && "bg-indigo-400/50"
                        )}
                      >
                        <span
                          aria-hidden
                          className="pointer-events-none absolute right-0 top-1/2 h-5 w-0.5 -translate-y-1/2 bg-slate-300 group-hover:bg-indigo-400"
                        />
                      </div>
                    </th>
                  ))}
                  <th className="bg-slate-50/95 px-2" />
                </tr>
              </thead>
              <tbody>
                {displayRows.map((row, index) => (
                  <tr
                    key={row[MASTER_ROW_ID] ?? index}
                    className="border-b border-slate-50 hover:bg-indigo-50/30"
                  >
                    <td className="sticky left-0 z-5 bg-white px-2 py-1 text-xs text-slate-400">{index + 1}</td>
                    {visibleColumns.map((col) => {
                      const rowId = row[MASTER_ROW_ID];
                      const conflict = isConflictCell(conflicts, rowId, col.key);
                      const readOnly = col.source === "derived" || col.source === "source" || !col.source;
                      return (
                      <td
                        key={col.key}
                        className={cn(
                          "overflow-hidden px-1 py-1",
                          firstColumnKey === col.key && "sticky left-[44px] z-4 bg-white"
                        )}
                      >
                        {readOnly ? (
                          <div
                            className={cn(
                              "w-full truncate rounded px-2 py-1.5 text-sm text-slate-800",
                              conflictCellClassName(conflict)
                            )}
                            title={row[col.key] ?? ""}
                          >
                            {row[col.key] ?? ""}
                          </div>
                        ) : (
                        <input
                          type="text"
                          value={row[col.key] ?? ""}
                          onChange={(e) =>
                            updateCell(rowId, col.key, e.target.value)
                          }
                          onBlur={(e) => commitCell(rowId, col.key, e.target.value)}
                          className={cn(
                            "w-full truncate rounded border border-transparent bg-transparent px-2 py-1.5 text-sm text-slate-800",
                            "hover:border-slate-200 focus:border-indigo-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100",
                            invalidCell?.rowId === rowId &&
                              invalidCell?.columnKey === col.key &&
                              "border-red-300 bg-red-50",
                            conflictCellClassName(conflict)
                          )}
                        />
                        )}
                      </td>
                    );})}
                    <td className="px-2 py-1">
                      <button
                        type="button"
                        title="Hapus baris"
                        onClick={() => deleteRow(row[MASTER_ROW_ID])}
                        className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-slate-400">
            Lapisan sumber (abu) dari spreadsheet · lapisan transformasi (ungu) dari konsep BI · autosave ke DB.
          </p>
          <p className="text-xs text-slate-400">
            Tip: klik-tahan garis kanan header kolom lalu geser untuk ubah lebar. Double click untuk reset.
          </p>
        </>
      )}
      <MasterConceptDialog
        open={actionDialogOpen}
        columns={columns}
        onClose={() => setActionDialogOpen(false)}
        onAddConcept={addConcept}
      />
    </div>
  );
}
