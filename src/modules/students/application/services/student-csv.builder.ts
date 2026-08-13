/**
 * Pure CSV builder for the admin student roster export: headers + row→cells
 * only — escaping, date formatting, and document assembly live in
 * shared-kernel (@shared/csv/csv.util).
 */

import { buildCsv, formatCsvDateOnly } from "@shared/csv/csv.util";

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

/** Rows are plain admin-list rows (franchise + level includes attached). */
export function buildStudentExportCsv(
  rows: Record<string, unknown>[],
): string {
  return buildCsv(
    CSV_HEADERS,
    rows.map((row) => {
      const franchise = (row.franchise ?? {}) as Record<string, unknown>;
      const level = (row.level ?? {}) as Record<string, unknown>;
      return [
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
        formatCsvDateOnly(row.dateOfBirth),
        formatCsvDateOnly(row.dateOfJoining),
        row.fatherName,
        row.fatherContactNo,
        row.motherName,
        row.motherContactNo,
      ];
    }),
  );
}
