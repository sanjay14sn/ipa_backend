export function assertFranchiseId(id: string): void {
  if (!id?.trim()) throw new Error('franchise id required');
}
