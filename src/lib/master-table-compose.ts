import { analyzeSheetData } from "./analyzer";
import { joinSheetDataSets, type JoinConfig, type JoinType } from "./join-sheets";
import { mergeSheetDataSet } from "./merge-sheets";
import { fetchSheetData } from "./sheets";
import type { SheetData } from "./types";
import type { MasterTableRecipe } from "./remake-types";

export interface MasterComposeJoinInput {
  leftUrl: string;
  rightUrl: string;
  leftKey: string;
  rightKey: string;
  joinType: JoinType;
  /** Columns to keep in the joined master table (keys always included). */
  outputColumns?: string[];
}

export interface MasterComposeInput {
  operation: "join" | "combine";
  urls: string[];
  join?: MasterComposeJoinInput;
  urlLabels?: Record<string, string>;
}

export async function loadSheetDataset(
  url: string,
  label?: string
): Promise<SheetData> {
  const rows = await fetchSheetData(url);
  return analyzeSheetData(rows, url, undefined, { displayName: label });
}

export async function composeSheetData(input: MasterComposeInput): Promise<{
  sheetData: SheetData;
  recipe: MasterTableRecipe;
}> {
  const labels = input.urlLabels ?? {};
  const datasets = await Promise.all(
    input.urls.map((url) => loadSheetDataset(url, labels[url]))
  );

  if (input.operation === "combine") {
    if (datasets.length < 2) {
      throw new Error("Combine membutuhkan minimal 2 sheet");
    }
    const merged = mergeSheetDataSet(datasets, labels);
    return {
      sheetData: merged,
      recipe: {
        kind: "combine",
        config: { urls: input.urls, mode: "append_rows" },
      },
    };
  }

  const join = input.join;
  if (!join) throw new Error("Konfigurasi join wajib");
  if (datasets.length < 2) throw new Error("Join membutuhkan 2 sheet");

  const left = datasets.find((d) => d.sourceUrl === join.leftUrl) ?? datasets[0];
  const right = datasets.find((d) => d.sourceUrl === join.rightUrl) ?? datasets[1];

  const joined = joinSheetDataSets(left, right, {
    leftKey: join.leftKey,
    rightKey: join.rightKey,
    joinType: join.joinType,
    outputColumns: join.outputColumns,
  });

  return {
    sheetData: joined,
    recipe: {
      kind: "join",
      config: {
        leftUrl: join.leftUrl,
        rightUrl: join.rightUrl,
        leftKey: join.leftKey,
        rightKey: join.rightKey,
        joinType: join.joinType,
        ...(join.outputColumns?.length ? { outputColumns: join.outputColumns } : {}),
      },
    },
  };
}
