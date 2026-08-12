/**
 * Pure CSV builders for the admin franchise export. Escaping moved to
 * shared-kernel when inventory-management became the second CSV exporter;
 * re-exported here so existing consumers (and the spec) keep their import.
 */

import { escapeCsvValue } from "@shared/csv/csv.util";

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

/** yyyy-mm-dd — unambiguous, sortable, Excel-parseable. */
function formatDateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && value !== "") return value.slice(0, 10);
  return "";
}

/** Unique program names across the row's agreements, semicolon-joined. */
function joinProgramNames(agreements: unknown[]): string {
  const names = agreements
    .map((a) => (a as Record<string, unknown>).programName)
    .filter((n): n is string => typeof n === "string" && n !== "");
  return [...new Set(names)].join("; ");
}

export function buildFranchiseExportCsv(rows: FranchiseExportRow[]): string {
  const lines = [CSV_HEADERS.map(escapeCsvValue).join(",")];
  for (const { franchise, franchisee } of rows) {
    const agreements = Array.isArray(franchise.agreements)
      ? franchise.agreements
      : [];
    const cells = [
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
      formatDateOnly(franchise.createdAt),
    ];
    lines.push(cells.map(escapeCsvValue).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
