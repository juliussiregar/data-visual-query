/**
 * Smoke test HTTP: login → master-table resync (+ optional DB join materialize).
 * Requires: `npm run dev` running, app DB seeded (admin/admin123).
 *
 *   ./node_modules/.bin/tsx scripts/verify-resync-api.ts
 */
const BASE = process.env.APP_BASE_URL ?? "http://127.0.0.1:3000";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  console.log("=== verify-resync-api ===");
  console.log(`Base: ${BASE}`);

  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin123" }),
  });
  const loginJson = await loginRes.json().catch(() => ({}));
  assert(loginRes.ok, `login gagal: ${loginRes.status} ${JSON.stringify(loginJson)}`);
  const cookie = loginRes.headers.getSetCookie?.()?.join("; ") ?? loginRes.headers.get("set-cookie");
  assert(cookie, "cookie session tidak ada");
  console.log("  ✓ login admin");

  const headers = { Cookie: cookie, "Content-Type": "application/json" };

  const projectsRes = await fetch(`${BASE}/api/user/projects`, { headers });
  const projectsJson = await projectsRes.json();
  assert(projectsRes.ok, `projects: ${projectsRes.status}`);
  const projects = (projectsJson.projects ?? projectsJson) as Array<{
    id: string;
    name: string;
    sheetUrls?: string[];
    activeDbConnectionId?: string | null;
    tableRelations?: unknown[];
  }>;
  assert(Array.isArray(projects) && projects.length > 0, "tidak ada project");
  console.log(`  ✓ ${projects.length} project`);

  let resyncOk = 0;
  let resyncSkip = 0;

  for (const project of projects.slice(0, 8)) {
    const masterRes = await fetch(
      `${BASE}/api/user/projects/${encodeURIComponent(project.id)}/master-table`,
      { headers }
    );
    if (masterRes.status === 404) {
      resyncSkip += 1;
      continue;
    }
    const masterJson = await masterRes.json();
    if (!masterRes.ok || !masterJson.masterTable) {
      resyncSkip += 1;
      continue;
    }

    const recipe = masterJson.masterTable.recipe;
    const kind = recipe?.kind ?? "import";
    const rowsBefore = masterJson.masterTable.rows?.length ?? 0;

    const resyncRes = await fetch(
      `${BASE}/api/user/projects/${encodeURIComponent(project.id)}/master-table/resync`,
      { method: "POST", headers }
    );
    const resyncJson = await resyncRes.json().catch(() => ({}));

    if (!resyncRes.ok) {
      // Project tanpa sumber terikat / empty — skip dengan catatan
      console.log(
        `  ~ skip resync "${project.name}" (${kind}): ${resyncJson.error ?? resyncRes.status}`
      );
      resyncSkip += 1;
      continue;
    }

    assert(resyncJson.masterTable, "masterTable hasil resync");
    const rowsAfter = resyncJson.masterTable.rows?.length ?? 0;
    console.log(
      `  ✓ resync "${project.name}" kind=${kind} rows ${rowsBefore}→${rowsAfter}` +
        (resyncJson.conflicts?.length
          ? ` · konflik ${resyncJson.conflicts.length}`
          : "")
    );
    resyncOk += 1;

    if (kind === "join") {
      const hasJoinSource = (resyncJson.masterTable.columns ?? []).some(
        (c: { key: string }) => c.key === "_join_source"
      );
      assert(hasJoinSource, `join "${project.name}" harus punya _join_source`);
      console.log(`    ✓ _join_source tetap ada setelah resync`);
    }
  }

  assert(resyncOk > 0, "tidak ada project yang berhasil di-resync (buat master dulu)");
  console.log(`\n✅ API resync OK (${resyncOk} project, ${resyncSkip} skip)`);
}

main().catch((err) => {
  console.error("\n✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
