/**
 * Pure CSV builder for the admin student roster export. Mirrors
 * franchise-csv.builder.ts; escaping lives in shared-kernel.
 */

import { escapeCsvValue } from "@shared/csv/csv.util";

const CSV_HEADERS = [
  "Name",
  "Roll No",
  "Email",
  "Franchise",
  "Level",
  "Status",
  "ID Status",
  "Standard",
  "Sex",
  "Date of Birth",
  "Date of Joining",
  "Father Name",
  "Father Contact",
  "Mother Name",
  "Mother Contact",
] as const;

/** yyyy-mm-dd — unambiguous, sortable, Excel-parseable. */
function formatDateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && value !== "") return value.slice(0, 10);
  return "";
}

/** Rows are plain admin-list rows (franchise + level includes attached). */
export function buildStudentExportCsv(
  rows: Record<string, unknown>[],
): string {
  const lines = [CSV_HEADERS.map(escapeCsvValue).join(",")];
  for (const row of rows) {
    const franchise = (row.franchise ?? {}) as Record<string, unknown>;
    const level = (row.level ?? {}) as Record<string, unknown>;
    const cells = [
      row.name,
      row.rollNo,
      row.email,
      franchise.name,
      level.name ?? level.code,
      row.status,
      // Stored value predates the "Not Issued" UI label.
      row.idIssued === "Not Requested" ? "Not Issued" : row.idIssued,
      row.standard,
      row.sex,
      formatDateOnly(row.dateOfBirth),
      formatDateOnly(row.dateOfJoining),
      row.fatherName,
      row.fatherContactNo,
      row.motherName,
      row.motherContactNo,
    ];
    lines.push(cells.map(escapeCsvValue).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
