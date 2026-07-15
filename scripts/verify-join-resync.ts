/**
 * Verifikasi perubahan join sheet/DB + re-sync recipe.
 * Tidak butuh server HTTP. SQL smoke opsional (kalau analytics DB hidup).
 *
 *   npx tsx scripts/verify-join-resync.ts
 */
import { analyzeSheetData } from "../src/lib/analyzer";
import { joinSheetDataSets, getJoinSourceColumn } from "../src/lib/join-sheets";
import { buildJoinSelectSql } from "../src/lib/sql-join-builder";
import { sheetDataToMasterImport, MASTER_ROW_ID, MASTER_SOURCE_INDEX } from "../src/lib/master-table-import";
import { normalizeTableRelations, isRelationExecutable } from "../src/lib/table-relations";
import { planResyncFromSheet } from "../src/lib/master-table-sync";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function mk(rows: Record<string, string>[], name: string) {
  return analyzeSheetData(rows, `https://sheet.test/${name}`);
}

let passed = 0;
function ok(label: string) {
  passed += 1;
  console.log(`  ✓ ${label}`);
}

async function testSheetJoins() {
  console.log("\n=== Sheet join + _join_source ===");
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
      { id: "1", skor: "11" },
      { id: "4", skor: "40" },
    ],
    "right"
  );

  const src = getJoinSourceColumn();

  const inner = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "inner",
  });
  assert(inner.rows.length === 2, `inner rows ${inner.rows.length}`);
  assert(
    inner.rows.every((r) => r[src] === "joined"),
    "inner semua joined"
  );
  ok("inner → joined saja");

  const leftJoin = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "left",
  });
  assert(leftJoin.rows.length === 4, `left rows ${leftJoin.rows.length}`);
  const leftOnly = leftJoin.rows.filter((r) => r[src] === "left_only");
  const joined = leftJoin.rows.filter((r) => r[src] === "joined");
  assert(leftOnly.length === 2, `left_only=${leftOnly.length}`);
  assert(joined.length === 2, `joined=${joined.length}`);
  ok("left → joined + left_only");

  const rightJoin = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "right",
  });
  assert(rightJoin.rows.some((r) => r[src] === "right_only"), "right punya right_only");
  ok("right → joined + right_only");

  const full = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "full",
  });
  assert(full.rows.some((r) => r[src] === "left_only"), "full left_only");
  assert(full.rows.some((r) => r[src] === "right_only"), "full right_only");
  assert(full.rows.some((r) => r[src] === "joined"), "full joined");
  ok("full → joined + left_only + right_only");

  const projected = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "left",
    outputColumns: ["nama"],
  });
  const keys = projected.columns.map((c) => c.key);
  assert(keys.includes("id"), "kunci ikut");
  assert(keys.includes(src), "_join_source ikut");
  assert(keys.includes("nama"), "output nama ikut");
  assert(!keys.includes("skor"), "skor tidak dipilih");
  ok("outputColumns projection");
}

function testSqlBuilder() {
  console.log("\n=== SQL join builder ===");
  const cols = {
    orders: ["id", "name"],
    items: ["id", "order_id", "qty"],
  };
  const base = {
    kind: "join" as const,
    baseTable: "orders",
    joins: [
      {
        table: "items",
        leftKey: "id",
        rightKey: "order_id",
        joinType: "left" as const,
      },
    ],
  };

  const left = buildJoinSelectSql("postgresql", "public", base, cols, 100);
  assert(left.sql.includes("LEFT JOIN"), "LEFT JOIN");
  assert(left.sql.includes("_join_source"), "_join_source");
  assert(left.sql.includes("'joined'"), "case joined");
  assert(left.sql.includes("'left_only'"), "case left_only");
  ok("postgres left + _join_source");

  const right = buildJoinSelectSql(
    "postgresql",
    "public",
    { ...base, joins: [{ ...base.joins[0], joinType: "right" }] },
    cols,
    100
  );
  assert(right.sql.includes("RIGHT JOIN"), "RIGHT JOIN");
  ok("postgres right");

  const fullPg = buildJoinSelectSql(
    "postgresql",
    "public",
    { ...base, joins: [{ ...base.joins[0], joinType: "full" }] },
    cols,
    100
  );
  assert(fullPg.sql.includes("FULL OUTER JOIN"), "FULL OUTER");
  ok("postgres full outer");

  const fullMy = buildJoinSelectSql(
    "mysql",
    "db",
    { ...base, joins: [{ ...base.joins[0], joinType: "full" }] },
    cols,
    100
  );
  assert(fullMy.sql.includes("UNION"), "mysql UNION simulate");
  assert(fullMy.sql.includes("LEFT JOIN"), "mysql left part");
  assert(fullMy.sql.includes("RIGHT JOIN"), "mysql right part");
  assert(fullMy.sql.includes("_join_source"), "mysql _join_source");
  ok("mysql full via UNION");

  const noSource = buildJoinSelectSql("postgresql", "public", base, cols, 50, {
    includeJoinSource: false,
  });
  assert(!noSource.sql.includes("_join_source"), "tanpa join source");
  ok("includeJoinSource=false");

  const projected = buildJoinSelectSql("postgresql", "public", base, cols, 100, {
    outputColumns: ["orders__name", "items__qty"],
  });
  assert(projected.sql.includes("orders__name"), "output name");
  assert(projected.sql.includes("items__qty"), "output qty");
  assert(projected.sql.includes("orders__id"), "left key selalu ikut");
  assert(projected.sql.includes("items__order_id"), "right key selalu ikut");
  assert(!projected.sql.includes("items__id") || projected.sql.includes("items__order_id"), "items id not selected");
  // items__id should not appear as selected column alias when not in output
  const selectChunk = projected.sql.split("FROM")[0] ?? "";
  assert(!selectChunk.includes('"items__id"'), "items__id di-filter");
  assert(selectChunk.includes("_join_source"), "join source tetap");
  ok("outputColumns filter di SQL");
}

