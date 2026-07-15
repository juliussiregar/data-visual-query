import type { MasterTable, ProjectOverview, ProjectRemakeState, OverviewFilters } from "./remake-types";
import type { DashboardLayout, SheetData } from "./types";

export async function ensureProjectRemake(projectId: string): Promise<ProjectRemakeState | null> {
  try {
    const res = await fetch(`/api/user/projects/${encodeURIComponent(projectId)}/remake`, {
      method: "POST",
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.remake ?? null;
  } catch {
    return null;
  }
}

export async function fetchProjectRemake(projectId: string): Promise<ProjectRemakeState | null> {
  try {
    const res = await fetch(`/api/user/projects/${encodeURIComponent(projectId)}/remake`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.remake ?? null;
  } catch {
    return null;
  }
}

export async function fetchMasterTable(projectId: string): Promise<MasterTable | null> {
  try {
    const res = await fetch(`/api/user/projects/${encodeURIComponent(projectId)}/master-table`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.masterTable ?? null;
  } catch {
    return null;
  }
}

export async function saveMasterTable(
  projectId: string,
  patch: {
    columns?: MasterTable["columns"];
    rows?: MasterTable["rows"];
    syncMeta?: MasterTable["syncMeta"];
  }
): Promise<MasterTable | null> {
  try {
    const res = await fetch(`/api/user/projects/${encodeURIComponent(projectId)}/master-table`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.masterTable ?? null;
  } catch {
    return null;
  }
}

export async function importMasterTableFromSheet(
  projectId: string,
  sheetData: SheetData,
  replace = false
): Promise<MasterTable | null> {
  try {
    const res = await fetch(`/api/user/projects/${encodeURIComponent(projectId)}/master-table`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheetData, replace }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.masterTable ?? null;
  } catch {
    return null;
  }
}

export interface ComposeMasterInput {
  operation: "join" | "combine";
  urls: string[];
  urlLabels?: Record<string, string>;
  join?: {
    leftUrl: string;
    rightUrl: string;
    leftKey: string;
    rightKey: string;
    joinType: "inner" | "left" | "right" | "full";
    outputColumns?: string[];
  };
}

export async function composeMasterTable(
  projectId: string,
  input: ComposeMasterInput
): Promise<MasterTable | null> {
  try {
    const res = await fetch(
      `/api/user/projects/${encodeURIComponent(projectId)}/master-table/compose`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, replace: true }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof json.error === "string" ? json.error : "Gagal compose");
    }
    return json.masterTable ?? null;
  } catch (error) {
    if (error instanceof Error) throw error;
    return null;
  }
}

export async function composeMasterTableFromDbJoin(
  projectId: string,
  input: {
    relationId?: string;
    relationAlias?: string;
    relation?: import("./sql-query-types").TableRelation;
    connectionId?: string;
  }
): Promise<MasterTable | null> {
  const res = await fetch(
    `/api/user/projects/${encodeURIComponent(projectId)}/master-table/compose-db-join`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof json.error === "string" ? json.error : "Gagal materialize join DB");
  }
  return json.masterTable ?? null;
}

export async function resyncMasterTable(projectId: string) {
  const res = await fetch(
    `/api/user/projects/${encodeURIComponent(projectId)}/master-table/resync`,
    { method: "POST" }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof json.error === "string" ? json.error : "Gagal re-sync");
  }
  return json as {
    masterTable: MasterTable;
    conflicts: import("./remake-types").MasterSyncConflict[];
    appendedRowCount: number;
    newColumnKeys: string[];
  };
}

export async function fetchMasterConflicts(projectId: string, status: "open" | "resolved" = "open") {
  const res = await fetch(
    `/api/user/projects/${encodeURIComponent(projectId)}/master-table/conflicts?status=${status}`
  );
  if (!res.ok) return [];
  const json = await res.json();
  return (json.conflicts ?? []) as import("./remake-types").MasterSyncConflict[];
}

export async function resolveMasterConflicts(
  projectId: string,
  body: {
    resolutions?: Array<{
      conflictId: string;
      action: "source" | "manual" | "custom";
      customValue?: string;
    }>;
    bulk?: "all_source" | "all_manual";
    conflictIds?: string[];
  }
) {
  const res = await fetch(
    `/api/user/projects/${encodeURIComponent(projectId)}/master-table/conflicts/resolve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof json.error === "string" ? json.error : "Gagal resolve");
  }
  return json as { masterTable: MasterTable; resolvedCount: number };
}

export async function createProjectOverview(
  projectId: string,
  name?: string
): Promise<ProjectOverview | null> {
  try {
    const res = await fetch(`/api/user/projects/${encodeURIComponent(projectId)}/overviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name ?? "Overview Baru" }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.overview ?? null;
  } catch {
    return null;
  }
}

export async function updateProjectOverviewClient(
  projectId: string,
  overviewId: string,
  patch: { name?: string; layout?: DashboardLayout | null; filters?: OverviewFilters }
): Promise<ProjectOverview | null> {
  try {
    const res = await fetch(
      `/api/user/projects/${encodeURIComponent(projectId)}/overviews/${encodeURIComponent(overviewId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.overview ?? null;
  } catch {
    return null;
  }
}

export async function deleteProjectOverviewClient(
  projectId: string,
  overviewId: string
): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/user/projects/${encodeURIComponent(projectId)}/overviews/${encodeURIComponent(overviewId)}`,
      { method: "DELETE" }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function saveOverviewLayout(
  projectId: string,
  overviewId: string,
  layout: DashboardLayout
): Promise<boolean> {
  const overview = await updateProjectOverviewClient(projectId, overviewId, {
    layout: { ...layout, updatedAt: new Date().toISOString() },
  });
  return Boolean(overview);
}
