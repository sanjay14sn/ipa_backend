/**
 * THE shared CSV toolkit — every export builder assembles through here
 * (franchise-network, students, inventory-management, course-instructor).
 * Module builders own only their column headers and row→cells mapping;
 * escaping, date formatting, and document assembly live in one place.
 */

export function escapeCsvValue(value: unknown): string {
  if (value == null) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** yyyy-mm-dd — unambiguous, sortable, Excel-parseable. */
export function formatCsvDateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && value !== "") return value.slice(0, 10);
  return "";
}

/**
 * Assemble a CSV document: header row + one line per cell array, every value
 * escaped, CRLF-joined with a trailing newline (RFC 4180). Controllers add
 * the UTF-8 BOM at the response boundary, not here.
 */
export function buildCsv(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
): string {
  const lines = [headers.map(escapeCsvValue).join(",")];
  for (const cells of rows) {
    lines.push(cells.map(escapeCsvValue).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