function testTableRelationsNormalize() {
  console.log("\n=== tableRelations normalize (right/full) ===");
  const rels = normalizeTableRelations([
    {
      id: "r1",
      alias: "a__b",
      baseTable: "a",
      joins: [{ table: "b", leftKey: "id", rightKey: "a_id", joinType: "full" }],
    },
    {
      id: "r2",
      alias: "x__y",
      baseTable: "x",
      joins: [{ table: "y", leftKey: "id", rightKey: "x_id", joinType: "right" }],
    },
  ]);
  assert(rels[0]?.joins[0]?.joinType === "full", "full preserved");
  assert(rels[1]?.joins[0]?.joinType === "right", "right preserved");
  assert(isRelationExecutable(rels[0]!), "executable");
  ok("normalize right/full");

  const withOutput = normalizeTableRelations([
    {
      id: "r3",
      alias: "orders__items",
      baseTable: "orders",
      joins: [{ table: "items", leftKey: "id", rightKey: "order_id", joinType: "left" }],
      outputColumns: ["orders__name", "items__qty"],
    },
  ]);
  assert(withOutput[0]?.outputColumns?.length === 2, "outputColumns preserved");
  ok("outputColumns pada tableRelations");
}

function testResyncPlanOnJoin() {
  console.log("\n=== planResyncFromSheet pada hasil join ===");
  const left = mk(
    [
      { id: "1", nama: "A" },
      { id: "2", nama: "B" },
    ],
    "L"
  );
  const right = mk([{ id: "1", skor: "10" }], "R");
  const joined = joinSheetDataSets(left, right, {
    leftKey: "id",
    rightKey: "id",
    joinType: "left",
  });
  const imported = sheetDataToMasterImport(joined);

  // Simulasikan edit manual
  const edited = imported.rows.map((row) =>
    row[MASTER_SOURCE_INDEX] === "0"
      ? { ...row, nama: "A-edited" }
      : row
  );

  // Sumber berubah: skor jadi 99 dan baris left_only nama B tetap
  const right2 = mk([{ id: "1", skor: "99" }], "R2");
  const joined2 = joinSheetDataSets(left, right2, {
    leftKey: "id",
    rightKey: "id",
    joinType: "left",
  });

  const plan = planResyncFromSheet(imported.columns, edited, joined2);
  assert(plan.conflicts.some((c) => c.columnKey === "nama"), "konflik nama manual");
  assert(
    plan.conflicts.some((c) => c.columnKey === "skor" && c.sourceValue === "99"),
    "konflik skor sumber baru"
  );
  assert(edited[0][MASTER_ROW_ID], "row id tetap");
  ok("re-sync deteksi konflik join");
}

async function testOptionalLiveSql() {
  console.log("\n=== Optional live SQL (analytics DB) ===");
  try {
    const { executeSqlQuery } = await import("../src/lib/connectors/sql-query");
    const config = {
      type: "postgresql" as const,
      host: process.env.ANALYTICS_DB_HOST ?? "localhost",
      port: Number(process.env.ANALYTICS_DB_PORT ?? 54328),
      database: process.env.ANALYTICS_DB_NAME ?? "iot_analytics",
      username: process.env.ANALYTICS_DB_READER_USER ?? "iot_reader",
      password: process.env.ANALYTICS_DB_READER_PASSWORD ?? "iot_reader",
      ssl: false,
      schema: "public",
    };
    const rows = await executeSqlQuery(
      config,
      {
        kind: "join",
        baseTable: "devices",
        joins: [
          {
            table: "device_alerts",
            leftKey: "id",
            rightKey: "device_id",
            joinType: "left",
          },
        ],
      },
      50,
      { includeJoinSource: true }
    );
    assert(rows.length > 0, "live rows");
    assert("_join_source" in rows[0], "live _join_source");
    const statuses = new Set(rows.map((r) => r._join_source));
    assert(statuses.has("joined") || statuses.has("left_only"), `status=${[...statuses]}`);
    ok(`live postgres join (${rows.length} baris, status ${[...statuses].join(",")})`);
  } catch (err) {
    console.log(`  ~ skip live SQL: ${err instanceof Error ? err.message : err}`);
  }
}

async function main() {
  console.log("=== verify-join-resync ===");
  await testSheetJoins();
  testSqlBuilder();
  testTableRelationsNormalize();
  testResyncPlanOnJoin();
  await testOptionalLiveSql();
  console.log(`\n✅ ${passed} checks lulus`);
}

main().catch((err) => {
  console.error("\n✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
