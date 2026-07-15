import { getPrisma } from "@/lib/db/prisma";
import type { DashboardLayout } from "@/lib/types";
import type {
  MasterColumnDef,
  MasterSyncConflict,
  MasterTable,
  MasterTableRecipe,
  MasterTableSyncMeta,
  ProjectMember,
  ProjectOverview,
  ProjectRemakeState,
  SheetSourceBinding,
} from "@/lib/remake-types";
import {
  ensureRowIds,
  preserveColumnUiPrefs,
  sheetDataToMasterImport,
} from "@/lib/master-table-import";
import {
  composeSheetData,
  loadSheetDataset,
  type MasterComposeInput,
} from "@/lib/master-table-compose";
import type { SheetData } from "@/lib/types";
import {
  applyConflictResolutions,
  planResyncFromSheet,
} from "@/lib/master-table-sync";
import { recomputeDerivedColumns } from "@/lib/master-table-derived";
import type { Prisma } from "@prisma/client";
import { Prisma as PrismaRuntime } from "@prisma/client";

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

function parseColumns(value: unknown): MasterColumnDef[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (c): c is MasterColumnDef =>
      typeof c === "object" &&
      c !== null &&
      typeof (c as MasterColumnDef).key === "string" &&
      typeof (c as MasterColumnDef).label === "string"
  );
}

function parseRows(value: unknown): Record<string, string>[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (r): r is Record<string, string> =>
      typeof r === "object" && r !== null && !Array.isArray(r)
  );
}

function parseSourceBindings(value: unknown): SheetSourceBinding[] {
  if (!Array.isArray(value)) return [];
  const out: SheetSourceBinding[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const b = item as SheetSourceBinding;
    if (b.type === "google_sheet" && typeof b.url === "string" && b.url.trim()) {
      out.push({ type: "google_sheet", url: b.url.trim(), label: b.label });
      continue;
    }
    if (
      b.type === "database" &&
      typeof b.connectionId === "string" &&
      b.connectionId.trim() &&
      typeof b.relationAlias === "string" &&
      b.relationAlias.trim()
    ) {
      out.push({
        type: "database",
        connectionId: b.connectionId.trim(),
        relationAlias: b.relationAlias.trim(),
        label: b.label,
      });
    }
  }
  return out;
}

function buildSourceBindingsFromSheetUrls(urls: string[]): SheetSourceBinding[] {
  return urls
    .map((url) => url.trim())
    .filter(Boolean)
    .map((url, index) => ({
      type: "google_sheet" as const,
      url,
      label: urls.length > 1 ? `Sheet ${index + 1}` : "Sheet utama",
    }));
}

