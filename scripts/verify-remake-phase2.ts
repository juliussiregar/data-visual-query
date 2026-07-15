/**
 * Evaluasi Fase 2 — multi-overview, filter per overview, layout per overview.
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

import {
  ensureProjectRemake,
  createProjectOverview,
  updateProjectOverview,
  deleteProjectOverview,
  listProjectOverviews,
} from "../src/lib/db/project-remake";
import { createUserProject, deleteUserProject } from "../src/lib/db/projects";
import { createDefaultLayout } from "../src/lib/layout";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

async function main() {
  console.log("=== Evaluasi Fase 2 ===\n");

  const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
  assert(user, "User tidak ada");

  const project = await createUserProject(user.id, `Phase2 ${Date.now()}`, null, {
    sheetUrls: ["https://sheet.test/phase2"],
  });

  try {
    const migrated = await ensureProjectRemake(user.id, project.id);
    assert(migrated?.overviews.length === 1, "satu overview awal setelah migrasi");
    console.log("  ✓ Migrasi remake dengan 1 overview");

    const first = migrated!.overviews[0]!;
    const layout = createDefaultLayout(project.sheetUrls);
    layout.widgets = [
      {
        id: "w1",
        type: "stat",
        title: "Test",
        visible: true,
        order: 1,
        visualShape: "stat",
      },
    ];
    const withLayout = await updateProjectOverview(user.id, project.id, first.id, {
      layout,
      filters: { status: "Aktif" },
      name: "Overview Utama",
    });
    assert(withLayout?.name === "Overview Utama", "rename overview");
    assert(withLayout?.filters.status === "Aktif", "simpan filter");
    assert(withLayout?.layout?.widgets.length === 1, "simpan layout per overview");
    console.log("  ✓ PATCH overview (nama, layout, filter)");

    const second = await createProjectOverview(user.id, project.id, "Overview Kedua");
    assert(second?.layout === null, "overview baru kosong (layout null)");
    console.log("  ✓ Buat overview kedua (kosong)");

    const list = await listProjectOverviews(user.id, project.id);
    assert(list.length === 2, "dua overview terdaftar");
    console.log("  ✓ List overview");

    const deleted = await deleteProjectOverview(user.id, project.id, second!.id);
    assert(deleted, "hapus overview kedua");
    const afterDelete = await listProjectOverviews(user.id, project.id);
    assert(afterDelete.length === 1, "sisa satu overview");
    console.log("  ✓ Hapus overview (min 1 tetap ada)");

    const blocked = await deleteProjectOverview(user.id, project.id, first.id);
    assert(!blocked, "tidak boleh hapus overview terakhir");
    console.log("  ✓ Lindungi overview terakhir");

    console.log("\n=== Fase 2: SEMUA LOLOS ===\n");
  } finally {
    await deleteUserProject(user.id, project.id);
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
