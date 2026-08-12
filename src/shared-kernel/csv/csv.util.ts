/**
 * CSV field escaping shared by the per-context export builders
 * (franchise-network, inventory-management). Promoted from
 * franchise-csv.builder.ts when inventory became the second exporter.
 */
export function escapeCsvValue(value: unknown): string {
  if (value == null) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
