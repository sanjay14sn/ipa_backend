export type JwtRole = "admin" | "franchisee" | "course-instructor" | "student";

export interface FranchiseeJwtPayload {
  sub: number;
  franchiseId: string;
  role: "franchisee";
  /** Session id (JWT jti) — the server-side revocation handle. Set by verifySession. */
  sid?: string;
}

export interface StudentJwtPayload {
  sub: number;
  franchiseId: string;
  role: "student";
}

export interface AdminJwtPayload {
  sub: number;
  role: "admin";
  adminRole: "super" | "staff";
  state: string | null;
  /**
   * The admin's warehouse (inventory_locations id) used to scope operations.
   * Super admin => 1 (central). Regional admin => their own warehouse.
   */
  warehouseLocationId: number | null;
  /** Session id (JWT jti) — the server-side revocation handle. Set by verifySession. */
  sid?: string;
}

export interface CourseInstructorJwtPayload {
  sub: number;
  instructorId: number;
  franchiseId: string;
  programId: number;
  role: "course-instructor";
  /** Session id (JWT jti) — the server-side revocation handle. Set by verifySession. */
  sid?: string;
}

/**
 * Access/refresh cookie names from the retired dual-token system. Kept ONLY so
 * login/logout can purge stale copies from browsers for one release; nothing
 * reads them.
 */
export const LEGACY_AUTH_COOKIES = [
  "franchiseeAccessToken",
  "franchiseeRefreshToken",
  "adminAccessToken",
  "adminRefreshToken",
  "courseInstructorAccessToken",
  "courseInstructorRefreshToken",
] as const;
