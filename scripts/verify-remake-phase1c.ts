/**
 * Evaluasi Fase 1b — re-sync & resolusi konflik.
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

import { analyzeSheetData } from "../src/lib/analyzer";
import { MASTER_ROW_ID, MASTER_SOURCE_INDEX } from "../src/lib/master-table-import";
import {
  planResyncFromSheet,
  applyConflictResolutions,
  mergeSourceColumns,
} from "../src/lib/master-table-sync";
import {
  importSheetIntoMasterTable,
} from "../src/lib/db/project-remake";
import {
  createUserProject,
  deleteUserProject,
} from "../src/lib/db/projects";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

function sheet(rows: Record<string, string>[]) {
  return analyzeSheetData(rows, "https://sheet.test/sync");
}

async function main() {
  console.log("=== Evaluasi Fase 1b ===\n");

  const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
  assert(user, "User tidak ada");

  const source = sheet([
    { id: "1", nama: "Alice", skor: "90" },
    { id: "2", nama: "Bob", skor: "80" },
    { id: "3", nama: "Carol", skor: "70" },
  ]);

  const project = await createUserProject(user.id, `Phase1b ${Date.now()}`, null, {
    sheetUrls: ["https://sheet.test/sync"],
  });

  try {
    const imported = await importSheetIntoMasterTable(user.id, project.id, source, {
      replace: true,
    });
    assert(imported?.rows.length === 3, "import 3 rows");
    assert(imported?.rows[0]?.[MASTER_SOURCE_INDEX] === "0", "source index set");
    console.log("  ✓ Import dengan _source_index");

    const edited = imported!.rows.map((r, i) =>
      i === 0 ? { ...r, skor: "99" } : r
    );
    const plan = planResyncFromSheet(imported!.columns, edited, source);
    assert(plan.conflicts.length === 1, `1 konflik, dapat ${plan.conflicts.length}`);
    assert(plan.conflicts[0]?.columnKey === "skor", "konflik di kolom skor");
    console.log("  ✓ Deteksi konflik re-sync");

    const updatedSource = sheet([
      { id: "1", nama: "Alice", skor: "90" },
      { id: "2", nama: "Bob", skor: "80" },
      { id: "3", nama: "Carol", skor: "70" },
      { id: "4", nama: "Dan", skor: "60" },
    ]);
    const plan2 = planResyncFromSheet(imported!.columns, edited, updatedSource);
    assert(plan2.appendedRowCount === 1, "baris baru dari sumber");
    console.log("  ✓ Append baris baru dari sumber");

    const withNewCol = sheet([
      { id: "1", nama: "Alice", skor: "90", kota: "Jakarta" },
      { id: "2", nama: "Bob", skor: "80", kota: "Bandung" },
      { id: "3", nama: "Carol", skor: "70", kota: "Surabaya" },
    ]);
    const merged = mergeSourceColumns(imported!.columns, withNewCol);
    assert(merged.newKeys.includes("kota"), "kolom baru kota");
    console.log("  ✓ Kolom baru otomatis ditambahkan");

    const resolved = applyConflictResolutions(edited, [
      {
        rowKey: edited[0]![MASTER_ROW_ID],
        columnKey: "skor",
        resolvedValue: "90",
      },
    ]);
    assert(resolved[0]?.skor === "90", "resolve terapkan nilai");
    console.log("  ✓ Apply resolusi konflik");

    console.log("\n✅ Fase 1b unit lulus — uji manual: Re-sync di Master Data");
  } finally {
    await deleteUserProject(user.id, project.id);
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
