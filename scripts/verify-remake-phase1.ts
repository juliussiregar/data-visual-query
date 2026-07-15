/**
 * Evaluasi Fase 1.1 — import sheet ke master table + edit dasar.
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

import { analyzeSheetData } from "../src/lib/analyzer";
import { sheetDataToMasterImport, MASTER_ROW_ID, masterTableToSheetData } from "../src/lib/master-table-import";
import {
  createUserProject,
  deleteUserProject,
} from "../src/lib/db/projects";
import {
  ensureProjectRemake,
  getMasterTable,
  importSheetIntoMasterTable,
  updateMasterTable,
} from "../src/lib/db/project-remake";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

async function main() {
  console.log("=== Evaluasi Fase 1.1 ===\n");

  const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
  assert(user, "User tidak ada — npm run db:seed");

  const sample = analyzeSheetData(
    [
      { nama: "Alice", skor: "90", kota: "Jakarta" },
      { nama: "Bob", skor: "75", kota: "Bandung" },
    ],
    "https://docs.google.com/spreadsheets/d/test-phase11/edit"
  );

  const project = await createUserProject(user.id, `Phase1.1 ${Date.now()}`, null, {
    sheetUrls: ["https://docs.google.com/spreadsheets/d/test-phase11/edit"],
  });

  try {
    await ensureProjectRemake(user.id, project.id);

    const imported = await importSheetIntoMasterTable(user.id, project.id, sample);
    assert(imported, "import gagal");
    assert(imported!.rows.length === 2, `harus 2 baris, dapat ${imported!.rows.length}`);
    assert(imported!.columns.length === 3, `harus 3 kolom, dapat ${imported!.columns.length}`);
    assert(imported!.rows.every((r) => r[MASTER_ROW_ID]), "setiap baris punya _row_id");
    console.log("  ✓ Import sheet → master table");

    const skip = await importSheetIntoMasterTable(user.id, project.id, sample, { replace: false });
    assert(skip?.rows.length === 2, "import non-replace harus skip");
    console.log("  ✓ Import skip jika sudah ada data");

    const patched = await updateMasterTable(user.id, project.id, {
      rows: imported!.rows.map((r, i) =>
        i === 0 ? { ...r, skor: "99" } : r
      ),
    });
    assert(patched?.rows[0]?.skor === "99", "patch row gagal");
    console.log("  ✓ PATCH baris tersimpan");

    const payload = sheetDataToMasterImport(sample);
    assert(payload.columns.length === 3, "sheetDataToMasterImport kolom");
    console.log("  ✓ sheetDataToMasterImport unit");

    const loaded = await getMasterTable(user.id, project.id);
    assert(loaded?.rows[0]?.skor === "99", "persist ke DB");
    console.log("  ✓ Data persist di DB");

    const asSheet = masterTableToSheetData(loaded!);
    assert(asSheet.rows.length === 2, "masterTableToSheetData rows");
    assert(!asSheet.columns.some((c) => c.key.startsWith("_")), "tanpa kolom sistem");
    console.log("  ✓ masterTableToSheetData untuk dashboard");

    console.log("\n✅ Fase 1.1 lulus — uji manual: tab Master Data di browser");
  } finally {
    await deleteUserProject(user.id, project.id);
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
