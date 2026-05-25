export function assertPositiveId(id: number, label: string): void {
  if (!Number.isFinite(id) || id <= 0)
    throw new Error(`${label} must be positive`);
}
