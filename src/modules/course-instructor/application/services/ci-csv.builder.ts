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
  /** Highest completed training level code, or "New" for untrained CIs. */
  eligibilityLevel: string;
}

const CSV_HEADERS = [
  "Instructor Code",
  "Name",
  "Email",
  "Phone",
  "City",
  "Handler Franchise",
  "Program",
  "Eligibility Level",
  "Operational Status",
  "Review Status",
  "Joined",
] as const;

export function buildCourseInstructorExportCsv(
  rows: CourseInstructorExportRow[],
): string {
  return buildCsv(
    CSV_HEADERS,
    rows.map(
      ({ row, franchiseName, programName, operationalStatus, eligibilityLevel }) => [
        row.instructorCode,
        row.name,
        row.email,
        row.phone,
        row.city,
        franchiseName,
        programName,
        eligibilityLevel,
        operationalStatus,
        row.status,
        formatCsvDateOnly(row.createdAt),
      ],
    ),
  );
}
