"use client";

import { useMemo, useState, useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  RefreshCw,
  ExternalLink,
  Menu,
  X,
  PanelLeft,
  PanelLeftClose,
  LayoutGrid,
} from "lucide-react";
import type { SheetData, ViewId, DashboardLayout, DashboardAction, DataScope, WidgetProposal, WidgetProposalConfirmResult, WidgetProposalsConfirmResult } from "@/lib/types";
import { applyWidgetProposal, cloneLayout } from "@/lib/widget-proposal";
import { reanalyze, type Filters } from "@/lib/filters";
import { computeDataAlerts } from "@/lib/alerts";
import { pruneFiltersToFilterableColumns } from "@/lib/master-table-filters";
import { filterDbDatasets } from "@/lib/db-table-datasets";
import { parseSheetUrl } from "@/lib/sheets";
import {
  collectTriggeredThresholdWidgets,
  recordNewThresholdBreaches,
  thresholdBreachesToDataAlerts,
} from "@/lib/threshold-alerts";
import { findColumnKey, applyLayoutActions } from "@/lib/chat-actions";
import { DataViewPanel } from "./DataViewPanel";
import { ActiveFiltersBar } from "./ActiveFiltersBar";
import { FilterSheet } from "./FilterSheet";
import { useToast } from "./ToastProvider";
import { FloatingChatWidget } from "./FloatingChatWidget";
import { Sidebar } from "./Sidebar";
import { LoadingSkeleton } from "./LoadingSkeleton";
import { SheetManagerMenu } from "./SheetManagerMenu";
import { InsightsPanel } from "./InsightsPanel";
import { UserMenu } from "./UserMenu";
import { LoginPage } from "./LoginPage";
import { DataSourcePanel } from "./DataSourcePanel";
import { VisualQueryPanel, VisualQueryEmptyState } from "./VisualQueryPanel";
import { QueryEditorPanel } from "./QueryEditorPanel";
import {
  EMPTY_VISUAL_QUERY,
  applyVisualQuery,
  isVisualQueryActive,
  type VisualQuery,
} from "@/lib/visual-query";
import { AuditLogPanel } from "./AuditLogPanel";
import { JoinFunnelBanner } from "./JoinFunnelBanner";
import { AutoRefreshBar } from "./AutoRefreshBar";
import { MetricGlossaryPanel } from "./MetricGlossaryPanel";
import { ScheduledReportBar } from "./ScheduledReportBar";
import { truncateUrl } from "@/lib/sheet-storage";
import { sheetDataWithDerivedFields, validateNewDerivedField, type DerivedField } from "@/lib/derived-fields";
import { createQueryDashboardWidgets, type QueryDashboardAddMode } from "@/lib/query-widget";
import type { VisualSqlResult } from "@/lib/visual-sql";
import { OverviewDashboard } from "./OverviewDashboard";
import { ChartsGallery } from "./ChartsGallery";
import {
  createDefaultLayout,
  mergeLayoutWithData,
  stripLegacyStarterPack,
} from "@/lib/layout";
import { DataAlertsPanel } from "./DataAlertsPanel";
import {
  fetchRemoteLayout,
  getLayoutKey,
  syncLayoutKeyToUrl,
  copyDashboardShareUrl,
} from "@/lib/layout-storage";
import { useLayoutAutoSave, type LayoutSyncStatus } from "@/hooks/useLayoutAutoSave";
import { useOverviewLayoutAutoSave } from "@/hooks/useOverviewLayoutAutoSave";
import { rolePermissions } from "@/lib/auth";
import { useAuth } from "@/hooks/useAuth";
import { logAuditClient } from "@/lib/audit-log";
import {
  loadSavedMetrics,
  upsertSavedMetric,
  removeSavedMetric,
  mergeMetricDefinitions,
  type SavedMetric,
} from "@/lib/metrics-storage";
import { computeSavedMetricValues } from "@/lib/saved-metrics";
import type { JoinConfig } from "@/lib/join-sheets";
import {
  useAutoRefresh,
  loadAutoRefreshMinutes,
  saveAutoRefreshMinutes,
  type AutoRefreshInterval,
} from "@/hooks/useAutoRefresh";
import {
  buildCsvFromRows,
  downloadCsv,
  loadReportScheduleMinutes,
  saveReportScheduleMinutes,
  type ReportScheduleInterval,
} from "@/lib/report-schedule";
import { fetchDbConnections, connectionToApiPayload } from "@/lib/datasource-storage";
import { formatDatasetLabel, isRelationExecutable } from "@/lib/table-relations";
import { DbTableSelect } from "./DbTableSelect";
import { resolveProjectDbTables, resolveLoadedDbTableList, formatDbTableLabel } from "@/lib/db-table-datasets";
import type { Project } from "@/lib/project-types";
import {
  fetchProjects,
  fetchProject,
  getProjectFromUrl,
  syncProjectToUrl,
  updateProject,
} from "@/lib/project-storage";
import { getViewFromUrl, syncViewToUrl } from "@/lib/view-url";
import { clearWorkspaceLocalStorage } from "@/lib/workspace-storage";
import {
  clearLegacyLocalStorage,
  clearUserLocalStorage,
  setActiveUserId,
} from "@/lib/user-local-storage";
import {
  projectSourceType,
  projectHasSource,
} from "@/lib/project-source-probe";
import { AppDialog } from "./AppDialog";
import { ProjectSelector } from "./ProjectSelector";
import { ProjectCreateWizard } from "./ProjectCreateWizard";
import { ProjectSettingsDialogContent } from "./ProjectSettingsDialogContent";
import { WelcomeView } from "./WelcomeView";
import { ViewPageShell } from "./ViewPageShell";
import { MobileBottomNav } from "./MobileBottomNav";
import { flatNavItemsForRole, MOBILE_PRIMARY_VIEWS } from "@/lib/nav-config";
import {
  ensureProjectRemake,
  createProjectOverview,
  updateProjectOverviewClient,
  deleteProjectOverviewClient,
  importMasterTableFromSheet,
  resyncMasterTable,
} from "@/lib/remake-storage";
import { resolveOverviewDataSource } from "@/lib/master-overview-source";
import type { OverviewFilters, ProjectOverview, ProjectRemakeState } from "@/lib/remake-types";
import { getOverviewFromUrl, syncOverviewToUrl } from "@/lib/overview-url";
import { loadSidebarHidden, saveSidebarHidden } from "@/lib/sidebar-prefs";
import { MasterDataPanel } from "./MasterDataPanel";
import { ExampleChartsPlaceholder } from "./ExampleChartsPlaceholder";
import { OverviewFiltersBar } from "./OverviewFiltersBar";
import { SidebarOverviewNav } from "./SidebarOverviewNav";
import { CreateOverviewDialog } from "./CreateOverviewDialog";
import { OverviewGalleryPage } from "./OverviewGalleryPage";
import { cn } from "@/lib/utils";

interface FunnelMetrics {
  totalPengajuan: number;
  approved: number;
  conversionRate: number;
  joinedRowCount: number;
  joinConfig: JoinConfig;
}

