/**
 * Pure CSV builder for the admin franchise export: headers + row→cells only —
 * escaping, date formatting, and document assembly live in shared-kernel
 * (@shared/csv/csv.util). escapeCsvValue re-exported so existing consumers
 * (and the spec) keep their import.
 */

import {
  buildCsv,
  escapeCsvValue,
  formatCsvDateOnly,
} from "@shared/csv/csv.util";

export { escapeCsvValue };

/** Shape produced by FranchiseNetworkService.buildAdminFranchiseListRows. */
export interface FranchiseExportRow {
  franchise: Record<string, unknown>;
  franchisee: { name?: unknown; email?: unknown; phone?: unknown } | null;
}

const CSV_HEADERS = [
  "Franchise Name",
  "Code",
  "Type",
  "City",
  "State",
  "Status",
  "Franchisee Name",
  "Franchisee Email",
  "Franchisee Phone",
  "Programs",
  "Total Agreements",
  "Valid Agreements",
  "Operational",
  "Created At",
] as const;

/** Unique program names across the row's agreements, semicolon-joined. */
function joinProgramNames(agreements: unknown[]): string {
  const names = agreements
    .map((a) => (a as Record<string, unknown>).programName)
    .filter((n): n is string => typeof n === "string" && n !== "");
  return [...new Set(names)].join("; ");
}

export function buildFranchiseExportCsv(rows: FranchiseExportRow[]): string {
  return buildCsv(
    CSV_HEADERS,
    rows.map(({ franchise, franchisee }) => {
      const agreements = Array.isArray(franchise.agreements)
        ? franchise.agreements
        : [];
      return [
        franchise.name,
        franchise.code,
        franchise.type,
        franchise.city,
        franchise.state,
        franchise.status,
        franchisee?.name,
        franchisee?.email,
        franchisee?.phone,
        joinProgramNames(agreements),
        agreements.length,
        franchise.validAgreementsCount ?? 0,
        franchise.isOperational ? "Yes" : "No",
        formatCsvDateOnly(franchise.createdAt),
      ];
    }),
  );
}