function toMember(row: {
  id: string;
  projectId: string;
  userId: string;
  role: string;
  createdAt: Date;
  updatedAt: Date;
}): ProjectMember {
  return {
    id: row.id,
    projectId: row.projectId,
    userId: row.userId,
    role: row.role as ProjectMember["role"],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMasterTable(row: {
  id: string;
  projectId: string;
  columnsJson: unknown;
  rowsJson: unknown;
  sourceBindingsJson: unknown;
  recipeJson: unknown;
  syncMetaJson: unknown;
  createdAt: Date;
  updatedAt: Date;
}): MasterTable {
  return {
    id: row.id,
    projectId: row.projectId,
    columns: parseColumns(row.columnsJson),
    rows: parseRows(row.rowsJson),
    sourceBindings: parseSourceBindings(row.sourceBindingsJson),
    recipe: (row.recipeJson as MasterTableRecipe | null) ?? null,
    syncMeta: (row.syncMetaJson as MasterTableSyncMeta | null) ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export { toMasterTable };

function toOverview(row: {
  id: string;
  projectId: string;
  name: string;
  sortOrder: number;
  layoutJson: unknown;
  filtersJson: unknown;
  createdAt: Date;
  updatedAt: Date;
}): ProjectOverview {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    sortOrder: row.sortOrder,
    layout: (row.layoutJson as DashboardLayout | null) ?? null,
    filters:
      typeof row.filtersJson === "object" && row.filtersJson !== null
        ? (row.filtersJson as ProjectOverview["filters"])
        : {},
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getProjectRemakeState(
  userId: string,
  projectId: string
): Promise<ProjectRemakeState | null> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    include: {
      masterTable: true,
      overviews: { orderBy: { sortOrder: "asc" } },
      members: true,
    },
  });
  if (!project) return null;

  return {
    migrated: project.remakeMigratedAt !== null,
    migratedAt: project.remakeMigratedAt?.toISOString() ?? null,
    masterTable: project.masterTable ? toMasterTable(project.masterTable) : null,
    overviews: project.overviews.map(toOverview),
    members: project.members.map(toMember),
  };
}

/**
 * Idempotent: migrates legacy project to remake structure once.
 */
export async function ensureProjectRemake(
  userId: string,
  projectId: string
): Promise<ProjectRemakeState | null> {
  const prisma = getPrisma();
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
    include: {
      masterTable: true,
      overviews: { orderBy: { sortOrder: "asc" } },
      members: true,
    },
  });
  if (!project) return null;

  if (project.remakeMigratedAt) {
    return {
      migrated: true,
      migratedAt: project.remakeMigratedAt.toISOString(),
      masterTable: project.masterTable ? toMasterTable(project.masterTable) : null,
      overviews: project.overviews.map(toOverview),
      members: project.members.map(toMember),
    };
  }

  const sheetUrls = parseStringArray(project.sheetUrls);
  const defaultOverviewName =
    project.name.trim() || "Overview Utama";

  await prisma.$transaction(async (tx) => {
    await tx.projectMember.upsert({
      where: {
        projectId_userId: { projectId, userId: project.userId },
      },
      create: {
        projectId,
        userId: project.userId,
        role: "owner",
      },
      update: {},
    });

    const existingOverview = await tx.overview.findFirst({
      where: { projectId },
      orderBy: { sortOrder: "asc" },
    });

    if (!existingOverview) {
      await tx.overview.create({
        data: {
          projectId,
          name: defaultOverviewName,
          sortOrder: 0,
          layoutJson:
            project.layoutJson === null || project.layoutJson === undefined
              ? PrismaRuntime.JsonNull
              : (project.layoutJson as Prisma.InputJsonValue),
          filtersJson: {},
        },
      });
    }

    await tx.masterTable.upsert({
      where: { projectId },
      create: {
        projectId,
        columnsJson: [],
        rowsJson: [],
        sourceBindingsJson: buildSourceBindingsFromSheetUrls(sheetUrls) as unknown as Prisma.InputJsonValue,
      },
      update: {},
    });

    await tx.project.update({
      where: { id: projectId },
      data: { remakeMigratedAt: new Date() },
    });
  });

  return getProjectRemakeState(userId, projectId);
}

export async function listProjectOverviews(
  userId: string,
  projectId: string
): Promise<ProjectOverview[]> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    select: { id: true },
  });
  if (!project) return [];

  const rows = await getPrisma().overview.findMany({
    where: { projectId },
    orderBy: { sortOrder: "asc" },
  });
  return rows.map(toOverview);
}

export async function createProjectOverview(
  userId: string,
  projectId: string,
  name: string
): Promise<ProjectOverview | null> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    select: { id: true },
  });
  if (!project) return null;

  const maxOrder = await getPrisma().overview.aggregate({
    where: { projectId },
    _max: { sortOrder: true },
  });

  const row = await getPrisma().overview.create({
    data: {
      projectId,
      name: name.trim() || "Overview Baru",
      sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
      layoutJson: PrismaRuntime.JsonNull,
      filtersJson: {},
    },
  });
  return toOverview(row);
}

export async function deleteProjectOverview(
  userId: string,
  projectId: string,
  overviewId: string
): Promise<boolean> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    select: { id: true },
  });
  if (!project) return false;

  const count = await getPrisma().overview.count({ where: { projectId } });
  if (count <= 1) return false;

  const result = await getPrisma().overview.deleteMany({
    where: { id: overviewId, projectId },
  });
  return result.count > 0;
}

