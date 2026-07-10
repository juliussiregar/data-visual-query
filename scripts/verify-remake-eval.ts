/**
 * Evaluasi lengkap Fase 0 — DB, API, migrasi, regresi dasar.
 *
 * Prasyarat: PostgreSQL lokal aktif, npm run dev di port 3000.
 *   npm run verify:remake-eval
 */
import { loadEnvFile, buildDatabaseUrl } from "./load-env.mjs";

loadEnvFile();
process.env.DATABASE_URL = buildDatabaseUrl().url;

const BASE = process.env.VERIFY_APP_URL ?? "http://localhost:3000";

type Check = { name: string; ok: boolean; detail: string };

const checks: Check[] = [];

function pass(name: string, detail = "OK") {
  checks.push({ name, ok: true, detail });
  console.log(`  ✓ ${name}${detail !== "OK" ? ` — ${detail}` : ""}`);
}

function fail(name: string, detail: string) {
  checks.push({ name, ok: false, detail });
  console.log(`  ✗ ${name} — ${detail}`);
}

async function main() {
  console.log("=== Evaluasi Fase 0 (Lengkap) ===\n");

  // ── 1. Database ──────────────────────────────────────────────────────────
  console.log("1. Database lokal");
  try {
    const { PrismaClient } = await import("@prisma/client");
    const prisma = new PrismaClient();
    await prisma.$connect();

    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
    `;
    const names = tables.map((t) => t.tablename);
    const required = [
      "users",
      "projects",
      "master_tables",
      "overviews",
      "project_members",
      "sync_conflicts",
    ];
    for (const t of required) {
      if (names.includes(t)) pass(`Tabel ${t} ada`);
      else fail(`Tabel ${t} ada`, "tidak ditemukan");
    }

    const migrations = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count FROM "_prisma_migrations"
    `;
    const migCount = Number(migrations[0]?.count ?? 0);
    if (migCount >= 9) pass("Migration terapply", `${migCount} migration`);
    else fail("Migration terapply", `hanya ${migCount}`);

    const userCount = await prisma.user.count();
    if (userCount >= 1) pass("Seed user ada", `${userCount} user`);
    else fail("Seed user ada", "0 user — jalankan npm run db:seed");

    await prisma.$disconnect();
  } catch (err) {
    fail("Koneksi database", err instanceof Error ? err.message : String(err));
  }

  // ── 2. TypeScript ────────────────────────────────────────────────────────
  console.log("\n2. Build / typecheck");
  const { execSync } = await import("node:child_process");
  try {
    execSync("npx tsc --noEmit", { stdio: "pipe" });
    pass("TypeScript compile");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    fail("TypeScript compile", msg.slice(0, 200));
  }

  // ── 3. Unit migrasi (idempotent) ─────────────────────────────────────────
  console.log("\n3. Logika migrasi remake");
  try {
    const { ensureProjectRemake, getProjectRemakeState } = await import(
      "../src/lib/db/project-remake"
    );
    const { createUserProject, deleteUserProject } = await import("../src/lib/db/projects");
    const { PrismaClient } = await import("@prisma/client");
    const prisma = new PrismaClient();
    const user = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
    if (!user) {
      fail("ensureProjectRemake idempotent", "tidak ada user");
    } else {
      const project = await createUserProject(user.id, `Eval ${Date.now()}`, null, {
        sheetUrls: ["https://docs.google.com/spreadsheets/d/eval-test/edit"],
      });
      try {
        const a = await ensureProjectRemake(user.id, project.id);
        const b = await ensureProjectRemake(user.id, project.id);
        if (a?.migrated && b?.overviews.length === 1) {
          pass("ensureProjectRemake idempotent");
        } else {
          fail("ensureProjectRemake idempotent", "hasil tidak sesuai");
        }
        if (a?.members.some((m) => m.role === "owner")) pass("Owner member dibuat");
        else fail("Owner member dibuat", "tidak ada owner");
        if (a?.masterTable) pass("Master table dibuat");
        else fail("Master table dibuat", "null");
      } finally {
        await deleteUserProject(user.id, project.id);
      }
    }
    await prisma.$disconnect();
  } catch (err) {
    fail("Logika migrasi", err instanceof Error ? err.message : String(err));
  }

  // ── 4. API (butuh dev server) ─────────────────────────────────────────────
  console.log("\n4. API HTTP (dev server)");
  let cookie = "";

  try {
    const health = await fetch(`${BASE}/`);
    if (health.ok) pass("App merespons", `GET / → ${health.status}`);
    else fail("App merespons", `status ${health.status}`);
  } catch {
    fail("App merespons", `tidak bisa reach ${BASE} — jalankan npm run dev`);
  }

  try {
    const loginRes = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin123" }),
    });
    const loginJson = await loginRes.json().catch(() => ({}));
    if (loginRes.ok && loginJson.user?.username === "admin") {
      pass("Login admin", loginJson.user.username);
      const setCookie = loginRes.headers.get("set-cookie") ?? "";
      cookie = setCookie.split(";")[0] ?? "";
    } else {
      fail("Login admin", loginJson.error ?? `status ${loginRes.status}`);
    }
  } catch (err) {
    fail("Login admin", err instanceof Error ? err.message : String(err));
  }

  if (cookie) {
    const headers = { Cookie: cookie, "Content-Type": "application/json" };

    const meRes = await fetch(`${BASE}/api/auth/me`, { headers });
    if (meRes.ok) pass("GET /api/auth/me");
    else fail("GET /api/auth/me", `status ${meRes.status}`);

    const projRes = await fetch(`${BASE}/api/user/projects`, { headers });
    const projJson = await projRes.json().catch(() => ({}));
    if (projRes.ok) pass("GET /api/user/projects", `${projJson.projects?.length ?? 0} project`);
    else fail("GET /api/user/projects", projJson.error ?? `status ${projRes.status}`);

    const createRes = await fetch(`${BASE}/api/user/projects`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: `Eval API ${Date.now()}` }),
    });
    const createJson = await createRes.json().catch(() => ({}));
    const projectId = createJson.project?.id as string | undefined;
    if (createRes.ok && projectId) {
      pass("POST /api/user/projects", projectId.slice(0, 8) + "…");

      const remakeRes = await fetch(`${BASE}/api/user/projects/${projectId}/remake`, {
        method: "POST",
        headers,
      });
      const remakeJson = await remakeRes.json().catch(() => ({}));
      if (remakeRes.ok && remakeJson.remake?.migrated) {
        pass("POST /remake migrate", `${remakeJson.remake.overviews?.length ?? 0} overview`);
      } else {
        fail("POST /remake migrate", remakeJson.error ?? `status ${remakeRes.status}`);
      }

      const ovRes = await fetch(`${BASE}/api/user/projects/${projectId}/overviews`, { headers });
      const ovJson = await ovRes.json().catch(() => ({}));
      if (ovRes.ok && Array.isArray(ovJson.overviews)) {
        pass("GET /overviews", `${ovJson.overviews.length} overview`);
      } else {
        fail("GET /overviews", ovJson.error ?? `status ${ovRes.status}`);
      }

      await fetch(`${BASE}/api/user/projects/${projectId}`, { method: "DELETE", headers });
    } else {
      fail("POST /api/user/projects", createJson.error ?? `status ${createRes.status}`);
    }

    const srcRes = await fetch(`${BASE}/api/user/db-connections`, { headers });
    if (srcRes.ok) pass("GET /api/user/db-connections");
    else fail("GET /api/user/db-connections", `status ${srcRes.status}`);
  }

  // ── 5. Navigasi (statis) ─────────────────────────────────────────────────
  console.log("\n5. Konfigurasi navigasi");
  const { NAV_SECTIONS, normalizeViewId } = await import("../src/lib/nav-config");
  const { getViewFromUrl: _g, isViewId } = await import("../src/lib/view-url");

  const labels = NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.id));
  const dashSection = NAV_SECTIONS.find((s) => s.id === "dashboard");
  if (
    dashSection?.label === "Dashboard" &&
    labels.includes("master_data") &&
    labels.includes("example_charts")
  ) {
    pass("Menu remake ada", `Dashboard → ${labels.join(", ")}`);
  } else {
    fail("Menu remake ada", labels.join(", "));
  }

  if (normalizeViewId("overview") === "dashboard") pass("Legacy overview → dashboard");
  else fail("Legacy overview → dashboard", normalizeViewId("overview"));

  if (isViewId("dashboard") && isViewId("master_data")) pass("ViewId types valid");
  else fail("ViewId types valid", "missing ids");

  // ── Ringkasan ─────────────────────────────────────────────────────────────
  console.log("\n=== Ringkasan ===");
  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.filter((c) => !c.ok);
  console.log(`Lulus: ${passed}/${checks.length}`);
  if (failed.length > 0) {
    console.log("\nGagal:");
    for (const f of failed) console.log(`  • ${f.name}: ${f.detail}`);
    process.exit(1);
  }
  console.log("\n✅ Fase 0 siap — boleh lanjut Fase 1 setelah uji manual di browser.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
