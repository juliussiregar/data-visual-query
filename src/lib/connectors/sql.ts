import type { SqlConnectionConfig, SqlTableInfo } from "@/lib/connectors/sql-types";
import {
  databaseTypeLabel,
  datasetSourceType,
  isMysqlFamily,
  normalizeDatabaseType,
  sqlSourceLabel,
} from "@/lib/connectors/sql-types";
import { parsePostgresBody, testPostgresConnection, listPostgresTables, countPostgresTables, previewPostgresTable, loadPostgresTable, listPostgresForeignKeysBetween } from "@/lib/connectors/postgres";
import { parseMysqlBody, testMysqlConnection, listMysqlTables, countMysqlTables, previewMysqlTable, loadMysqlTable, listMysqlForeignKeysBetween } from "@/lib/connectors/mysql";
import { applySqlHostAliases } from "@/lib/connectors/sql-host-resolve";
export { executeSqlQuery } from "@/lib/connectors/sql-query";
import type { ForeignKeyEdge } from "@/lib/join-key-suggest";

export type { SqlConnectionConfig, SqlTableInfo };
export { sqlSourceLabel, databaseTypeLabel, datasetSourceType };

export async function resolveSqlConfig(
  body: unknown,
  userId: string
): Promise<SqlConnectionConfig> {
  const b = body as Record<string, unknown>;
  const connectionId = b.connectionId;
  if (connectionId && typeof connectionId === "string") {
    const { getUserDbConnectionConfig } = await import("@/lib/db/user-connections");
    const config = await getUserDbConnectionConfig(userId, connectionId);
    if (!config) throw new Error("Koneksi database tidak ditemukan");
    return config;
  }

  const type = normalizeDatabaseType(b.type);
  if (isMysqlFamily(type)) {
    return applySqlHostAliases({ type, ...parseMysqlBody(body) });
  }
  return applySqlHostAliases({ type: "postgresql", ...parsePostgresBody(body) });
}

export async function testSqlConnection(
  config: SqlConnectionConfig
): Promise<{ ok: true; serverVersion: string; database: string }> {
  if (isMysqlFamily(config.type)) return testMysqlConnection(config);
  return testPostgresConnection(config);
}

export async function countSqlTables(config: SqlConnectionConfig): Promise<number> {
  if (isMysqlFamily(config.type)) return countMysqlTables(config);
  return countPostgresTables(config);
}

export async function listSqlTables(
  config: SqlConnectionConfig,
  options?: import("./sql-types").ListSqlTablesOptions
): Promise<SqlTableInfo[]> {
  if (isMysqlFamily(config.type)) return listMysqlTables(config, options);
  return listPostgresTables(config, options);
}

export async function previewSqlTable(
  config: SqlConnectionConfig,
  tableName: string,
  limit = 5
): Promise<{ columns: string[]; rows: Record<string, string>[] }> {
  if (isMysqlFamily(config.type)) return previewMysqlTable(config, tableName, limit);
  return previewPostgresTable(config, tableName, limit);
}

export async function loadSqlTable(
  config: SqlConnectionConfig,
  tableName: string,
  maxRows = 500
): Promise<Record<string, string>[]> {
  if (isMysqlFamily(config.type)) return loadMysqlTable(config, tableName, maxRows);
  return loadPostgresTable(config, tableName, maxRows);
}

export async function listSqlForeignKeysBetween(
  config: SqlConnectionConfig,
  tableA: string,
  tableB: string
): Promise<ForeignKeyEdge[]> {
  if (isMysqlFamily(config.type)) return listMysqlForeignKeysBetween(config, tableA, tableB);
  return listPostgresForeignKeysBetween(config, tableA, tableB);
}