export async function updateProjectOverview(
  userId: string,
  projectId: string,
  overviewId: string,
  input: {
    name?: string;
    layout?: DashboardLayout | null;
    filters?: ProjectOverview["filters"];
  }
): Promise<ProjectOverview | null> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    select: { id: true },
  });
  if (!project) return null;

  const data: Prisma.OverviewUpdateInput = {};
  if (input.name !== undefined) data.name = input.name.trim() || "Overview";
  if (input.layout !== undefined) {
    data.layoutJson =
      input.layout === null
        ? PrismaRuntime.JsonNull
        : (input.layout as unknown as Prisma.InputJsonValue);
  }
  if (input.filters !== undefined) {
    data.filtersJson = input.filters as unknown as Prisma.InputJsonValue;
  }

  try {
    const row = await getPrisma().overview.update({
      where: { id: overviewId, projectId },
      data,
    });
    return toOverview(row);
  } catch {
    return null;
  }
}

export async function getMasterTable(
  userId: string,
  projectId: string
): Promise<MasterTable | null> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    include: { masterTable: true },
  });
  if (!project?.masterTable) return null;
  return toMasterTable(project.masterTable);
}

export async function updateMasterTable(
  userId: string,
  projectId: string,
  input: {
    columns?: MasterColumnDef[];
    rows?: Record<string, string>[];
    recipe?: MasterTableRecipe | null;
    syncMeta?: MasterTableSyncMeta | null;
    sourceBindings?: SheetSourceBinding[];
  }
): Promise<MasterTable | null> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    include: { masterTable: true },
  });
  if (!project?.masterTable) return null;

  const data: Prisma.MasterTableUpdateInput = {};
  if (input.columns !== undefined) {
    data.columnsJson = input.columns as unknown as Prisma.InputJsonValue;
  }
  if (input.rows !== undefined) {
    data.rowsJson = ensureRowIds(input.rows) as unknown as Prisma.InputJsonValue;
  }
  if (input.recipe !== undefined) {
    data.recipeJson =
      input.recipe === null
        ? PrismaRuntime.JsonNull
        : (input.recipe as unknown as Prisma.InputJsonValue);
  }
  if (input.syncMeta !== undefined) {
    data.syncMetaJson =
      input.syncMeta === null
        ? PrismaRuntime.JsonNull
        : (input.syncMeta as unknown as Prisma.InputJsonValue);
  }
  if (input.sourceBindings !== undefined) {
    data.sourceBindingsJson = input.sourceBindings as unknown as Prisma.InputJsonValue;
  }

  const row = await getPrisma().masterTable.update({
    where: { id: project.masterTable.id },
    data,
  });
  return toMasterTable(row);
}

/** Impor sheet ke master table — timpa isi saat `replace` true atau master masih kosong. */
export async function importSheetIntoMasterTable(
  userId: string,
  projectId: string,
  sheetData: SheetData,
  options?: { replace?: boolean }
): Promise<MasterTable | null> {
  await ensureProjectRemake(userId, projectId);

  const existing = await getMasterTable(userId, projectId);
  if (!existing) return null;

  const replace = options?.replace ?? existing.rows.length === 0;
  if (!replace && existing.rows.length > 0) {
    return existing;
  }

  const payload = sheetDataToMasterImport(sheetData);
  const columns = preserveColumnUiPrefs(payload.columns, existing.columns);
  const sheetUrls = sheetData.sourceUrl?.trim() ? [sheetData.sourceUrl.trim()] : [];

  const bindings =
    sheetUrls.length > 0
      ? sheetUrls.map((url, i) => ({
          type: "google_sheet" as const,
          url,
          label: sheetUrls.length > 1 ? `Sheet ${i + 1}` : "Sheet utama",
        }))
      : existing.sourceBindings;

  return updateMasterTable(userId, projectId, {
    columns,
    rows: payload.rows,
    recipe: payload.recipe,
    sourceBindings: bindings,
    syncMeta: {
      lastSyncedAt: new Date().toISOString(),
      openConflictCount: 0,
    },
  });
}

