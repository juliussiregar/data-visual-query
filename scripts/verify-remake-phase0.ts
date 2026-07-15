/**
 * Evaluasi Fase 0 — fondasi remake (schema, migrasi, idempotency).
 *
 *   docker compose up -d db
 *   npm run db:migrate
 *   npm run verify:remake-phase0
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

import { PrismaClient } from "@prisma/client";
import {
  ensureProjectRemake,
  getProjectRemakeState,
} from "../src/lib/db/project-remake";
import { createUserProject, deleteUserProject } from "../src/lib/db/projects";

const prisma = new PrismaClient();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  console.log("=== Verify Remake Phase 0 ===\n");

  const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
  assert(user, "Tidak ada user di DB — jalankan npm run db:seed");

  const project = await createUserProject(user.id, `Phase0 Test ${Date.now()}`, null, {
    sheetUrls: ["https://docs.google.com/spreadsheets/d/test-phase0/edit"],
    layout: {
      version: 1,
      widgets: [],
      charts: [],
      updatedAt: new Date().toISOString(),
    },
  });

  try {
    assert(!project.layout || project.layout.version === 1, "Project fixture layout invalid");

    const before = await getProjectRemakeState(user.id, project.id);
    assert(before, "getProjectRemakeState harus return state");
    assert(before.migrated === false, "Project baru belum boleh migrated");

    const first = await ensureProjectRemake(user.id, project.id);
    assert(first, "ensureProjectRemake pertama gagal");
    assert(first.migrated === true, "Harus migrated setelah ensure");
    assert(first.overviews.length === 1, "Harus punya 1 overview default");
    assert(first.masterTable !== null, "Harus punya master table");
    assert(first.members.length >= 1, "Harus punya minimal 1 member");
    assert(
      first.members.some((m) => m.userId === user.id && m.role === "owner"),
      "Owner harus user pembuat project"
    );
    assert(
      first.masterTable!.sourceBindings.length === 1,
      "Source binding harus dari sheetUrls"
    );

    const second = await ensureProjectRemake(user.id, project.id);
    assert(second, "ensureProjectRemake kedua gagal");
    assert(second.overviews.length === 1, "Idempotent: tetap 1 overview");
    assert(second.members.length === first.members.length, "Idempotent: member count sama");

    const overview = await prisma.overview.findFirst({
      where: { projectId: project.id },
    });
    assert(overview, "Overview row harus ada di DB");
    assert(overview.layoutJson !== null, "Layout lama harus tersalin ke overview");

    console.log("✓ Schema & migrasi OK");
    console.log("✓ ensureProjectRemake idempotent");
    console.log("✓ Owner, master table, overview default OK");
    console.log("✓ Layout legacy tersalin\n");
    console.log("Manual checklist: lihat docs/PHASE_0_SPEC.md");
  } finally {
    await deleteUserProject(user.id, project.id);
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