export function DashboardApp() {
  const searchParams = useSearchParams();
  const initRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(null);
  const auth = useAuth();

  const [sheetData, setSheetData] = useState<SheetData | null>(null);
  const [dbDatasets, setDbDatasets] = useState<Record<string, SheetData> | null>(null);
  const [activeDbTables, setActiveDbTables] = useState<string[]>([]);
  const [selectedDataTable, setSelectedDataTable] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewId>(() => getViewFromUrl() ?? "dashboard");
  const [filters, setFilters] = useState<Filters>({});
  const [lastUrl, setLastUrl] = useState("");
  const [sheetUrls, setSheetUrls] = useState<string[]>([]);
  const [layout, setLayout] = useState<DashboardLayout | null>(null);
  const [syncStatus, setSyncStatus] = useState<LayoutSyncStatus>("synced");
  const [linkCopied, setLinkCopied] = useState(false);
  const [heroCollapsed, setHeroCollapsed] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [overviewBuilderOpen, setOverviewBuilderOpen] = useState(false);
  const [drillFilter, setDrillFilter] = useState<{ column: string; value: string } | null>(null);
  const [dataScope, setDataScope] = useState<DataScope | null>(null);
  const [savedMetrics, setSavedMetrics] = useState<SavedMetric[]>([]);
  const [funnelMetrics, setFunnelMetrics] = useState<FunnelMetrics | null>(null);
  const [autoRefreshMinutes, setAutoRefreshMinutes] = useState<AutoRefreshInterval>(0);
  const [reportScheduleMinutes, setReportScheduleMinutes] =
    useState<ReportScheduleInterval>(0);
  const [lastExportAt, setLastExportAt] = useState<Date | null>(null);
  const [visualQuery, setVisualQuery] = useState<VisualQuery>(EMPTY_VISUAL_QUERY);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [remakeState, setRemakeState] = useState<ProjectRemakeState | null>(null);
  const [activeOverviewId, setActiveOverviewId] = useState<string | null>(null);
  const [overviewFilters, setOverviewFilters] = useState<OverviewFilters>({});
  const [sidebarHidden, setSidebarHidden] = useState(() => loadSidebarHidden(false));
  const [masterDataFullView, setMasterDataFullView] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [createOverviewDialogOpen, setCreateOverviewDialogOpen] = useState(false);
  const [creatingOverview, setCreatingOverview] = useState(false);
  const [showSettingsDialog, setShowSettingsDialog] = useState(false);
  const [settingsProject, setSettingsProject] = useState<Project | null>(null);
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
  const [autoSyncRunning, setAutoSyncRunning] = useState(false);
  const [lastAutoSyncAt, setLastAutoSyncAt] = useState<string | null>(null);
  const [autoSyncConflict, setAutoSyncConflict] = useState<string | null>(null);
  const autoSyncLockRef = useRef(false);
  const activeProjectRef = useRef<Project | null>(null);
  activeProjectRef.current = activeProject;
  const layoutRef = useRef<DashboardLayout | null>(null);
  layoutRef.current = layout;
  const selectedDataTableRef = useRef("");
  selectedDataTableRef.current = selectedDataTable;
  const activeOverviewIdRef = useRef<string | null>(null);
  activeOverviewIdRef.current = activeOverviewId;
  const remakeStateRef = useRef<ProjectRemakeState | null>(null);
  remakeStateRef.current = remakeState;
  const overviewFiltersLoadedRef = useRef("{}");
  const flushSaveRef = useRef<(override?: DashboardLayout) => Promise<boolean>>(async () => false);

  const resolveLayoutForReload = useCallback(
    (project?: Project | null): DashboardLayout | null | undefined => {
      const remake = remakeStateRef.current;
      const ovId = activeOverviewIdRef.current;
      if (remake?.migrated && ovId) {
        const ov = remake.overviews.find((o) => o.id === ovId);
        if (ov) return ov.layout;
      }
      if (project) {
        if (project.layout) return project.layout;
        if (project.id === activeProjectRef.current?.id && layoutRef.current) {
          return layoutRef.current;
        }
        return null;
      }
      const current = activeProjectRef.current;
      if (!current) return undefined;
      if (layoutRef.current) return layoutRef.current;
      return current.layout ?? null;
    },
    []
  );

  const userRole = auth.user?.role ?? "analyst";
  const userId = auth.user?.id ?? "";
  const perms = rolePermissions(userRole);
  const { toast } = useToast();

  useEffect(() => {
    syncViewToUrl(activeView);
  }, [activeView]);

  useEffect(() => {
    if (activeView !== "master_data" && masterDataFullView) {
      setMasterDataFullView(false);
    }
  }, [activeView, masterDataFullView]);

  const resetDashboardState = useCallback(() => {
    setSheetData(null);
    setDbDatasets(null);
    setActiveDbTables([]);
    setSelectedDataTable("");
    setLoading(false);
    setError(null);
    setActiveView("dashboard");
    setFilters({});
    setLastUrl("");
    setSheetUrls([]);
    layoutRef.current = null;
    setLayout(null);
    setSyncStatus("synced");
    setLinkCopied(false);
    setHeroCollapsed(true);
    setOverviewBuilderOpen(false);
    setDrillFilter(null);
    setDataScope(null);
    setSavedMetrics([]);
    setFunnelMetrics(null);
    setVisualQuery(EMPTY_VISUAL_QUERY);
    setActiveProject(null);
    setRemakeState(null);
    setActiveOverviewId(null);
    setOverviewFilters({});
    overviewFiltersLoadedRef.current = "{}";
    setProjects([]);
    setLoadingMessage(null);
    syncProjectToUrl(null);
    syncOverviewToUrl(null);
    syncViewToUrl("dashboard");
  }, []);

  useEffect(() => {
    const nextUserId = auth.user?.id ?? null;
    if (nextUserId === prevUserIdRef.current) return;

    const previousUserId = prevUserIdRef.current;
    prevUserIdRef.current = nextUserId;

    if (previousUserId) {
      clearUserLocalStorage(previousUserId);
      clearLegacyLocalStorage();
      resetDashboardState();
      initRef.current = false;
    }

    if (nextUserId) {
      setActiveUserId(nextUserId);
      setAutoRefreshMinutes(loadAutoRefreshMinutes(nextUserId));
      setReportScheduleMinutes(loadReportScheduleMinutes(nextUserId));
    }
  }, [auth.user?.id, resetDashboardState]);

  useEffect(() => {
    if (activeView !== "dashboard" && activeView !== "overview") {
      setOverviewBuilderOpen(false);
    }
  }, [activeView]);


  const initLayout = useCallback(
    async (data: SheetData, urls: string[], projectLayout?: DashboardLayout | null) => {
      let base: DashboardLayout;
      if (projectLayout) {
        base = stripLegacyStarterPack(mergeLayoutWithData(projectLayout, data));
      } else if (projectLayout === null) {
        base = createDefaultLayout(urls);
      } else {
        const remote = await fetchRemoteLayout(urls);
        base = remote
          ? stripLegacyStarterPack(mergeLayoutWithData(remote, data))
          : createDefaultLayout(urls);
        if (remote) syncLayoutKeyToUrl(getLayoutKey(urls));
      }
      setLayout({ ...base, sheetUrls: urls });
    },
    []
  );

  const bootstrapRemake = useCallback(async (projectId: string) => {
    const state = await ensureProjectRemake(projectId);
    if (!state) return null;
    setRemakeState(state);
    const urlId = getOverviewFromUrl();
    const overview = urlId
      ? state.overviews.find((o) => o.id === urlId) ?? null
      : null;
    if (overview) {
      setActiveOverviewId(overview.id);
      syncOverviewToUrl(overview.id);
      setOverviewFilters(overview.filters ?? {});
      overviewFiltersLoadedRef.current = JSON.stringify(overview.filters ?? {});
    } else {
      setActiveOverviewId(null);
      syncOverviewToUrl(null);
      setOverviewFilters({});
      overviewFiltersLoadedRef.current = "{}";
    }
    return { state, overview };
  }, []);

  const syncMasterTableFromSheet = useCallback(async (projectId: string, data: SheetData) => {
    const state = remakeStateRef.current ?? (await ensureProjectRemake(projectId));
    if (!state?.migrated) return;
    if (state.masterTable && state.masterTable.rows.length > 0) {
      if (!remakeStateRef.current) setRemakeState(state);
      return;
    }
    const imported = await importMasterTableFromSheet(projectId, data, false);
    if (!imported) return;
    setRemakeState((prev) => ({
      ...(prev ?? state),
      masterTable: imported,
    }));
  }, []);

  const loadSheets = useCallback(
    async (
      urls: string[],
      merge = false,
      preserveScope = false,
      projectLayout?: DashboardLayout | null
    ) => {
      const unique = [...new Set(urls.filter(Boolean))];
      if (unique.length === 0) return;

      setLoading(true);
      setError(null);
      setLastUrl(unique[0]);
      setSheetUrls(unique);
      setActiveProject((prev) =>
        prev ? { ...prev, sheetUrls: unique, mergeMode: merge || unique.length > 1 } : prev
      );
      if (!preserveScope) {
        setFilters({});
        setDrillFilter(null);
        setVisualQuery(EMPTY_VISUAL_QUERY);
      }
      setFunnelMetrics(null);
      const scopeForApi = undefined;

      try {
        const res = await fetch("/api/sheet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            urls: unique,
            merge: merge || unique.length > 1,
            join: unique.length === 2 && !merge,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Gagal memuat data");

        setError(null);
        setSheetData(json);
        if (userId) setSavedMetrics(loadSavedMetrics(userId, unique));
        setFunnelMetrics(json.funnelMetrics ?? null);

        setDataScope(null);

        logAuditClient("sheet_load", `Loaded ${unique.length} sheet(s)`, { rows: json.rows?.length }, userRole);
        setHeroCollapsed(true);
        await initLayout(
          json,
          unique,
          projectLayout ?? resolveLayoutForReload(activeProjectRef.current)
        );

        const project = activeProjectRef.current;
        if (project?.id) {
          const mergeMode = merge || unique.length > 1;
          const saved = await updateProject(project.id, {
            sheetUrls: unique,
            mergeMode,
          });
          if (saved) {
            setActiveProject(saved);
            setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
          }
          if (json.rows?.length) {
            void syncMasterTableFromSheet(project.id, json);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Terjadi kesalahan");
      } finally {
        setLoading(false);
      }
    },
    [initLayout, userRole, userId, resolveLayoutForReload, syncMasterTableFromSheet]
  );

  const loadSheet = useCallback(
    (url: string) => loadSheets([url], false),
    [loadSheets]
  );

  const refreshProjects = useCallback(async () => {
    const list = await fetchProjects();
    setProjects(list);
    if (activeProjectRef.current) {
      const fresh = list.find((p) => p.id === activeProjectRef.current?.id);
      if (fresh) setActiveProject(fresh);
      else setActiveProject(null);
    }
    return list;
  }, []);

  const openProject = useCallback(
    (project: Project) => {
      setActiveProject(project);
      syncProjectToUrl(project.id);
      setSheetUrls(project.sheetUrls);
      if (project.sheetUrls[0]) setLastUrl(project.sheetUrls[0]);
      void bootstrapRemake(project.id);
    },
    [bootstrapRemake]
  );

  const loadProjectSheets = useCallback(
    async (project: Project) => {
      setActiveProject(project);
      syncProjectToUrl(project.id);
      setSheetUrls(project.sheetUrls);
      if (project.sheetUrls[0]) setLastUrl(project.sheetUrls[0]);

      const boot = await bootstrapRemake(project.id);
      if (project.sheetUrls.length > 0) {
        const layoutArg =
          boot?.state.migrated && boot.overview
            ? boot.overview.layout
            : resolveLayoutForReload(project);
        void loadSheets(project.sheetUrls, project.mergeMode, false, layoutArg);
      }
      setHeroCollapsed(true);
    },
    [loadSheets, bootstrapRemake, resolveLayoutForReload]
  );

  const handleNewProject = useCallback(() => {
    setShowCreateDialog(true);
  }, []);

  const handleResetWorkspace = useCallback(async () => {
    if (
      !confirm(
        "Reset semua data workspace?\n\nProject, sheet tersimpan, layout dashboard, dan koneksi DB akan dihapus. Akun login tetap ada."
      )
    ) {
      return;
    }

    const res = await fetch("/api/user/reset-workspace", { method: "POST" });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      alert(json.error ?? "Gagal mereset data");
      return;
    }

    clearWorkspaceLocalStorage(auth.user?.id);
    resetDashboardState();
    initRef.current = false;
    window.location.reload();
  }, [auth.user?.id, resetDashboardState]);

  const handleSwitchSheet = useCallback(
    (url: string) => loadSheets([url], false),
    [loadSheets]
  );

  const handleAddSheetToMerge = useCallback(
    (url: string) => {
      const trimmed = url.trim();
      if (!trimmed) return;
      if (sheetUrls.some((u) => u.trim() === trimmed)) {
        toast("Sheet ini sudah ada di daftar", "info");
        return;
      }
      // Same spreadsheet + same gid (or both missing gid) would collapse to one source
      const nextParsed = parseSheetUrl(trimmed);
      if (nextParsed) {
        const clash = sheetUrls.find((u) => {
          const p = parseSheetUrl(u);
          return (
            p &&
            p.spreadsheetId === nextParsed.spreadsheetId &&
            p.gid === nextParsed.gid
          );
        });
        if (clash) {
          toast(
            "Tab yang sama sudah dipakai. Buka tab lain di Google Sheets lalu salin URL address bar (harus ada ?gid=… berbeda).",
            "error"
          );
          return;
        }
      }
      const next = [...sheetUrls, trimmed];
      void loadSheets(next, true);
    },
    [sheetUrls, loadSheets, toast]
  );

  const handleRemoveSheetFromMerge = useCallback(
    (url: string) => {
      const next = sheetUrls.filter((u) => u !== url);
      if (!next.length) return;
      void loadSheets(next, next.length > 1 && (layout?.mergeMode ?? true));
    },
    [sheetUrls, layout?.mergeMode, loadSheets]
  );

  const handleToggleMergeMode = useCallback(
    (enabled: boolean) => {
      setLayout((prev) =>
        prev ? { ...prev, mergeMode: enabled, updatedAt: new Date().toISOString() } : prev
      );
      if (sheetUrls.length > 1) void loadSheets(sheetUrls, enabled);
    },
    [sheetUrls, loadSheets]
  );

  const handleReloadMerged = useCallback(
    () => void loadSheets(sheetUrls, layout?.mergeMode ?? sheetUrls.length > 1),
    [sheetUrls, layout?.mergeMode, loadSheets]
  );

  const joinModeActive = Boolean((sheetData as { joinMode?: boolean } | null)?.joinMode);

  const fetchDatabaseProjectData = useCallback(async (project: Project) => {
    const connections = await fetchDbConnections();
    const conn = connections.find((c) => c.id === project.activeDbConnectionId);
    if (!conn) {
      throw new Error("Koneksi database tidak ditemukan. Tambahkan di tab Sumber.");
    }
    const tables = resolveProjectDbTables(project);
    const payload = connectionToApiPayload(conn);
    const endpoint =
      tables.length === 1 ? "/api/datasource/load" : "/api/datasource/load-tables";
    const body =
      tables.length === 1
        ? {
            ...payload,
            connectionName: conn.name,
            table: tables[0],
          }
        : {
            ...payload,
            connectionName: conn.name,
            tables,
          };
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(body),
    });
    const loaded = await res.json();
    if (!res.ok) throw new Error(loaded.error || "Gagal memuat tabel");

    if (!loaded.tables?.length && tables.length > 0) {
      loaded.tables = tables;
      loaded.primaryTable = tables[0];
    }

    const relations = (project.tableRelations ?? []).filter(isRelationExecutable);
    if (relations.length > 0) {
      const joinRes = await fetch("/api/datasource/load-joins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          ...payload,
          connectionName: conn.name,
          relations,
        }),
      });
      const joinLoaded = await joinRes.json();
      if (!joinRes.ok) throw new Error(joinLoaded.error || "Gagal memuat join");
      loaded.datasets = { ...(loaded.datasets ?? {}), ...(joinLoaded.datasets ?? {}) };
      const joinAliases = (joinLoaded.relations as string[]) ?? [];
      loaded.tables = [...(loaded.tables ?? tables), ...joinAliases];
      loaded.sheetUrls = [...(loaded.sheetUrls ?? []), ...(joinLoaded.sourceUrls ?? [])];
    }

    return loaded as SheetData & {
      sheetUrls?: string[];
      datasets?: Record<string, SheetData>;
      tables?: string[];
      primaryTable?: string;
    };
  }, []);

  const loadFromDatabase = useCallback(
    async (
      data: SheetData & {
        sheetUrls?: string[];
        datasets?: Record<string, SheetData>;
        tables?: string[];
        primaryTable?: string;
      },
      projectLayout?: DashboardLayout | null,
      options?: { refresh?: boolean; preferredTable?: string | null }
    ) => {
      const isRefresh = options?.refresh ?? false;
      const preferredTable = options?.preferredTable?.trim() || null;
      setLoading(true);
      setError(null);
      const urls =
        data.sheetUrls ??
        (data.dataset?.sourceUrl ? [data.dataset.sourceUrl] : ["postgresql://loaded"]);
      const projectTables = resolveProjectDbTables(activeProjectRef.current ?? {});
      const tableList = resolveLoadedDbTableList(data, projectTables);
      const datasets = data.datasets ?? null;
      setLastUrl(urls[0]);
      setSheetUrls(urls);
      setDbDatasets(datasets);
      setActiveDbTables(tableList);
      const keepTable = selectedDataTableRef.current;
      const defaultTable =
        (preferredTable && tableList.includes(preferredTable) ? preferredTable : null) ??
        (data.primaryTable && tableList.includes(data.primaryTable) ? data.primaryTable : null) ??
        tableList[0] ??
        "";
      if (isRefresh && keepTable && tableList.includes(keepTable)) {
        setSelectedDataTable(keepTable);
      } else {
        setSelectedDataTable(defaultTable);
      }
      if (!isRefresh) {
        setFilters({});
        setDrillFilter(null);
        setVisualQuery(EMPTY_VISUAL_QUERY);
        setFunnelMetrics(null);
        setDataScope(null);
      }

      try {
        setSheetData(data);
        if (!isRefresh) {
          setSavedMetrics([]);
          setFunnelMetrics(null);
        }
        logAuditClient(
          "sheet_load",
          `DB: ${data.dataset?.name ?? "PostgreSQL"}`,
          { rows: data.rows?.length },
          userRole
        );
        if (!isRefresh) {
          setActiveView("dashboard");
          setHeroCollapsed(true);
        }
        await initLayout(data, urls, projectLayout ?? resolveLayoutForReload(activeProjectRef.current));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Terjadi kesalahan");
      } finally {
        setLoading(false);
      }
    },
    [initLayout, userRole, resolveLayoutForReload]
  );

  const loadProject = useCallback(
    async (project: Project) => {
      openProject(project);
      if (project.sheetUrls.length > 0) {
        loadProjectSheets(project);
        return;
      }

      if (project.activeDbConnectionId && resolveProjectDbTables(project).length > 0) {
        setError(null);
        try {
          const loaded = await fetchDatabaseProjectData(project);
          await loadFromDatabase(loaded, resolveLayoutForReload(project), {
            preferredTable: project.activeDbTable,
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : "Gagal memuat database");
          setActiveView("dashboard");
        }
        return;
      }

      setActiveView("dashboard");
    },
    [loadProjectSheets, loadFromDatabase, openProject, resolveLayoutForReload, fetchDatabaseProjectData]
  );

  const handleSelectProject = useCallback(
    (project: Project) => {
      setSheetData(null);
      setDbDatasets(null);
      setActiveDbTables([]);
      setSelectedDataTable("");
      layoutRef.current = null;
      setLayout(null);
      setFilters({});
      setOverviewFilters({});
      setActiveOverviewId(null);
      setError(null);
      openProject(project);
      setActiveView("dashboard");
      if (projectHasSource(project)) {
        setLoadingMessage("Memuat data…");
        void loadProject(project).finally(() => setLoadingMessage(null));
      }
    },
    [openProject, loadProject]
  );

  const handleEditProject = useCallback(
    (project: Project) => {
      if (project.id !== activeProject?.id) {
        handleSelectProject(project);
      }
      setSettingsProject(project);
      setShowSettingsDialog(true);
    },
    [activeProject?.id, handleSelectProject]
  );

  const handleOpenProjectSettings = useCallback(() => {
    setSettingsProject(activeProject);
    setShowSettingsDialog(true);
  }, [activeProject]);

  const handleLoadActiveProject = useCallback(() => {
    if (!activeProject) return;
    void loadProject(activeProject);
  }, [activeProject, loadProject]);

  const handleProjectCreated = useCallback(
    (project: Project) => {
      setProjects((prev) => [project, ...prev]);
      setSheetData(null);
      setDbDatasets(null);
      setActiveDbTables([]);
      setSelectedDataTable("");
      layoutRef.current = null;
      setLayout(null);
      setFilters({});
      setError(null);
      setActiveProject(project);
      syncProjectToUrl(project.id);
      setShowCreateDialog(false);
      setActiveView("dashboard");
      setLoadingMessage("Memuat data…");
      void loadProject(project).finally(() => setLoadingMessage(null));
      void refreshProjects();
    },
    [loadProject, refreshProjects]
  );

  const handleProjectDeleted = useCallback(
    (projectId: string) => {
      setShowSettingsDialog(false);
      setSettingsProject(null);
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);

      if (activeProject?.id !== projectId) return;

      const next = remaining[0] ?? null;
      setActiveProject(next);
      setSheetData(null);
      setDbDatasets(null);
      setActiveDbTables([]);
      setSelectedDataTable("");
      layoutRef.current = null;
      setLayout(null);
      setFilters({});
      setError(null);

      if (next) {
        syncProjectToUrl(next.id);
        setLoadingMessage("Memuat data…");
        void loadProject(next).finally(() => setLoadingMessage(null));
      } else {
        syncProjectToUrl(null);
        setActiveView("dashboard");
      }
    },
    [activeProject?.id, loadProject, projects]
  );

  const reloadProjectData = useCallback(
    async (project: Project, successMessage?: string) => {
      setSheetData(null);
      setDbDatasets(null);
      setActiveDbTables([]);
      setSelectedDataTable("");
      layoutRef.current = null;
      setLayout(null);
      setFilters({});
      setError(null);
      openProject(project);

      if (!projectHasSource(project)) return;

      setLoadingMessage("Memuat data…");
      try {
        if (project.sheetUrls.length > 0) {
          await loadSheets(
            project.sheetUrls,
            project.mergeMode,
            false,
            resolveLayoutForReload(project)
          );
        } else if (
          project.activeDbConnectionId &&
          resolveProjectDbTables(project).length > 0
        ) {
          const loaded = await fetchDatabaseProjectData(project);
          await loadFromDatabase(loaded, resolveLayoutForReload(project), {
            preferredTable: project.activeDbTable,
          });
        }
        if (successMessage) toast(successMessage);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Gagal memuat data";
        setError(message);
        toast(
          successMessage
            ? "Pengaturan disimpan, tetapi gagal memuat data"
            : "Gagal memuat data",
          "error"
        );
      } finally {
        setLoadingMessage(null);
      }
    },
    [
      fetchDatabaseProjectData,
      loadFromDatabase,
      loadSheets,
      openProject,
      resolveLayoutForReload,
      toast,
    ]
  );

  const handleProjectSettingsSaved = useCallback(
    async (project: Project) => {
      setActiveProject(project);
      setProjects((prev) => prev.map((x) => (x.id === project.id ? project : x)));
      setShowSettingsDialog(false);

      if (!projectHasSource(project)) {
        toast("Pengaturan project disimpan");
        return;
      }

      await reloadProjectData(project, "Pengaturan disimpan & data dimuat ulang");
    },
    [reloadProjectData, toast]
  );

  const handleProjectReload = useCallback(
    async (project: Project) => {
      setShowSettingsDialog(false);
      await reloadProjectData(project, "Data dimuat ulang");
    },
    [reloadProjectData]
  );

  const remakeEnabled = Boolean(remakeState?.migrated && activeProject?.id);
  const useRemakeOverview = Boolean(remakeEnabled && activeOverviewId);

  useEffect(() => {
    if (!activeProject?.id || !remakeEnabled || overviewBuilderOpen) {
      setAutoSyncRunning(false);
      setAutoSyncConflict(null);
      return;
    }
    // Sheet & DB: re-sync mengikuti recipe (import / join / combine)
    const timer = setInterval(() => {
      if (autoSyncLockRef.current) return;
      autoSyncLockRef.current = true;
      setAutoSyncRunning(true);
      void resyncMasterTable(activeProject.id)
        .then((result) => {
          setLastAutoSyncAt(new Date().toISOString());
          setAutoSyncConflict(null);
          setRemakeState((prev) =>
            prev
              ? {
                  ...prev,
                  masterTable: result.masterTable,
                }
              : prev
          );
        })
        .catch((err) => {
          const message = err instanceof Error ? err.message : "Auto-sync gagal";
          if (message.includes("Schema conflict")) {
            setError(message);
            setAutoSyncConflict(message);
          }
        })
        .finally(() => {
          autoSyncLockRef.current = false;
          setAutoSyncRunning(false);
        });
    }, 10_000);
    return () => clearInterval(timer);
  }, [activeProject, remakeEnabled, overviewBuilderOpen]);

  const { flushSave: legacyFlushSave } = useLayoutAutoSave(
    layout,
    Boolean(layout) && !useRemakeOverview,
    setSyncStatus,
    activeProject?.id
  );
  const { flushSave: overviewFlushSave } = useOverviewLayoutAutoSave(
    layout,
    Boolean(layout) && useRemakeOverview,
    activeProject?.id,
    activeOverviewId,
    setSyncStatus
  );
  const flushSave = useRemakeOverview ? overviewFlushSave : legacyFlushSave;
  flushSaveRef.current = flushSave;

  const openOverviewGallery = useCallback(() => {
    syncOverviewToUrl(null);
    setActiveOverviewId(null);
    setActiveView("dashboard");
  }, []);

  const handleNavChange = useCallback((view: ViewId) => {
    const normalized = view === "overview" ? "dashboard" : view;
    if (normalized !== "master_data") {
      setMasterDataFullView(false);
    }
    if (normalized === "dashboard") {
      syncOverviewToUrl(null);
      setActiveOverviewId(null);
    }
    setActiveView(normalized);
  }, []);

  const applyOverview = useCallback(
    async (overview: ProjectOverview, options?: { skipFlush?: boolean }) => {
      if (!options?.skipFlush) await flushSaveRef.current();

      const leavingId = activeOverviewIdRef.current;
      const currentLayout = layoutRef.current;
      if (leavingId && currentLayout && remakeStateRef.current) {
        const patched = {
          ...remakeStateRef.current,
          overviews: remakeStateRef.current.overviews.map((o) =>
            o.id === leavingId ? { ...o, layout: currentLayout } : o
          ),
        };
        remakeStateRef.current = patched;
        setRemakeState(patched);
      }

      const fresh =
        remakeStateRef.current?.overviews.find((o) => o.id === overview.id) ?? overview;
      setActiveOverviewId(fresh.id);
      syncOverviewToUrl(fresh.id);
      setOverviewFilters(fresh.filters ?? {});
      overviewFiltersLoadedRef.current = JSON.stringify(fresh.filters ?? {});

      const urls =
        sheetUrls.length > 0
          ? sheetUrls
          : activeProjectRef.current?.sheetUrls ?? [];
      if (urls.length === 0) return;

      const dataForLayout =
        resolveOverviewDataSource(remakeStateRef.current, sheetData) ?? sheetData;
      if (!dataForLayout) return;

      const base = fresh.layout
        ? stripLegacyStarterPack(mergeLayoutWithData(fresh.layout, dataForLayout))
        : createDefaultLayout(urls);
      const next = { ...base, sheetUrls: urls };
      setLayout(next);
      layoutRef.current = next;
    },
    [sheetData, sheetUrls]
  );

  const handleCreateOverview = useCallback(
    async (name: string) => {
      if (!activeProject) return;
      setCreatingOverview(true);
      try {
        await flushSaveRef.current();
        const created = await createProjectOverview(activeProject.id, name);
        if (!created) {
          toast("Gagal membuat overview", "error");
          return;
        }
        setRemakeState((prev) =>
          prev ? { ...prev, overviews: [...prev.overviews, created] } : prev
        );
        setCreateOverviewDialogOpen(false);
        setActiveView("dashboard");
        await applyOverview(created, { skipFlush: true });
        toast("Overview baru dibuat", "info");
      } finally {
        setCreatingOverview(false);
      }
    },
    [activeProject, applyOverview, toast]
  );

  const handleRenameOverview = useCallback(
    async (overviewId: string, name: string) => {
      if (!activeProject) return;
      const updated = await updateProjectOverviewClient(activeProject.id, overviewId, {
        name,
      });
      if (!updated) return;
      setRemakeState((prev) =>
        prev
          ? {
              ...prev,
              overviews: prev.overviews.map((o) => (o.id === overviewId ? updated : o)),
            }
          : prev
      );
    },
    [activeProject]
  );

  const handleDeleteOverview = useCallback(
    async (overviewId: string) => {
      if (!activeProject) return;
      const ok = await deleteProjectOverviewClient(activeProject.id, overviewId);
      if (!ok) {
        toast("Tidak dapat menghapus overview terakhir", "error");
        return;
      }
      const remaining =
        remakeState?.overviews.filter((o) => o.id !== overviewId) ?? [];
      setRemakeState((prev) => (prev ? { ...prev, overviews: remaining } : prev));
      const next = remaining[0];
      if (next) await applyOverview(next, { skipFlush: true });
      toast("Overview dihapus", "info");
    },
    [activeProject, applyOverview, remakeState?.overviews, toast]
  );

  const handleOverviewFiltersChange = useCallback((next: OverviewFilters) => {
    setOverviewFilters(next);
  }, []);

  useEffect(() => {
    const cols = remakeState?.masterTable?.columns;
    if (!cols?.length) return;
    setOverviewFilters((prev) => {
      const pruned = pruneFiltersToFilterableColumns(prev, cols);
      return JSON.stringify(pruned) === JSON.stringify(prev) ? prev : pruned;
    });
  }, [remakeState?.masterTable?.columns]);

  useEffect(() => {
    if (!useRemakeOverview || !activeProject?.id || !activeOverviewId) return;
    const serialized = JSON.stringify(overviewFilters);
    if (serialized === overviewFiltersLoadedRef.current) return;
    const timer = setTimeout(() => {
      void updateProjectOverviewClient(activeProject.id, activeOverviewId, {
        filters: overviewFilters,
      }).then((updated) => {
        if (!updated) return;
        overviewFiltersLoadedRef.current = serialized;
        setRemakeState((prev) =>
          prev
            ? {
                ...prev,
                overviews: prev.overviews.map((o) =>
                  o.id === updated.id ? updated : o
                ),
              }
            : prev
        );
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [overviewFilters, activeProject?.id, activeOverviewId, useRemakeOverview]);

  const handleSaveLayout = useCallback((next: DashboardLayout) => {
    setLayout(next);
    layoutRef.current = next;
    setActiveProject((prev) => (prev ? { ...prev, layout: next } : prev));
  }, []);

  const handleDerivedFieldsChange = useCallback(
    async (fields: DerivedField[]) => {
      const project = activeProjectRef.current;
      if (!project) return;
      setActiveProject({ ...project, derivedFields: fields });
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, derivedFields: fields } : p))
      );
      await updateProject(project.id, { derivedFields: fields });
      toast("Kolom dihitung disimpan — cek Columns to show jika belum muncul di tabel", "info");
    },
    [toast]
  );

  const handleRefreshData = useCallback(async () => {
    const project = activeProjectRef.current;
    await flushSave();

    if (project && projectSourceType(project) === "database") {
      setLoading(true);
      setError(null);
      try {
        const loaded = await fetchDatabaseProjectData(project);
        await loadFromDatabase(loaded, resolveLayoutForReload(project), {
          refresh: true,
          preferredTable: project.activeDbTable,
        });
        const datasets = loaded.datasets ?? {};
        const parts = Object.entries(datasets).map(
          ([table, ds]) => `${table}: ${(ds.rows?.length ?? 0).toLocaleString("id-ID")}`
        );
        toast(
          parts.length
            ? `Data diperbarui · ${parts.join(" · ")}`
            : `Data diperbarui · ${(loaded.rows?.length ?? 0).toLocaleString("id-ID")} baris`,
          "info"
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal memuat database");
      } finally {
        setLoading(false);
      }
      return;
    }

    void loadSheets(
      sheetUrls.length ? sheetUrls : [lastUrl],
      layout?.mergeMode ?? sheetUrls.length > 1,
      true,
      resolveLayoutForReload(project)
    );
  }, [
    flushSave,
    fetchDatabaseProjectData,
    lastUrl,
    layout?.mergeMode,
    loadFromDatabase,
    loadSheets,
    resolveLayoutForReload,
    sheetUrls,
    toast,
  ]);

  const { lastRefreshAt, refreshing, runRefresh } = useAutoRefresh(
    Boolean(sheetData),
    autoRefreshMinutes,
    handleRefreshData
  );

  const handleAutoRefreshChange = (minutes: AutoRefreshInterval) => {
    setAutoRefreshMinutes(minutes);
    if (userId) saveAutoRefreshMinutes(userId, minutes);
  };

  const handleReportScheduleChange = (minutes: ReportScheduleInterval) => {
    setReportScheduleMinutes(minutes);
    if (userId) saveReportScheduleMinutes(userId, minutes);
  };

  const handleCopyLink = useCallback(async () => {
    await flushSave();
    const urls = sheetUrls.length ? sheetUrls : lastUrl ? [lastUrl] : [];
    const ok = await copyDashboardShareUrl(urls);
    if (ok) {
      setLinkCopied(true);
      toast("Dashboard link copied");
      setTimeout(() => setLinkCopied(false), 2500);
    }
  }, [sheetUrls, lastUrl, flushSave, toast]);

  useEffect(() => {
    if (!auth.user || initRef.current) return;
    initRef.current = true;

    const boot = async () => {
      const list = await refreshProjects();

      const projectId = searchParams.get("project") || getProjectFromUrl();
      if (projectId) {
        const fromList = list.find((p) => p.id === projectId);
        const project = (await fetchProject(projectId)) ?? fromList;
        if (project) {
          openProject(project);
          setHeroCollapsed(true);
          if (projectHasSource(project)) {
            setLoadingMessage("Memuat data…");
            void loadProject(project).finally(() => setLoadingMessage(null));
          }
          return;
        }
        syncProjectToUrl(null);
      }

      setHeroCollapsed(true);
      if (list.length === 0) {
        setShowCreateDialog(true);
      } else {
        const first = (await fetchProject(list[0].id)) ?? list[0];
        openProject(first);
        if (projectHasSource(first)) {
          setLoadingMessage("Memuat data…");
          void loadProject(first).finally(() => setLoadingMessage(null));
        }
      }
    };
    void boot();
  }, [auth.user, searchParams, openProject, refreshProjects, loadProject]);

  const dashboardBaseData = useMemo(
    () => resolveOverviewDataSource(remakeState, sheetData),
    [remakeState, sheetData]
  );

  const filterSourceData = dashboardBaseData;

  const exploredData = useMemo(() => {
    if (!dashboardBaseData) return null;
    if (selectedDataTable && dbDatasets?.[selectedDataTable]) {
      return dbDatasets[selectedDataTable];
    }
    return dashboardBaseData;
  }, [dashboardBaseData, dbDatasets, selectedDataTable]);

  const scopedBase = exploredData;

  const queryFilteredBase = useMemo(() => {
    if (!scopedBase) return null;
    if (!isVisualQueryActive(visualQuery)) return scopedBase;
    const rows = applyVisualQuery(scopedBase.rows, visualQuery, scopedBase.columns);
    return reanalyze({ ...scopedBase, rows }, {});
  }, [scopedBase, visualQuery]);

  const isDashboardView = activeView === "dashboard" || activeView === "overview";

  const toggleSidebar = useCallback(() => {
    const next = !sidebarHidden;
    setSidebarHidden(next);
    saveSidebarHidden(next);
  }, [sidebarHidden]);

  const effectiveFilters = isDashboardView ? overviewFilters : filters;

  const displayData = useMemo(() => {
    if (!queryFilteredBase) return null;
    let data = reanalyze(queryFilteredBase, effectiveFilters);
    const fields = activeProject?.derivedFields ?? [];
    if (fields.length > 0) {
      data = sheetDataWithDerivedFields(data, fields);
    }
    return data;
  }, [queryFilteredBase, effectiveFilters, activeProject?.derivedFields]);

  const enrichedDisplayData = useMemo(() => {
    if (!displayData) return null;
    const mergedMetrics = mergeMetricDefinitions(displayData.metrics ?? [], savedMetrics);
    const savedValues = computeSavedMetricValues(
      savedMetrics,
      displayData.rows,
      displayData.columns
    );
    return {
      ...displayData,
      metrics: mergedMetrics,
      metricValues: {
        totalRows: displayData.metricValues?.totalRows ?? displayData.rows.length,
        ...displayData.metricValues,
        dynamic: {
          ...displayData.metricValues?.dynamic,
          ...savedValues.dynamic,
        },
      },
    };
  }, [displayData, savedMetrics]);

  const viewData = enrichedDisplayData ?? displayData;

  /** Dataset per-tabel ikut filter overview (widget sourceTable sebelumnya bypass filter). */
  const overviewScopedDbDatasets = useMemo(() => {
    if (!isDashboardView) return dbDatasets;
    return filterDbDatasets(dbDatasets, overviewFilters, (data, applicable) =>
      reanalyze(data, applicable)
    );
  }, [dbDatasets, overviewFilters, isDashboardView]);

  const removeFilter = useCallback(
    (columnKey: string) => {
      if (isDashboardView) {
        setOverviewFilters((prev) => {
          const next = { ...prev };
          delete next[columnKey];
          return next;
        });
      } else {
        setFilters((prev) => {
          const next = { ...prev };
          delete next[columnKey];
          return next;
        });
      }
      setDrillFilter((prev) => (prev?.column === columnKey ? null : prev));
    },
    [isDashboardView]
  );

  const clearAllFilters = useCallback(() => {
    if (isDashboardView) {
      setOverviewFilters({});
    } else {
      setFilters({});
    }
    setDrillFilter(null);
    toast("All filters cleared");
  }, [isDashboardView, toast]);

  const handleExportCsv = useCallback(() => {
    if (!viewData || !perms.canExport) return;
    const keys = viewData.columns.filter((c) => c.key.trim()).slice(0, 20).map((c) => c.key);
    const csv = buildCsvFromRows(viewData.rows, keys);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`sheetvision-${stamp}.csv`, csv);
    setLastExportAt(new Date());
    logAuditClient("export_csv", `Export ${viewData.rows.length} baris`, {}, userRole);
    toast("CSV exported");
  }, [viewData, perms.canExport, userRole, toast]);

  const totalRowCount = sheetData?.rows.length ?? 0;
  const scopedRowCount = scopedBase?.rows.length ?? 0;

  const dataAlerts = useMemo(() => {
    if (!sheetData || !displayData) return [];
    return computeDataAlerts(sheetData, displayData, filters, null, scopedRowCount);
  }, [sheetData, displayData, filters, scopedRowCount]);

  const thresholdAlerts = useMemo(() => {
    if (!displayData || !layout) return [];
    const triggered = collectTriggeredThresholdWidgets(layout, displayData);
    return thresholdBreachesToDataAlerts(triggered);
  }, [displayData, layout]);

  const combinedAlerts = useMemo(
    () => [...thresholdAlerts, ...dataAlerts],
    [thresholdAlerts, dataAlerts]
  );

  useEffect(() => {
    if (!activeProject?.id || !displayData || !layout) return;
    const triggered = collectTriggeredThresholdWidgets(layout, displayData);
    const fresh = recordNewThresholdBreaches(
      activeProject.id,
      activeOverviewId,
      triggered
    );
    if (fresh.length === 0) return;

    // In-app toast + WhatsApp (dedupe server-side via /api/alerts/threshold-notify).
    for (const breach of fresh) {
      const wantInApp = breach.widget.thresholdConfig?.notifyInApp !== false;
      if (wantInApp) {
        toast(
          `Alert: ${breach.label}${breach.currentValue ? ` (${breach.currentValue})` : ""}`,
          "error"
        );
      }
      if (breach.widget.thresholdConfig?.notifyWhatsApp && activeOverviewId) {
        void fetch("/api/alerts/threshold-notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: activeProject.id,
            overviewId: activeOverviewId,
            widgetId: breach.widget.id,
          }),
        }).catch(() => {
          /* worker backup tiap 5 menit */
        });
      }
    }
  }, [activeProject?.id, activeOverviewId, displayData, layout, toast]);

  const handleSaveMetric = useCallback(
    (metric: SavedMetric) => {
      if (!userId) return;
      const urls = sheetUrls.length ? sheetUrls : lastUrl ? [lastUrl] : [];
      setSavedMetrics(upsertSavedMetric(userId, urls, metric));
      logAuditClient("metric_save", metric.name, { formula: metric.formula }, userRole);
    },
    [sheetUrls, lastUrl, userRole, userId]
  );

  const handleCertifyMetric = useCallback(
    (id: string) => {
      if (!userId) return;
      const urls = sheetUrls.length ? sheetUrls : lastUrl ? [lastUrl] : [];
      const updated = savedMetrics.map((m) =>
        m.id === id ? { ...m, status: "certified" as const } : m
      );
      const target = updated.find((m) => m.id === id);
      if (target) upsertSavedMetric(userId, urls, target);
      setSavedMetrics(updated);
    },
    [savedMetrics, sheetUrls, lastUrl, userId]
  );

  const handleRemoveMetric = useCallback(
    (id: string) => {
      if (!userId) return;
      const urls = sheetUrls.length ? sheetUrls : lastUrl ? [lastUrl] : [];
      setSavedMetrics(removeSavedMetric(userId, urls, id));
    },
    [sheetUrls, lastUrl, userId]
  );

  const applyChatActions = useCallback(
    (actions: DashboardAction[]) => {
      if (!sheetData) return;
      const columns = sheetData.columns;
      let needsReload = false;
      let nextUrls = sheetUrls;
      let nextMerge = layout?.mergeMode ?? false;

      for (const action of actions) {
        switch (action.type) {
          case "set_view":
            setActiveView(action.view);
            setMobileNav(false);
            break;
          case "set_filter": {
            const key = findColumnKey(action.column, columns);
            if (key && action.value) {
              setFilters((prev) => ({ ...prev, [key]: action.value }));
            }
            break;
          }
          case "set_filters": {
            const next: Filters = {};
            for (const [col, val] of Object.entries(action.filters)) {
              const key = findColumnKey(col, columns);
              if (key && val) next[key] = val;
            }
            setFilters((prev) => ({ ...prev, ...next }));
            break;
          }
          case "clear_filters":
            setFilters({});
            setDrillFilter(null);
            break;
          case "add_sheet":
            if (!nextUrls.includes(action.url)) {
              nextUrls = [...nextUrls, action.url];
              nextMerge = true;
              needsReload = true;
            }
            break;
          case "remove_sheet":
            nextUrls = nextUrls.filter((u) => u !== action.url);
            needsReload = nextUrls.length > 0;
            break;
          case "set_merge_mode":
            nextMerge = action.enabled;
            needsReload = nextUrls.length > 1;
            break;
          case "reset_layout":
            // Penanganan sebenarnya dilakukan di bawah (base layout) agar tidak
            // tertimpa oleh applyLayoutActions.
            break;
          case "add_derived_field": {
            const project = activeProjectRef.current;
            if (!project) break;
            const existing = project.derivedFields ?? [];
            const base = scopedBase ?? sheetData;
            const columnsData = existing.length
              ? sheetDataWithDerivedFields(base, existing)
              : base;
            const validation = validateNewDerivedField(
              action.name,
              action.formula,
              { columns: columnsData.columns, rows: columnsData.rows },
              existing,
              action.key
            );
            if (!validation.ok) {
              toast(validation.error, "error");
              break;
            }
            void handleDerivedFieldsChange([...existing, validation.field]);
            logAuditClient(
              "layout_change",
              `AI kolom custom: ${validation.field.name}`,
              { key: validation.field.key, formula: validation.field.formula },
              userRole
            );
            break;
          }
          default:
            break;
        }
      }

      if (layout) {
        const hasReset = actions.some((a) => a.type === "reset_layout");
        const baseLayout = hasReset ? createDefaultLayout(sheetUrls) : layout;
        const nextLayout = applyLayoutActions(baseLayout, actions, columns);
        setLayout(nextLayout);
        if (perms.canEditLayout && nextLayout !== layout) {
          void flushSave(nextLayout);
        }
      }

      if (needsReload && nextUrls.length > 0) {
        loadSheets(nextUrls, nextMerge);
      }
    },
    [sheetData, scopedBase, sheetUrls, layout, loadSheets, perms.canEditLayout, flushSave, handleDerivedFieldsChange, userRole, toast]
  );

  const handleWidgetProposalReceived = useCallback(() => {
    setActiveView("dashboard");
    setMobileNav(false);
    toast(
      "Widget siap — klik Ya terapkan atau Lihat preview di chat untuk menambahkannya ke Overview.",
      "info"
    );
  }, [toast]);

  const handleConfirmWidgetProposal = useCallback(
    (proposal: WidgetProposal): WidgetProposalConfirmResult => {
      if (!layout || !perms.canEditLayout) return { ok: false };
      const dataForWidget = viewData ?? sheetData;
      if (!dataForWidget) return { ok: false };

      const snapshot = cloneLayout(layout);
      const { layout: next, error } = applyWidgetProposal(layout, dataForWidget, proposal, dbDatasets);
      if (error) {
        toast(error);
        return { ok: false };
      }

      setLayout(next);
      void flushSave(next);
      setActiveView("dashboard");
      setMobileNav(false);
      logAuditClient(
        "layout_change",
        `AI widget: ${proposal.summary}`,
        { operation: proposal.operation },
        userRole
      );
      toast(
        proposal.operation === "delete"
          ? "Widget dihapus"
          : proposal.operation === "update"
            ? "Widget diperbarui"
            : "Widget ditambahkan ke Overview"
      );
      return { ok: true, layoutSnapshot: snapshot };
    },
    [layout, perms.canEditLayout, viewData, sheetData, dbDatasets, flushSave, userRole, toast]
  );

  const handleConfirmWidgetProposals = useCallback(
    (proposals: WidgetProposal[]): WidgetProposalsConfirmResult => {
      if (!layout || !perms.canEditLayout) {
        return { ok: false, appliedCount: 0, errors: ["Tidak diizinkan mengubah layout"] };
      }
      const dataForWidget = viewData ?? sheetData;
      if (!dataForWidget) return { ok: false, appliedCount: 0, errors: ["Data belum siap"] };

      const snapshot = cloneLayout(layout);
      let working = layout;
      const errors: string[] = [];
      let applied = 0;
      for (const proposal of proposals) {
        const { layout: next, error } = applyWidgetProposal(working, dataForWidget, proposal, dbDatasets);
        if (error) {
          errors.push(error);
          continue;
        }
        working = next;
        applied += 1;
      }

      if (applied === 0) {
        if (errors.length) toast(errors[0]);
        return { ok: false, appliedCount: 0, errors };
      }

      setLayout(working);
      void flushSave(working);
      setActiveView("dashboard");
      setMobileNav(false);
      logAuditClient("layout_change", `AI widget batch: ${applied} widget`, { count: applied }, userRole);
      toast(
        `${applied} widget ditambahkan ke Overview${errors.length ? ` · ${errors.length} gagal` : ""}`
      );
      return { ok: true, appliedCount: applied, errors, layoutSnapshot: snapshot };
    },
    [layout, perms.canEditLayout, viewData, sheetData, dbDatasets, flushSave, userRole, toast]
  );

  const handleQueryDashboardWidget = useCallback(
    (
      result: VisualSqlResult,
      mode: QueryDashboardAddMode,
      chartType: import("@/lib/types").ChartType = "bar",
      sql = ""
    ) => {
      if (!layout || !perms.canEditLayout) return;
      const dataForWidget = scopedBase ?? viewData ?? sheetData;
      if (!dataForWidget) return;

      const maxOrder = layout.widgets.reduce((m, w) => Math.max(m, w.order), 0);
      const newWidgets = createQueryDashboardWidgets(
        result,
        mode,
        chartType,
        sql,
        dataForWidget,
        maxOrder,
        selectedDataTable || undefined
      );
      if (!newWidgets.length) return;

      const next = { ...layout, widgets: [...layout.widgets, ...newWidgets] };
      setLayout(next);
      void flushSave(next);
      setActiveView("dashboard");

      const label =
        mode === "both"
          ? "Grafik & tabel dari query ditambahkan ke Overview"
          : mode === "table"
            ? "Tabel dari query ditambahkan ke Overview"
            : "Grafik dari query ditambahkan ke Overview";
      toast(label);
    },
    [layout, perms.canEditLayout, scopedBase, viewData, sheetData, selectedDataTable, flushSave, toast]
  );

  const handleUndoWidgetLayout = useCallback(
    (snapshot: DashboardLayout) => {
      if (!perms.canEditLayout) return;
      setLayout(snapshot);
      void flushSave(snapshot);
      logAuditClient("layout_change", "Undo perubahan widget AI", {}, userRole);
      toast("Perubahan widget dibatalkan");
    },
    [perms.canEditLayout, flushSave, userRole, toast]
  );

  const renderWelcome = () => (
    <WelcomeView
      project={activeProject}
      loading={Boolean(loadingMessage || (loading && !sheetData))}
      loadingMessage={loadingMessage ?? undefined}
      error={error}
      onCreateProject={() => setShowCreateDialog(true)}
      onOpenSettings={handleOpenProjectSettings}
    />
  );

  const renderView = () => {
    if (activeView === "audit") {
      return <AuditLogPanel />;
    }

    if (activeView === "sources") {
      return (
        <div className="space-y-4">
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 lg:hidden">
            Untuk menambah atau mengubah koneksi sumber data, sebaiknya gunakan tampilan desktop.
          </p>
          <DataSourcePanel
            onLoadToDashboard={loadFromDatabase}
            onLoadingChange={setLoading}
          />
          <MetricGlossaryPanel />
        </div>
      );
    }

    if (activeView === "example_charts") {
      return (
        <ExampleChartsPlaceholder
          onCopyConfig={(_config, title) => toast(`Konfigurasi "${title}" disalin`, "info")}
        />
      );
    }

    if (activeView === "master_data") {
      if (!activeProject) {
        return renderWelcome();
      }
      return (
        <MasterDataPanel
          projectId={activeProject.id}
          projectName={activeProject.name}
          sheetUrls={
            sheetUrls.length > 0 ? sheetUrls : activeProject.sheetUrls
          }
          sheetLabels={(sheetData as { sheetLabels?: Record<string, string> } | null)?.sheetLabels}
          sheetData={sheetData}
          activeDbTables={activeDbTables}
          activeDbConnectionId={activeProject.activeDbConnectionId}
          tableRelations={activeProject.tableRelations}
          onTableRelationsChange={(relations) => {
            setActiveProject((prev) =>
              prev && prev.id === activeProject.id ? { ...prev, tableRelations: relations } : prev
            );
            setProjects((prev) =>
              prev.map((p) =>
                p.id === activeProject.id ? { ...p, tableRelations: relations } : p
              )
            );
          }}
          fullView={masterDataFullView}
          onToggleFullView={() => setMasterDataFullView((prev) => !prev)}
          onMasterChange={(master) => {
            setRemakeState((prev) =>
              prev ? { ...prev, masterTable: master } : prev
            );
          }}
        />
      );
    }

    if (!dashboardBaseData) {
      return renderWelcome();
    }

    if (!viewData) {
      return renderWelcome();
    }

    switch (activeView) {
      case "dashboard":
      case "overview":
        if (remakeEnabled && remakeState && !activeOverviewId) {
          return (
            <OverviewGalleryPage
              overviews={remakeState.overviews}
              projectName={activeProject?.name}
              data={dashboardBaseData}
              canEdit={perms.canEditLayout}
              onOpen={(ov) => void applyOverview(ov)}
              onCreate={() => setCreateOverviewDialogOpen(true)}
            />
          );
        }
        if (!layout) return null;
        return (
          <OverviewDashboard
            data={displayData ?? dashboardBaseData}
            derivedFields={displayData ? [] : (activeProject?.derivedFields ?? [])}
            dbDatasets={overviewScopedDbDatasets}
            activeDbTables={activeDbTables}
            tableRelations={activeProject?.tableRelations}
            layout={layout}
            sheetUrls={sheetUrls}
            syncStatus={syncStatus}
            linkCopied={linkCopied}
            onBuilderOpenChange={setOverviewBuilderOpen}
            onSaveLayout={handleSaveLayout}
            onSaveNow={(override) => void flushSave(override)}
            onBackToGallery={remakeEnabled ? openOverviewGallery : undefined}
            overviewName={
              remakeState?.overviews.find((o) => o.id === activeOverviewId)?.name
            }
            onResetLayout={() => {
              if (sheetData) {
                const next = createDefaultLayout(sheetUrls);
                setLayout(next);
                if (useRemakeOverview && activeProject && activeOverviewId) {
                  void updateProjectOverviewClient(activeProject.id, activeOverviewId, {
                    layout: next,
                  });
                } else if (activeProject) {
                  void updateProject(activeProject.id, { layout: next });
                  setActiveProject({ ...activeProject, layout: next });
                }
              }
            }}
            onCopyLink={() => void handleCopyLink()}
            onAddSheet={handleAddSheetToMerge}
            onRemoveSheet={handleRemoveSheetFromMerge}
            onToggleMerge={handleToggleMergeMode}
            onReloadMerged={handleReloadMerged}
            onDerivedFieldsChange={handleDerivedFieldsChange}
            canEditLayout={perms.canEditLayout}
          />
        );

      case "charts":
        return (
          <ChartsGallery
            data={viewData}
            onDrillDown={(column, value) => {
              setFilters((prev) => ({ ...prev, [column]: value }));
              setDrillFilter({ column, value });
              setActiveView("data");
              toast(`Filter applied: ${value}`, "info");
            }}
            onGoOverview={() => setActiveView("dashboard")}
          />
        );

      case "data":
      case "columns":
        return (
          <DataViewPanel
            sheetData={viewData}
            availableTables={activeDbTables}
            selectedTable={selectedDataTable}
            onSelectTable={setSelectedDataTable}
            maskPII={perms.maskPII}
            canExport={perms.canExport}
            savedMetrics={savedMetrics}
            canCertifyMetrics={perms.canCertifyMetrics}
            onSaveMetric={handleSaveMetric}
            onCertifyMetric={handleCertifyMetric}
            onRemoveMetric={handleRemoveMetric}
          />
        );

      case "insights":
        return (
          <ViewPageShell title="Insight" description="Ringkasan temuan otomatis dari data">
            <InsightsPanel insights={viewData.insights} />
          </ViewPageShell>
        );

      case "query":
        if (!scopedBase) return renderWelcome();
        return (
          <ViewPageShell
            title="Cari Data"
            description="Filter visual atau query SQL-like — hasil langsung ke grafik"
          >
            <div className="space-y-6">
              <p className="rounded-xl border border-slate-200/80 bg-white px-4 py-2.5 text-xs text-slate-500 lg:hidden">
                Editor query SQL-like tersedia di tampilan desktop. Gunakan filter visual di bawah untuk eksplorasi cepat.
              </p>
              <div className="hidden lg:block">
                <QueryEditorPanel
                  data={scopedBase}
                  derivedFields={activeProject?.derivedFields ?? []}
                  activeTable={selectedDataTable}
                  dbDatasets={dbDatasets}
                  availableTables={activeDbTables}
                  tableRelations={activeProject?.tableRelations}
                  onSelectTable={setSelectedDataTable}
                  onAddToDashboard={(result, mode, chartType, sql) =>
                    handleQueryDashboardWidget(result, mode, chartType, sql)
                  }
                />
              </div>
              <VisualQueryPanel
                data={scopedBase}
                query={visualQuery}
                onChange={setVisualQuery}
                onApplyToDashboard={() => setActiveView("dashboard")}
                onClear={() => setVisualQuery(EMPTY_VISUAL_QUERY)}
                maskPII={perms.maskPII}
                canExport={perms.canExport}
              />
            </div>
          </ViewPageShell>
        );

      case "projects":
        return renderWelcome();

      default:
        return null;
    }
  };

  const inDataDashboard = Boolean(dashboardBaseData && viewData);
  const isDatabaseProject = Boolean(
    activeProject && projectSourceType(activeProject) === "database"
  );
  const currentDataTable = selectedDataTable || activeDbTables[0] || "";
  const currentTableLabel = currentDataTable ? formatDbTableLabel(currentDataTable) : "";
  const headerRowColSummary = displayData
    ? `${displayData.rows.length.toLocaleString("id-ID")} baris${
        displayData.columns.length
          ? ` · ${displayData.columns.length.toLocaleString("id-ID")} kolom`
          : ""
      }`
    : "";
  const headerConnectionLabel = sheetData?.dataset?.name?.includes(" · ")
    ? sheetData.dataset.name.split(" · ").slice(1).join(" · ")
    : sheetData?.dataset?.name ?? "";
  const autoSyncStatusLabel =
    activeProject && remakeEnabled
      ? autoSyncConflict
        ? "Sync conflict"
        : autoSyncRunning
          ? "Syncing..."
          : lastAutoSyncAt
            ? `Last sync ${new Date(lastAutoSyncAt).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}`
            : "Waiting sync"
      : null;
  const showOverviewFiltersBar = Boolean(
    remakeEnabled &&
      remakeState &&
      activeOverviewId &&
      isDashboardView &&
      remakeState.masterTable &&
      filterSourceData
  );
  const showFiltersBar =
    inDataDashboard &&
    ["dashboard", "overview", "charts", "data", "query"].includes(activeView) &&
    Object.values(effectiveFilters).some((v) => v.trim()) &&
    !showOverviewFiltersBar;

  const filterColumnSource = filterSourceData ?? sheetData;

  const dashboardOverviewNavNode = activeProject ? (
      <SidebarOverviewNav
        overviews={remakeState?.overviews ?? []}
        activeId={activeOverviewId}
        isActive={activeView === "dashboard" || activeView === "overview"}
        canEdit={perms.canEditLayout && remakeEnabled}
        onShowGallery={openOverviewGallery}
        onSelect={(ov) => {
          setActiveView("dashboard");
          void applyOverview(ov);
        }}
        onOpenCreateDialog={() => setCreateOverviewDialogOpen(true)}
      />
    ) : null;
  const showAppShell = Boolean(auth.user);

  const handleLogout = useCallback(async () => {
    const currentUserId = auth.user?.id;
    if (currentUserId) clearUserLocalStorage(currentUserId);
    clearLegacyLocalStorage();
    await auth.logout();
    resetDashboardState();
    initRef.current = false;
    syncProjectToUrl(null);
  }, [auth, resetDashboardState]);

  const renderSourceActions = (orientation: "row" | "col") => {
    if (!sheetData) return null;
    const sheetLink =
      (!activeProject || projectSourceType(activeProject) === "sheet") &&
      sheetData.sourceUrl.startsWith("http")
        ? sheetData.sourceUrl.split(" | ")[0]?.trim() ?? sheetData.sourceUrl
        : null;
    return (
      <div
        className={cn(
          orientation === "col"
            ? "flex flex-col items-stretch gap-2"
            : "hidden items-center gap-1.5 md:flex"
        )}
      >
        <SheetManagerMenu
          className={orientation === "col" ? "w-full" : undefined}
          panelMode={orientation === "col" ? "bottom-sheet" : "auto"}
          sheetUrls={sheetUrls.length ? sheetUrls : lastUrl ? [lastUrl] : []}
          projectSheetUrls={activeProject?.sheetUrls ?? sheetUrls}
          projectId={activeProject?.id ?? null}
          sheetLabels={(sheetData as { sheetLabels?: Record<string, string> } | null)?.sheetLabels}
          sourceKind={
            activeProject && projectSourceType(activeProject) === "database"
              ? "database"
              : "sheet"
          }
          activeDbTables={activeDbTables}
          selectedTable={selectedDataTable}
          mergeMode={layout?.mergeMode ?? sheetUrls.length > 1}
          joinMode={joinModeActive}
          loading={loading}
          onSwitchSheet={handleSwitchSheet}
          onSelectTable={(table) => {
            setSelectedDataTable(table);
            setActiveView("data");
            setMobileNav(false);
          }}
          onAddSheet={handleAddSheetToMerge}
          onRemoveSheet={handleRemoveSheetFromMerge}
          onToggleMerge={handleToggleMergeMode}
          onReload={() => void handleRefreshData()}
          onOpenSettings={handleOpenProjectSettings}
        />
        <button
          onClick={() => {
            void handleRefreshData();
            if (orientation === "col") setMobileNav(false);
          }}
          disabled={loading}
          className={cn("btn-ghost disabled:opacity-50", orientation === "col" && "justify-center")}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          <span className={orientation === "col" ? "" : "hidden lg:inline"}>Refresh</span>
        </button>
        {sheetLink && (
          <a
            href={sheetLink}
            target="_blank"
            rel="noopener noreferrer"
            className={cn("btn-ghost", orientation === "col" && "justify-center")}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className={orientation === "col" ? "" : "hidden lg:inline"}>Sheet</span>
          </a>
        )}
      </div>
    );
  };

  if (auth.loading) {
    return (
      <div className="app-loading">
        <div className="app-loading-spinner" />
        <p className="text-sm text-slate-500">Memuat sesi…</p>
      </div>
    );
  }

  if (!auth.user) {
    return (
      <LoginPage
        configured={auth.configured}
        onLogin={auth.login}
        onRegister={auth.register}
      />
    );
  }

  return (
    <div className={cn("page-shell", sheetData && "page-shell--dashboard")}>
      {showAppShell && (
        <header className="layer-header sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 shadow-sm backdrop-blur-md">
          <div className="flex items-center gap-2 px-3 py-2 sm:gap-4 sm:px-5 sm:py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">
              <button
                onClick={() => setMobileNav(!mobileNav)}
                className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
                aria-label={mobileNav ? "Tutup navigasi" : "Buka navigasi"}
              >
                {mobileNav ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              {isDashboardView && (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:inline-flex"
                  title={sidebarHidden ? "Tampilkan sidebar" : "Sembunyikan sidebar"}
                >
                  {sidebarHidden ? (
                    <PanelLeft className="h-5 w-5" />
                  ) : (
                    <PanelLeftClose className="h-5 w-5" />
                  )}
                </button>
              )}
              <div className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 sm:flex">
                <span className="text-xs font-bold text-white">SV</span>
              </div>
              <ProjectSelector
                className="min-w-0 flex-1 sm:flex-none"
                projects={projects}
                activeProject={activeProject}
                onSelect={(p) => handleSelectProject(p)}
                onCreate={handleNewProject}
                onSettings={activeProject ? handleOpenProjectSettings : undefined}
                onEdit={handleEditProject}
                onDeleted={handleProjectDeleted}
              />
              {inDataDashboard && (
                <div className="hidden min-w-0 text-[11px] text-slate-500 md:flex md:items-center md:gap-1">
                  {isDatabaseProject && activeDbTables.length > 1 ? (
                    <>
                      <span
                        className="shrink-0"
                        title="Mengganti tabel yang ditampilkan di tab Data, Charts, dan Insights"
                      >
                        Tabel:
                      </span>
                      <DbTableSelect
                        value={selectedDataTable}
                        onChange={(table) => {
                          setSelectedDataTable(table);
                          if (activeView === "dashboard" || activeView === "overview") {
                            setActiveView("data");
                          }
                        }}
                        tables={activeDbTables}
                        formatLabel={formatDbTableLabel}
                        size="xs"
                        ariaLabel="Pilih tabel untuk tab Data"
                      />
                      <span className="shrink-0 text-slate-400">· {headerRowColSummary}</span>
                    </>
                  ) : isDatabaseProject && currentTableLabel ? (
                    <>
                      <span
                        className="max-w-[220px] truncate font-medium text-slate-700"
                        title={currentDataTable}
                      >
                        {currentTableLabel}
                      </span>
                      <span className="shrink-0 text-slate-400">· {headerRowColSummary}</span>
                      {headerConnectionLabel ? (
                        <span className="shrink-0 text-slate-400"> · {headerConnectionLabel}</span>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {headerRowColSummary}
                      {sheetData?.dataset?.name ? ` · ${sheetData.dataset.name}` : ""}
                    </>
                  )}
                  {autoSyncStatusLabel ? (
                    <span
                      className={cn(
                        "ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
                        autoSyncConflict
                          ? "bg-amber-100 text-amber-800"
                          : autoSyncRunning
                            ? "bg-indigo-100 text-indigo-700"
                            : "bg-slate-100 text-slate-600"
                      )}
                      title={autoSyncConflict ?? "Auto-sync project aktif setiap 10 detik"}
                    >
                      <span
                        className={cn(
                          "mr-1.5 inline-block h-1.5 w-1.5 rounded-full",
                          autoSyncConflict
                            ? "bg-amber-500"
                            : autoSyncRunning
                              ? "bg-indigo-500"
                              : "bg-emerald-500"
                        )}
                      />
                      {autoSyncStatusLabel}
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              <span
                aria-hidden
                className="mr-0.5 h-6 w-px shrink-0 bg-slate-200 sm:mr-1"
              />
              <UserMenu
                user={auth.user}
                onLogout={() => void handleLogout()}
                onOpenSettings={handleOpenProjectSettings}
                onResetWorkspace={() => void handleResetWorkspace()}
              />
              {renderSourceActions("row")}
            </div>
          </div>
          {error && (
            <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-xs text-red-600 sm:px-6">
              {error}
            </div>
          )}
        </header>
      )}

      {loading && sheetData && (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <LoadingSkeleton />
        </div>
      )}

      {showAppShell && (
        <div className="flex min-h-[calc(100dvh-4rem)]">
          <Sidebar
            active={activeView}
            onChange={handleNavChange}
            hasData={inDataDashboard}
            rowCount={viewData?.rows.length ?? 0}
            scopeLabel={null}
            role={userRole}
            dashboardOverviewNav={dashboardOverviewNavNode}
            className={cn(
              "w-[220px] shrink-0",
              sidebarHidden || masterDataFullView ? "hidden" : "hidden lg:flex"
            )}
          />

          {/* Mobile nav overlay — z above .layer-header (100) so drawer covers sticky topbar */}
          {mobileNav && (
            <div className="fixed inset-0 z-[110] lg:hidden">
              <div
                className="absolute inset-0 cursor-pointer bg-slate-900/40 backdrop-blur-sm"
                onClick={() => setMobileNav(false)}
              />
              <Sidebar
                active={activeView}
                onChange={(v) => {
                  handleNavChange(v);
                  setMobileNav(false);
                }}
                onClose={() => setMobileNav(false)}
                hasData={inDataDashboard}
                rowCount={viewData?.rows.length ?? 0}
                scopeLabel={null}
                role={userRole}
                footer={renderSourceActions("col")}
                dashboardOverviewNav={dashboardOverviewNavNode}
                className="absolute left-0 top-0 flex h-full max-h-[100dvh] w-[min(280px,86vw)] shadow-xl"
              />
            </div>
          )}

          <main className="flex-1 overflow-y-auto bg-slate-100/50">
            <div
              className={cn(
                "mx-auto space-y-5 p-4 pb-20 sm:p-5 lg:p-6 lg:pb-6",
                masterDataFullView ? "max-w-none" : "max-w-7xl"
              )}
            >
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  {error}
                </div>
              )}

              <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-white p-1 shadow-sm lg:hidden">
                {[
                  ...(remakeEnabled
                    ? [
                        {
                          id: "dashboard" as ViewId,
                          label: "Overview",
                          icon: LayoutGrid,
                          requiresData: true as boolean | undefined,
                        },
                      ]
                    : []),
                  ...flatNavItemsForRole(userRole).filter((item) =>
                    MOBILE_PRIMARY_VIEWS.includes(item.id)
                  ),
                ].map((item) => {
                  const locked = Boolean(item.requiresData && !inDataDashboard);
                  const isOverviewTab = item.id === "dashboard";
                  const isActive =
                    activeView === item.id ||
                    (isOverviewTab && (activeView === "dashboard" || activeView === "overview"));
                  return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (isOverviewTab) {
                        openOverviewGallery();
                        return;
                      }
                      setActiveView(locked ? "dashboard" : item.id);
                    }}
                    className={cn(
                      "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-all",
                      isActive
                        ? "bg-indigo-600 text-white shadow-sm"
                        : locked
                          ? "text-slate-400"
                          : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                    )}
                  >
                    <item.icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                  );
                })}
              </div>

              {inDataDashboard && (
                <div className="flex flex-wrap items-center gap-2">
                  <AutoRefreshBar
                    intervalMinutes={autoRefreshMinutes}
                    onIntervalChange={handleAutoRefreshChange}
                    lastRefreshAt={lastRefreshAt}
                    refreshing={refreshing || loading}
                    onRefreshNow={() => void runRefresh()}
                  />
                  <ScheduledReportBar
                    intervalMinutes={reportScheduleMinutes}
                    onIntervalChange={handleReportScheduleChange}
                    onExport={handleExportCsv}
                    lastExportAt={lastExportAt}
                    canExport={perms.canExport}
                  />
                </div>
              )}

              {inDataDashboard && funnelMetrics && (
                <JoinFunnelBanner
                  joinConfig={funnelMetrics.joinConfig}
                  totalPengajuan={funnelMetrics.totalPengajuan}
                  approved={funnelMetrics.approved}
                  conversionRate={funnelMetrics.conversionRate}
                  joinedRowCount={funnelMetrics.joinedRowCount}
                />
              )}

              {inDataDashboard && combinedAlerts.length > 0 && (
                <DataAlertsPanel
                  alerts={combinedAlerts}
                  onRefresh={() => loadSheet(lastUrl)}
                />
              )}

              {inDataDashboard &&
                sheetData &&
                viewData &&
                ["overview", "charts", "data", "query"].includes(activeView) && (
                  <FilterSheet
                    columns={sheetData.columns}
                    filters={filters}
                    onChange={setFilters}
                    rows={sheetData.rows}
                    totalRows={sheetData.rows.length}
                  />
                )}

              {showFiltersBar && filterColumnSource && viewData && (
                <ActiveFiltersBar
                  filters={effectiveFilters}
                  columns={filterColumnSource.columns}
                  rowCount={viewData.rows.length}
                  onRemove={removeFilter}
                  onClearAll={clearAllFilters}
                />
              )}

              {showOverviewFiltersBar && dashboardBaseData && viewData && (
                <OverviewFiltersBar
                  columns={remakeState!.masterTable!.columns}
                  data={filterSourceData!}
                  filters={overviewFilters}
                  onChange={handleOverviewFiltersChange}
                  totalRows={dashboardBaseData.rows.length}
                  filteredRows={viewData.rows.length}
                />
              )}

              <div key={activeView} className="animate-fade-in">
                {renderView()}
              </div>
            </div>
          </main>

          <MobileBottomNav
            active={activeView}
            onChange={setActiveView}
            hasData={inDataDashboard}
            role={userRole}
          />

          {viewData && layout && activeOverviewId && !overviewBuilderOpen && (
            <FloatingChatWidget
              userId={userId}
              data={viewData}
              activeView={activeView}
              filters={filters}
              dataScope={dataScope}
              totalRowCount={totalRowCount}
              userRole={userRole}
              layout={layout}
              sheetUrls={sheetUrls}
              dbDatasets={dbDatasets}
              activeDbTables={activeDbTables}
              tableRelations={activeProject?.tableRelations}
              derivedFields={activeProject?.derivedFields ?? []}
              onApplyActions={applyChatActions}
              onConfirmWidgetProposal={handleConfirmWidgetProposal}
              onConfirmWidgetProposals={handleConfirmWidgetProposals}
              onUndoWidgetLayout={handleUndoWidgetLayout}
              onWidgetProposalReceived={handleWidgetProposalReceived}
            />
          )}
        </div>
      )}

      <CreateOverviewDialog
        open={createOverviewDialogOpen}
        onClose={() => setCreateOverviewDialogOpen(false)}
        onSubmit={(name) => void handleCreateOverview(name)}
        submitting={creatingOverview}
      />

      <AppDialog
        open={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        title="Project baru"
        description="Nama, sumber data, lalu kami cek koneksi otomatis"
        size="lg"
      >
        <ProjectCreateWizard
          compact
          onCreated={handleProjectCreated}
          onCancel={() => setShowCreateDialog(false)}
        />
      </AppDialog>

      {(settingsProject ?? activeProject) && (
        <AppDialog
          open={showSettingsDialog}
          onClose={() => {
            setShowSettingsDialog(false);
            setSettingsProject(null);
          }}
          title="Pengaturan project"
          description="Ubah nama, sumber data, dan relasi tabel"
          size="lg"
        >
          <ProjectSettingsDialogContent
            project={settingsProject ?? activeProject!}
            onUpdated={(p) => void handleProjectSettingsSaved(p)}
            onDeleted={handleProjectDeleted}
            onLoad={() => {
              void handleProjectReload(settingsProject ?? activeProject!);
            }}
            onOpenSources={() => {
              setShowSettingsDialog(false);
              setSettingsProject(null);
              setActiveView("sources");
            }}
            loading={loading}
          />
        </AppDialog>
      )}

    </div>
  );
}