/** Gabungkan sheet (join / combine) lalu tulis ke master table. */
export async function composeMasterTableFromSheets(
  userId: string,
  projectId: string,
  input: MasterComposeInput,
  options?: { replace?: boolean }
): Promise<MasterTable | null> {
  await ensureProjectRemake(userId, projectId);

  const { sheetData, recipe } = await composeSheetData(input);
  const payload = sheetDataToMasterImport(sheetData);
  const existing = await getMasterTable(userId, projectId);
  const columns = preserveColumnUiPrefs(payload.columns, existing?.columns ?? []);

  const bindings = input.urls.map((url, i) => ({
    type: "google_sheet" as const,
    url,
    label: input.urlLabels?.[url] ?? `Sheet ${i + 1}`,
  }));

  return updateMasterTable(userId, projectId, {
    columns,
    rows: payload.rows,
    recipe,
    sourceBindings: bindings,
    syncMeta: {
      lastSyncedAt: new Date().toISOString(),
      openConflictCount: 0,
    },
  });
}

const DB_JOIN_MASTER_MAX_ROWS = 5000;

type ProjectRow = {
  id: string;
  userId?: string;
  tableRelations: unknown;
  activeDbConnectionId: string | null;
};

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

async function loadDbJoinAsSheetData(
  userId: string,
  connectionId: string,
  relation: import("@/lib/sql-query-types").TableRelation
): Promise<SheetData> {
  const { getUserDbConnectionConfig } = await import("@/lib/db/user-connections");
  const { executeSqlQuery } = await import("@/lib/connectors/sql");
  const { relationToQuerySpec } = await import("@/lib/sql-query-types");
  const { analyzeSheetData } = await import("@/lib/analyzer");
  const { sqlSourceLabel, databaseTypeLabel, datasetSourceType } = await import(
    "@/lib/connectors/sql"
  );

  const config = await getUserDbConnectionConfig(userId, connectionId);
  if (!config) throw new Error("Koneksi database tidak ditemukan");

  const rows = await executeSqlQuery(
    config,
    relationToQuerySpec(relation),
    DB_JOIN_MASTER_MAX_ROWS,
    {
      includeJoinSource: true,
      ...(relation.outputColumns?.length
        ? { outputColumns: relation.outputColumns }
        : {}),
    }
  );

  const sourceUrl = `${sqlSourceLabel(config)}#join:${relation.alias}`;
  const sheetData = analyzeSheetData(rows, sourceUrl, undefined, {
    mergeMode: false,
    joinMode: true,
  });
  const dbLabel = databaseTypeLabel(config.type);
  const label = relation.label ?? relation.alias;
  if (sheetData.dataset) {
    sheetData.dataset.sourceType = datasetSourceType(config.type);
    sheetData.dataset.name = `${label} (${dbLabel} join)`;
  }
  return sheetData;
}

function relationFromDbJoinRecipe(
  config: Record<string, unknown>,
  binding?: SheetSourceBinding
): import("@/lib/sql-query-types").TableRelation | null {
  const baseTable = asString(config.baseTable);
  const joinTable = asString(config.joinTable);
  const leftKey = asString(config.leftKey);
  const rightKey = asString(config.rightKey);
  const alias = asString(config.alias) ?? binding?.relationAlias;
  if (!baseTable || !joinTable || !leftKey || !rightKey || !alias) return null;

  const rawType = asString(config.joinType) ?? "left";
  const joinType =
    rawType === "inner" || rawType === "right" || rawType === "full" || rawType === "left"
      ? rawType
      : "left";

  return {
    id: asString(config.relationId) ?? `resync_${alias}`,
    alias,
    label: binding?.label,
    baseTable,
    joins: [{ table: joinTable, leftKey, rightKey, joinType }],
    ...(asStringArray(config.outputColumns).length
      ? { outputColumns: asStringArray(config.outputColumns) }
      : {}),
  };
}

