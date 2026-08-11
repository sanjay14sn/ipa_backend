/**
 * The platform-admin context's cross-module port surface.
 *
 * IMPORT-FREE apart from shared-kernel by rule (`index-contracts-is-leaf`,
 * severity error) — that is what lets PlatformAdminReadModule declare
 * `imports: []` and be importable from any direction without forming a cycle.
 *
 * One READ lives here: resolving admin ids to display names, which
 * inventory-management needs to label manual stock adjustments in the
 * movement ledger without importing this module's internals.
 */

export const ADMIN_DISPLAY_READER = Symbol("ADMIN_DISPLAY_READER");

export interface AdminDisplayRef {
  adminId: number;
  name: string;
}

export interface AdminDisplayReader {
  /** Batch lookup; unknown ids are simply absent from the result. */
  getAdminDisplayRefs(adminIds: number[]): Promise<AdminDisplayRef[]>;
}
