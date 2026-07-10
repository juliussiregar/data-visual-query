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
  return value
    .filter(
      (b): b is SheetSourceBinding =>
        typeof b === "object" &&
        b !== null &&
        (b as SheetSourceBinding).type === "google_sheet" &&
        typeof (b as SheetSourceBinding).url === "string"
    )
    .map((b) => ({ type: "google_sheet", url: b.url.trim(), label: b.label }));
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
    columns: payload.columns,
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

  const bindings = input.urls.map((url, i) => ({
    type: "google_sheet" as const,
    url,
    label: input.urlLabels?.[url] ?? `Sheet ${i + 1}`,
  }));

  return updateMasterTable(userId, projectId, {
    columns: payload.columns,
    rows: payload.rows,
    recipe,
    sourceBindings: bindings,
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

/** Re-sync dari sheet sumber pertama (recipe import / binding tunggal). */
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
  const sourceUrl = master.sourceBindings[0]?.url;
  if (!sourceUrl) {
    throw new Error("Tidak ada sumber sheet terikat untuk re-sync");
  }

  if (master.recipe?.kind === "join" || master.recipe?.kind === "combine") {
    throw new Error(
      "Re-sync otomatis belum didukung untuk hasil join/combine — impor ulang dari sheet tunggal dulu"
    );
  }

  const sheetData = await loadSheetDataset(
    sourceUrl,
    master.sourceBindings[0]?.label
  );
  const plan = planResyncFromSheet(master.columns, master.rows, sheetData);
  if (plan.missingSourceColumnKeys.length > 0) {
    throw new Error(
      `Schema conflict: kolom hilang di spreadsheet sumber (${plan.missingSourceColumnKeys.join(", ")}). ` +
        "Perbaiki di spreadsheet asli atau hapus kolom bermasalah dari master data."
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
        rowsJson: ensureRowIds(recomputeDerivedColumns(plan.columns, plan.rows)) as unknown as Prisma.InputJsonValue,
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