/** Muat ulang SheetData sumber master menurut recipe (import / join / combine). */
async function reloadMasterSourceSheetData(
  userId: string,
  project: ProjectRow,
  master: MasterTable
): Promise<SheetData> {
  const recipe = master.recipe;
  const kind = recipe?.kind ?? "import";
  const config = (recipe?.config ?? {}) as Record<string, unknown>;

  if (kind === "combine") {
    const urls = asStringArray(config.urls);
    const bindingUrls = master.sourceBindings
      .filter((b) => b.type === "google_sheet" && b.url)
      .map((b) => b.url!);
    const sheetUrls = urls.length >= 2 ? urls : bindingUrls;
    if (sheetUrls.length < 2) {
      throw new Error("Recipe combine tidak lengkap — butuh minimal 2 URL sheet");
    }
    const urlLabels: Record<string, string> = {};
    for (const b of master.sourceBindings) {
      if (b.type === "google_sheet" && b.url && b.label) urlLabels[b.url] = b.label;
    }
    const { sheetData } = await composeSheetData({
      operation: "combine",
      urls: sheetUrls,
      urlLabels,
    });
    return sheetData;
  }

  if (kind === "join") {
    if (asString(config.source) === "database") {
      const { normalizeTableRelations, isRelationExecutable } = await import(
        "@/lib/table-relations"
      );
      const binding = master.sourceBindings.find((b) => b.type === "database");
      const connectionId =
        asString(config.connectionId) ??
        binding?.connectionId ??
        project.activeDbConnectionId ??
        undefined;
      if (!connectionId) {
        throw new Error("Koneksi database untuk join tidak ditemukan pada recipe");
      }

      const alias = asString(config.alias) ?? binding?.relationAlias;
      const liveRelations = normalizeTableRelations(project.tableRelations);
      const relation =
        (alias ? liveRelations.find((r) => r.alias === alias) : undefined) ??
        relationFromDbJoinRecipe(config, binding) ??
        null;

      if (!relation || !isRelationExecutable(relation)) {
        throw new Error(
          "Recipe join database tidak lengkap — lengkapi relasi (tabel + kunci) lalu materialize ulang"
        );
      }

      return loadDbJoinAsSheetData(userId, connectionId, relation);
    }

    const leftUrl = asString(config.leftUrl);
    const rightUrl = asString(config.rightUrl);
    const leftKey = asString(config.leftKey);
    const rightKey = asString(config.rightKey);
    const joinTypeRaw = asString(config.joinType) ?? "left";
    if (!leftUrl || !rightUrl || !leftKey || !rightKey) {
      throw new Error("Recipe join sheet tidak lengkap — leftUrl/rightUrl/kunci wajib ada");
    }
    const joinType =
      joinTypeRaw === "inner" ||
      joinTypeRaw === "right" ||
      joinTypeRaw === "full" ||
      joinTypeRaw === "left"
        ? joinTypeRaw
        : "left";
    const outputColumns = asStringArray(config.outputColumns);
    const urlLabels: Record<string, string> = {};
    for (const b of master.sourceBindings) {
      if (b.type === "google_sheet" && b.url && b.label) urlLabels[b.url] = b.label;
    }
    const { sheetData } = await composeSheetData({
      operation: "join",
      urls: [leftUrl, rightUrl],
      urlLabels,
      join: {
        leftUrl,
        rightUrl,
        leftKey,
        rightKey,
        joinType,
        ...(outputColumns.length ? { outputColumns } : {}),
      },
    });
    return sheetData;
  }

  const sourceUrl = master.sourceBindings.find((b) => b.type === "google_sheet")?.url;
  if (!sourceUrl) {
    throw new Error("Tidak ada sumber sheet terikat untuk re-sync");
  }
  const label = master.sourceBindings.find((b) => b.url === sourceUrl)?.label;
  return loadSheetDataset(sourceUrl, label);
}

