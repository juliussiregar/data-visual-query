import type { ProjectRemakeState } from "./remake-types";
import type { SheetData } from "./types";
import { masterTableToSheetData } from "./master-table-import";

/** Master table adalah sumber utama widget overview setelah project dimigrasi. */
export function resolveOverviewDataSource(
  remakeState: ProjectRemakeState | null | undefined,
  sheetData: SheetData | null | undefined
): SheetData | null {
  if (remakeState?.migrated && remakeState.masterTable) {
    return masterTableToSheetData(
      remakeState.masterTable,
      sheetData?.sourceUrl ?? "master://local"
    );
  }
  return sheetData ?? null;
}

export function usesMasterTableAsSource(
  remakeState: ProjectRemakeState | null | undefined
): boolean {
  return Boolean(remakeState?.migrated && remakeState.masterTable);
}
