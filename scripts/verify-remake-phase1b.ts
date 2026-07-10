/**
 * Evaluasi Fase 1.2 — join (semua tipe) + combine.
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

import { analyzeSheetData } from "../src/lib/analyzer";
import { joinSheetDataSets } from "../src/lib/join-sheets";
import { mergeSheetDataSet } from "../src/lib/merge-sheets";
import { composeSheetData } from "../src/lib/master-table-compose";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

function mk(rows: Record<string, string>[], name: string) {
  return analyzeSheetData(rows, `https://sheet.test/${name}`);
}

async function main() {
  console.log("=== Evaluasi Fase 1.2 ===\n");

  const left = mk(
    [
      { id: "1", nama: "A" },
      { id: "2", nama: "B" },
      { id: "3", nama: "C" },
    ],
    "left"
  );
  const right = mk(
    [
      { id: "1", skor: "10" },
      { id: "4", skor: "40" },
    ],
    "right"
  );

  const inner = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "inner",
  });
  assert(inner.rows.length === 1, `inner: harus 1 baris, dapat ${inner.rows.length}`);
  console.log("  ✓ Join inner");

  const leftJoin = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "left",
  });
  assert(leftJoin.rows.length === 3, `left: harus 3 baris, dapat ${leftJoin.rows.length}`);
  console.log("  ✓ Join left");

  const rightJoin = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "right",
  });
  assert(rightJoin.rows.length === 2, `right: harus 2 baris, dapat ${rightJoin.rows.length}`);
  console.log("  ✓ Join right");

  const full = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "full",
  });
  assert(full.rows.length === 4, `full: harus 4 baris, dapat ${full.rows.length}`);
  console.log("  ✓ Join full outer");

  const ds1 = mk([{ a: "1", x: "foo" }], "a");
  const ds2 = mk([{ a: "2", y: "bar" }], "b");
  const combined = mergeSheetDataSet([ds1, ds2]);
  assert(combined.rows.length === 2, "combine 2 baris");
  assert(combined.columns.some((c) => c.key === "x"), "combine punya kolom x");
  console.log("  ✓ Combine append");

  // composeSheetData with mock — skip network, test join path via direct join already done

  console.log("\n✅ Fase 1.2 unit lulus — uji manual: Master Data → Join / Combine");
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