/** Materialize SQL table relation → Master Data (snapshot), dengan `_join_source`. */
export async function composeMasterTableFromDbRelation(
  userId: string,
  projectId: string,
  input: {
    relationId?: string;
    relationAlias?: string;
    /** Relasi inline (belum sempat disimpan ke project). */
    relation?: import("@/lib/sql-query-types").TableRelation;
    connectionId?: string;
  }
): Promise<MasterTable | null> {
  await ensureProjectRemake(userId, projectId);

  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
  });
  if (!project) return null;

  const { normalizeTableRelations, isRelationExecutable } = await import(
    "@/lib/table-relations"
  );

  let relation = input.relation ? normalizeTableRelations([input.relation])[0] : undefined;
  if (!relation) {
    const relations = normalizeTableRelations(project.tableRelations);
    relation = relations.find(
      (r) =>
        (input.relationId && r.id === input.relationId) ||
        (input.relationAlias && r.alias === input.relationAlias)
    );
  }
  if (!relation || !isRelationExecutable(relation)) {
    throw new Error("Relasi join tidak ditemukan atau belum lengkap (kunci wajib diisi)");
  }

  const connectionId =
    (typeof input.connectionId === "string" && input.connectionId.trim()) ||
    project.activeDbConnectionId;
  if (!connectionId) {
    throw new Error("Project belum punya koneksi database aktif");
  }

  const sheetData = await loadDbJoinAsSheetData(userId, connectionId, relation);
  const payload = sheetDataToMasterImport(sheetData);
  const existing = await getMasterTable(userId, projectId);
  const columns = preserveColumnUiPrefs(payload.columns, existing?.columns ?? []);
  const join = relation.joins[0];
  const label = relation.label ?? relation.alias;

  return updateMasterTable(userId, projectId, {
    columns,
    rows: payload.rows,
    recipe: {
      kind: "join",
      config: {
        source: "database",
        connectionId,
        alias: relation.alias,
        baseTable: relation.baseTable,
        leftKey: join?.leftKey,
        rightKey: join?.rightKey,
        joinType: join?.joinType ?? "left",
        joinTable: join?.table,
        ...(relation.outputColumns?.length
          ? { outputColumns: relation.outputColumns }
          : {}),
      },
    },
    sourceBindings: [
      {
        type: "database",
        connectionId,
        relationAlias: relation.alias,
        label,
      },
    ],
    syncMeta: {
      lastSyncedAt: new Date().toISOString(),
      openConflictCount: 0,
    },
  });
}

