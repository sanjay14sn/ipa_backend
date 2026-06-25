export type JwtRole = "admin" | "franchisee" | "course-instructor";

export interface FranchiseeJwtPayload {
  sub: number;
  franchiseId: string;
  role: "franchisee";
  /** Present on refresh tokens only (used for Redis denylist on logout). */
  jti?: string;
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
  /** Present on refresh tokens only (used for Redis denylist on logout). */
  jti?: string;
}

export interface CourseInstructorJwtPayload {
  sub: number;
  instructorId: number;
  franchiseId: string;
  programId: number;
  role: "course-instructor";
  jti?: string;
}

export const REFRESH_JTI_DENY_PREFIX = "auth:refresh:denied:";

export function refreshJtiDenyKey(jti: string): string {
  return `${REFRESH_JTI_DENY_PREFIX}${jti}`;
}

export const COOKIE_FRANCHISEE_ACCESS = "franchiseeAccessToken";
export const COOKIE_FRANCHISEE_REFRESH = "franchiseeRefreshToken";
export const COOKIE_ADMIN_ACCESS = "adminAccessToken";
export const COOKIE_ADMIN_REFRESH = "adminRefreshToken";
export const COOKIE_CI_ACCESS = "courseInstructorAccessToken";
export const COOKIE_CI_REFRESH = "courseInstructorRefreshToken";
