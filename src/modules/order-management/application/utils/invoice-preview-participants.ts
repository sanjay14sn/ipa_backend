/**
 * Read participant ids from a frozen unified invoice snapshot (`previewUnified`).
 * Defensive: missing or malformed shapes yield empty arrays.
 */

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

export function studentIdsFromInvoicePreview(
  preview: Record<string, unknown> | null | undefined,
): number[] {
  const root = asRecord(preview);
  if (!root) return [];
  const groups = root.studentGroups;
  if (!Array.isArray(groups)) return [];
  const ids: number[] = [];
  for (const g of groups) {
    const row = asRecord(g);
    if (!row) continue;
    const sid = row.studentId;
    if (typeof sid === "number" && Number.isInteger(sid)) ids.push(sid);
    else if (typeof sid === "string" && /^\d+$/.test(sid))
      ids.push(Number(sid));
  }
  return ids;
}

export function instructorIdsFromInvoicePreview(
  preview: Record<string, unknown> | null | undefined,
): number[] {
  const root = asRecord(preview);
  if (!root) return [];
  const groups = root.instructorGroups;
  if (!Array.isArray(groups)) return [];
  const ids: number[] = [];
  for (const g of groups) {
    const row = asRecord(g);
    if (!row) continue;
    const iid = row.instructorId;
    if (typeof iid === "number" && Number.isInteger(iid)) ids.push(iid);
    else if (typeof iid === "string" && /^\d+$/.test(iid))
      ids.push(Number(iid));
  }
  return ids;
}
