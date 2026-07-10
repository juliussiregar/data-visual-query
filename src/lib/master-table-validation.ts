import type { MasterColumnDef } from "./remake-types";
import { parseNumber } from "./format";

const DATE_PATTERN = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})$/;

export function validateMasterCellValue(
  column: MasterColumnDef,
  rawValue: string
): { ok: true; normalized: string } | { ok: false; message: string } {
  const value = rawValue.trim();
  if (!value) return { ok: true, normalized: "" };

  if (column.type === "number") {
    const parsed = parseNumber(value);
    if (parsed === null) return { ok: false, message: `Kolom "${column.label}" harus angka` };
    return { ok: true, normalized: String(parsed) };
  }

  if (column.type === "date") {
    if (!DATE_PATTERN.test(value)) {
      return { ok: false, message: `Kolom "${column.label}" harus format tanggal` };
    }
    const normalized = value.replaceAll("/", "-");
    return { ok: true, normalized };
  }

  return { ok: true, normalized: rawValue };
}
