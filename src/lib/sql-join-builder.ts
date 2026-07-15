import type { DatabaseType } from "@/lib/types";
import { isMysqlFamily } from "@/lib/connectors/sql-types";
import type { SqlJoinQuerySpec, SqlJoinType } from "@/lib/sql-query-types";

export interface ParsedTableRef {
  schema: string;
  name: string;
}

/** Letters, digits, underscore, space (Frappe/ERPNext e.g. `tabSales Invoice`). */
export function isSafeSqlIdentifier(name: string): boolean {
  if (!name || name.length > 128) return false;
  if (/[`'";\0\r\n]/.test(name)) return false;
  return /^[\w ]+$/.test(name);
}

export function parseTableRef(tableName: string, defaultSchema: string): ParsedTableRef {
  const trimmed = tableName.trim();
  if (!trimmed) throw new Error(`Nama tabel tidak valid: ${tableName}`);

  const dotIndex = trimmed.indexOf(".");
  if (dotIndex > 0) {
    const schema = trimmed.slice(0, dotIndex).trim();
    const name = trimmed.slice(dotIndex + 1).trim();
    if (!isSafeSqlIdentifier(schema) || !isSafeSqlIdentifier(name)) {
      throw new Error(`Nama tabel tidak valid: ${tableName}`);
    }
    return { schema, name };
  }

  if (!isSafeSqlIdentifier(trimmed)) {
    throw new Error(`Nama tabel tidak valid: ${tableName}`);
  }
  return { schema: defaultSchema, name: trimmed };
}

export function tableShortName(fullTable: string): string {
  const parts = fullTable.trim().split(".");
  return parts[parts.length - 1] || fullTable.trim();
}

export function qualifiedColumnAlias(tableName: string, column: string): string {
  return `${tableShortName(tableName)}__${column}`;
}

function quoteIdentifier(dialect: DatabaseType, name: string): string {
  if (isMysqlFamily(dialect)) return `\`${name.replace(/`/g, "``")}\``;
  return `"${name.replace(/"/g, '""')}"`;
}

function quoteTable(dialect: DatabaseType, ref: ParsedTableRef): string {
  return `${quoteIdentifier(dialect, ref.schema)}.${quoteIdentifier(dialect, ref.name)}`;
}

function sqlJoinKeyword(joinType: SqlJoinType | undefined): string {
  switch (joinType) {
    case "inner":
      return "INNER JOIN";
    case "right":
      return "RIGHT JOIN";
    case "full":
      return "FULL OUTER JOIN";
    case "left":
    default:
      return "LEFT JOIN";
  }
}

export interface JoinSqlQuery {
  sql: string;
  params: unknown[];
}

export interface BuildJoinSelectOptions {
  /** Tambah kolom `_join_source` (joined / left_only / right_only). Default true. */
  includeJoinSource?: boolean;
  /**
   * Alias hasil join (`tabel__kolom`) yang dipilih. Kosong = semua kolom.
   * Kunci join + `_join_source` selalu ikut.
   */
  outputColumns?: string[];
}

/** Resolve which physical columns to SELECT for one table side. */
export function resolveJoinTableSelectColumns(
  tableName: string,
  allColumns: string[],
  options: {
    outputColumns?: string[];
    /** Physical column names that must always be selected (join keys). */
    requiredPhysical?: string[];
  }
): string[] {
  const required = new Set(
    (options.requiredPhysical ?? []).filter((c) => allColumns.includes(c))
  );
  if (!options.outputColumns?.length) {
    return allColumns;
  }
  const keep = new Set(options.outputColumns);
  const selected: string[] = [];
  for (const col of allColumns) {
    const alias = qualifiedColumnAlias(tableName, col);
    if (required.has(col) || keep.has(alias) || keep.has(col)) {
      selected.push(col);
    }
  }
  // Pastikan kunci wajib tetap ada meski daftar output aneh
  for (const col of required) {
    if (!selected.includes(col)) selected.push(col);
  }
  return selected.length > 0 ? selected : allColumns;
}

function buildJoinSourceExpr(
  dialect: DatabaseType,
  baseAlias: string,
  joinAlias: string,
  leftKey: string,
  rightKey: string
): string {
  const lk = `${baseAlias}.${quoteIdentifier(dialect, leftKey)}`;
  const rk = `${joinAlias}.${quoteIdentifier(dialect, rightKey)}`;
  const asName = quoteIdentifier(dialect, "_join_source");
  return (
    `CASE ` +
    `WHEN ${lk} IS NOT NULL AND ${rk} IS NOT NULL THEN 'joined' ` +
    `WHEN ${lk} IS NOT NULL AND ${rk} IS NULL THEN 'left_only' ` +
    `WHEN ${lk} IS NULL AND ${rk} IS NOT NULL THEN 'right_only' ` +
    `ELSE 'joined' END AS ${asName}`
  );
}

