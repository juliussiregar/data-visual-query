"use client";

import { useCallback, useEffect, useRef } from "react";
import type { DashboardLayout } from "@/lib/types";
import { saveOverviewLayout } from "@/lib/remake-storage";

export type LayoutSyncStatus = "synced" | "dirty" | "saving" | "error";

/** Autosave layout ke Overview (bukan project.layout legacy). */
export function useOverviewLayoutAutoSave(
  layout: DashboardLayout | null,
  enabled: boolean,
  projectId: string | null | undefined,
  overviewId: string | null | undefined,
  onStatusChange: (status: LayoutSyncStatus) => void
) {
  const lastSavedRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const persist = useCallback(async () => {
    const current = layoutRef.current;
    if (!current || !projectId || !overviewId) return;
    onStatusChange("saving");
    const ok = await saveOverviewLayout(projectId, overviewId, current);
    if (ok) {
      lastSavedRef.current = JSON.stringify(current);
      onStatusChange("synced");
    } else {
      onStatusChange("error");
    }
  }, [onStatusChange, projectId, overviewId]);

  useEffect(() => {
    lastSavedRef.current = null;
  }, [projectId, overviewId]);

  useEffect(() => {
    if (!layout || !enabled || !projectId || !overviewId) return;

    const serialized = JSON.stringify(layout);
    if (lastSavedRef.current === null) {
      lastSavedRef.current = serialized;
      onStatusChange("synced");
      return;
    }
    if (serialized === lastSavedRef.current) return;

    onStatusChange("dirty");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void persist();
    }, 1500);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [layout, enabled, persist, onStatusChange, projectId, overviewId]);

  const flushSave = useCallback(
    async (override?: DashboardLayout) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const toSave = override ?? layoutRef.current;
      if (!toSave || !projectId || !overviewId) return false;
      onStatusChange("saving");
      const ok = await saveOverviewLayout(projectId, overviewId, toSave);
      if (ok) {
        lastSavedRef.current = JSON.stringify(toSave);
        onStatusChange("synced");
      } else {
        onStatusChange("error");
      }
      return ok;
    },
    [onStatusChange, projectId, overviewId]
  );

  return { flushSave };
}
