import type { SqlConnectionConfig } from "@/lib/connectors/sql-types";

function parseAliasMap(raw: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!raw?.trim()) return map;
  for (const part of raw.split(",")) {
    const sep = part.indexOf(":");
    if (sep <= 0) continue;
    const from = part.slice(0, sep).trim().toLowerCase();
    const to = part.slice(sep + 1).trim();
    if (from && to) map.set(from, to);
  }
  return map;
}

function parsePortAliasMap(raw: string | undefined): Map<string, number> {
  const map = new Map<string, number>();
  if (!raw?.trim()) return map;
  for (const part of raw.split(",")) {
    const sep = part.indexOf(":");
    if (sep <= 0) continue;
    const from = part.slice(0, sep).trim().toLowerCase();
    const port = Number.parseInt(part.slice(sep + 1).trim(), 10);
    if (from && Number.isFinite(port) && port > 0 && port <= 65535) {
      map.set(from, port);
    }
  }
  return map;
}

/** Remap Docker-internal SQL hosts for local dev (SQL_HOST_ALIASES / SQL_PORT_ALIASES). */
export function applySqlHostAliases(config: SqlConnectionConfig): SqlConnectionConfig {
  if (process.env.NODE_ENV === "production") return config;

  const hostKey = config.host.trim().toLowerCase();
  const hostAliases = parseAliasMap(process.env.SQL_HOST_ALIASES);
  const portAliases = parsePortAliasMap(process.env.SQL_PORT_ALIASES);

  const host = hostAliases.get(hostKey) ?? config.host;
  const port = portAliases.get(hostKey) ?? config.port;

  if (host === config.host && port === config.port) return config;
  return { ...config, host, port };
}