function toSyncConflict(row: {
  id: string;
  masterTableId: string;
  rowKey: string;
  columnKey: string;
  sourceValue: string | null;
  manualValue: string | null;
  status: string;
  resolvedValue: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}): MasterSyncConflict {
  return {
    id: row.id,
    masterTableId: row.masterTableId,
    rowKey: row.rowKey,
    columnKey: row.columnKey,
    sourceValue: row.sourceValue,
    manualValue: row.manualValue,
    status: row.status as MasterSyncConflict["status"],
    resolvedValue: row.resolvedValue,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listMasterSyncConflicts(
  userId: string,
  projectId: string,
  status: "open" | "resolved" = "open"
): Promise<MasterSyncConflict[]> {
  const master = await getMasterTable(userId, projectId);
  if (!master) return [];

  const rows = await getPrisma().syncConflict.findMany({
    where: { masterTableId: master.id, status },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toSyncConflict);
}

export interface ResyncResult {
  masterTable: MasterTable;
  conflicts: MasterSyncConflict[];
  appendedRowCount: number;
  newColumnKeys: string[];
}

/** Re-sync master dari sumber sesuai recipe (import / join sheet / join DB / combine). */
export async function resyncMasterTableFromSource(
  userId: string,
  projectId: string
): Promise<ResyncResult | null> {
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId },
    include: { masterTable: true },
  });
  if (!project?.masterTable) return null;

  const master = toMasterTable(project.masterTable);
  const sheetData = await reloadMasterSourceSheetData(userId, project, master);
  const plan = planResyncFromSheet(master.columns, master.rows, sheetData);
  if (plan.missingSourceColumnKeys.length > 0) {
    throw new Error(
      `Schema conflict: kolom hilang di sumber (${plan.missingSourceColumnKeys.join(", ")}). ` +
        "Perbaiki di sumber asli atau hapus kolom bermasalah dari master data."
    );
  }

  await getPrisma().$transaction(async (tx) => {
    await tx.syncConflict.deleteMany({
      where: { masterTableId: master.id, status: "open" },
    });

    if (plan.conflicts.length > 0) {
      await tx.syncConflict.createMany({
        data: plan.conflicts.map((c) => ({
          masterTableId: master.id,
          rowKey: c.rowKey,
          columnKey: c.columnKey,
          sourceValue: c.sourceValue,
          manualValue: c.manualValue,
          status: "open",
        })),
      });
    }

    await tx.masterTable.update({
      where: { id: master.id },
      data: {
        columnsJson: plan.columns as unknown as Prisma.InputJsonValue,
        rowsJson: ensureRowIds(
          recomputeDerivedColumns(plan.columns, plan.rows)
        ) as unknown as Prisma.InputJsonValue,
        syncMetaJson: {
          lastSyncedAt: new Date().toISOString(),
          openConflictCount: plan.conflicts.length,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  });

  const updated = await getMasterTable(userId, projectId);
  const conflicts = await listMasterSyncConflicts(userId, projectId, "open");
  if (!updated) return null;

  return {
    masterTable: updated,
    conflicts,
    appendedRowCount: plan.appendedRowCount,
    newColumnKeys: plan.newColumnKeys,
  };
}

export type ConflictResolutionAction = "source" | "manual" | "custom";

export interface ConflictResolutionInput {
  conflictId: string;
  action: ConflictResolutionAction;
  customValue?: string;
}

export async function resolveMasterSyncConflicts(
  userId: string,
  projectId: string,
  input: {
    resolutions?: ConflictResolutionInput[];
    bulk?: "all_source" | "all_manual";
    conflictIds?: string[];
  }
): Promise<{ masterTable: MasterTable; resolvedCount: number } | null> {
  const master = await getMasterTable(userId, projectId);
  if (!master) return null;

  let open = await getPrisma().syncConflict.findMany({
    where: { masterTableId: master.id, status: "open" },
  });

  if (input.conflictIds?.length) {
    const allowed = new Set(input.conflictIds);
    open = open.filter((c) => allowed.has(c.id));
  }

  const resolutions: Array<{
    conflictId: string;
    rowKey: string;
    columnKey: string;
    resolvedValue: string;
  }> = [];

  if (input.bulk === "all_source") {
    for (const c of open) {
      resolutions.push({
        conflictId: c.id,
        rowKey: c.rowKey,
        columnKey: c.columnKey,
        resolvedValue: c.sourceValue ?? "",
      });
    }
  } else if (input.bulk === "all_manual") {
    for (const c of open) {
      resolutions.push({
        conflictId: c.id,
        rowKey: c.rowKey,
        columnKey: c.columnKey,
        resolvedValue: c.manualValue ?? "",
      });
    }
  } else if (input.resolutions?.length) {
    const byId = new Map(open.map((c) => [c.id, c]));
    for (const r of input.resolutions) {
      const c = byId.get(r.conflictId);
      if (!c) continue;
      let value = c.manualValue ?? "";
      if (r.action === "source") value = c.sourceValue ?? "";
      else if (r.action === "manual") value = c.manualValue ?? "";
      else if (r.action === "custom") value = r.customValue ?? "";
      resolutions.push({
        conflictId: c.id,
        rowKey: c.rowKey,
        columnKey: c.columnKey,
        resolvedValue: value,
      });
    }
  }

  if (resolutions.length === 0) {
    return { masterTable: master, resolvedCount: 0 };
  }

  const nextRows = applyConflictResolutions(
    master.rows,
    resolutions.map((r) => ({
      rowKey: r.rowKey,
      columnKey: r.columnKey,
      resolvedValue: r.resolvedValue,
    }))
  );

  const now = new Date();

  await getPrisma().$transaction(async (tx) => {
    for (const r of resolutions) {
      await tx.syncConflict.update({
        where: { id: r.conflictId },
        data: {
          status: "resolved",
          resolvedValue: r.resolvedValue,
          resolvedAt: now,
        },
      });
    }

    const remainingOpen = await tx.syncConflict.count({
      where: { masterTableId: master.id, status: "open" },
    });

    await tx.masterTable.update({
      where: { id: master.id },
      data: {
        rowsJson: ensureRowIds(nextRows) as unknown as Prisma.InputJsonValue,
        syncMetaJson: {
          ...(master.syncMeta ?? {}),
          openConflictCount: remainingOpen,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  });

  const updated = await getMasterTable(userId, projectId);
  if (!updated) return null;

  return { masterTable: updated, resolvedCount: resolutions.length };
}