function buildSelectAndFrom(
  dialect: DatabaseType,
  defaultSchema: string,
  spec: SqlJoinQuerySpec,
  columnsByTable: Record<string, string[]>,
  joinKeywordOverride?: string,
  includeJoinSource = true,
  outputColumns?: string[]
): { selectSql: string; fromAndJoins: string } {
  if (!spec.baseTable?.trim()) throw new Error("baseTable wajib diisi");
  if (!spec.joins.length) throw new Error("Minimal satu join diperlukan");

  const baseRef = parseTableRef(spec.baseTable, defaultSchema);
  const baseAlias = "t0";
  const firstJoin = spec.joins[0]!;

  const selectParts: string[] = [];
  const appendColumns = (
    tableName: string,
    alias: string,
    requiredPhysical: string[]
  ) => {
    const cols = columnsByTable[tableName];
    if (!cols?.length) throw new Error(`Kolom tabel ${tableName} tidak ditemukan`);
    const selected = resolveJoinTableSelectColumns(tableName, cols, {
      outputColumns,
      requiredPhysical,
    });
    for (const col of selected) {
      const outAlias = qualifiedColumnAlias(tableName, col);
      selectParts.push(
        `${alias}.${quoteIdentifier(dialect, col)} AS ${quoteIdentifier(dialect, outAlias)}`
      );
    }
  };

  appendColumns(spec.baseTable, baseAlias, [firstJoin.leftKey]);

  const joinClauses: string[] = [];
  spec.joins.forEach((join, index) => {
    const joinAlias = `t${index + 1}`;
    const leftAlias = index === 0 ? baseAlias : `t${index}`;
    const joinRef = parseTableRef(join.table, defaultSchema);

    appendColumns(join.table, joinAlias, [join.rightKey]);

    const keyword =
      joinKeywordOverride && index === 0
        ? joinKeywordOverride
        : sqlJoinKeyword(join.joinType);
    joinClauses.push(
      `${keyword} ${quoteTable(dialect, joinRef)} AS ${joinAlias} ON ${leftAlias}.${quoteIdentifier(dialect, join.leftKey)} = ${joinAlias}.${quoteIdentifier(dialect, join.rightKey)}`
    );
  });

  if (includeJoinSource) {
    selectParts.push(
      buildJoinSourceExpr(dialect, baseAlias, "t1", firstJoin.leftKey, firstJoin.rightKey)
    );
  }

  return {
    selectSql: `SELECT ${selectParts.join(", ")}`,
    fromAndJoins: [`FROM ${quoteTable(dialect, baseRef)} AS ${baseAlias}`, ...joinClauses].join(
      "\n"
    ),
  };
}

/** MySQL tidak punya FULL OUTER JOIN — simulasi dengan LEFT ∪ RIGHT unmatched. */
function buildMysqlFullOuterSql(
  dialect: DatabaseType,
  defaultSchema: string,
  spec: SqlJoinQuerySpec,
  columnsByTable: Record<string, string[]>,
  maxRows: number,
  includeJoinSource: boolean,
  outputColumns?: string[]
): JoinSqlQuery {
  const first = spec.joins[0];
  if (!first) throw new Error("Minimal satu join diperlukan");

  const leftPart = buildSelectAndFrom(
    dialect,
    defaultSchema,
    spec,
    columnsByTable,
    "LEFT JOIN",
    includeJoinSource,
    outputColumns
  );
  const rightPart = buildSelectAndFrom(
    dialect,
    defaultSchema,
    spec,
    columnsByTable,
    "RIGHT JOIN",
    includeJoinSource,
    outputColumns
  );

  const rightOnlyFilter = `t0.${quoteIdentifier(dialect, first.leftKey)} IS NULL`;

  const sql = [
    `(${leftPart.selectSql}`,
    leftPart.fromAndJoins,
    `)`,
    `UNION`,
    `(${rightPart.selectSql}`,
    rightPart.fromAndJoins,
    `WHERE ${rightOnlyFilter}`,
    `)`,
    `LIMIT ?`,
  ].join("\n");

  return { sql, params: [maxRows] };
}

export function buildJoinSelectSql(
  dialect: DatabaseType,
  defaultSchema: string,
  spec: SqlJoinQuerySpec,
  columnsByTable: Record<string, string[]>,
  maxRows: number,
  options?: BuildJoinSelectOptions
): JoinSqlQuery {
  const includeJoinSource = options?.includeJoinSource !== false;
  const outputColumns = options?.outputColumns;
  const firstJoinType = spec.joins[0]?.joinType ?? "left";

  if (firstJoinType === "full" && isMysqlFamily(dialect)) {
    return buildMysqlFullOuterSql(
      dialect,
      defaultSchema,
      spec,
      columnsByTable,
      maxRows,
      includeJoinSource,
      outputColumns
    );
  }

  const { selectSql, fromAndJoins } = buildSelectAndFrom(
    dialect,
    defaultSchema,
    spec,
    columnsByTable,
    undefined,
    includeJoinSource,
    outputColumns
  );

  const limitClause = isMysqlFamily(dialect) ? "LIMIT ?" : `LIMIT $1`;
  const params = [maxRows];

  const sql = [selectSql, fromAndJoins, limitClause].join("\n");

  return { sql, params };
}
