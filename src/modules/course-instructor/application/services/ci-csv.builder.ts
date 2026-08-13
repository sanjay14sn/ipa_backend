/**
 * Pure CSV builder for the admin course-instructor export: headers +
 * row→cells only — escaping, date formatting, and document assembly live in
 * shared-kernel (@shared/csv/csv.util).
 */

import { buildCsv, formatCsvDateOnly } from "@shared/csv/csv.util";

/** Plain admin-list row + the display fields the service resolves. */
export interface CourseInstructorExportRow {
  row: Record<string, unknown>;
  franchiseName: string;
  programName: string;
  operationalStatus: string;
}

const CSV_HEADERS = [
  "Instructor Code",
  "Name",
  "Email",
  "Phone",
  "City",
  "Handler Franchise",
  "Program",
  "Operational Status",
  "Review Status",
  "Joined",
] as const;

export function buildCourseInstructorExportCsv(
  rows: CourseInstructorExportRow[],
): string {
  return buildCsv(
    CSV_HEADERS,
    rows.map(({ row, franchiseName, programName, operationalStatus }) => [
      row.instructorCode,
      row.name,
      row.email,
      row.phone,
      row.city,
      franchiseName,
      programName,
      operationalStatus,
      row.status,
      formatCsvDateOnly(row.createdAt),
    ]),
  );
}
