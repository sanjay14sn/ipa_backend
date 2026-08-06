import { StudentLevelCertificate } from "../../modules/students/infrastructure/persistence/student-level-certificate.model";
import { Student } from "../../modules/students/infrastructure/persistence/student.model";
import { Agreement } from "../../modules/contracting/infrastructure/persistence/agreement.model";
import { AgreementSignatory } from "../../modules/contracting/infrastructure/persistence/agreement-signatory.model";
import { Franchisee } from "../../modules/partner-identity/infrastructure/persistence/franchisee.model";
import { CourseInstructor } from "../../modules/course-instructor/infrastructure/persistence/course-instructor.model";
import { ShipmentRecord } from "../../modules/fulfillment/infrastructure/persistence/shipment.model";

/**
 * Who is asking, distilled from the session claims. Only the fields that can
 * own an artifact are carried.
 */
export interface UploadsPrincipal {
  realm: "admin" | "franchisee" | "ci";
  /** Franchisee id (franchisee realm) or admin/CI user id. */
  sub: number;
  /** Present for the franchisee and CI realms. */
  franchiseId?: string;
  /** Present for the CI realm. */
  instructorId?: number;
}

/**
 * Subdirectories under uploads/. Anything not listed is denied outright rather
 * than defaulting open, so a new artifact type cannot be added to the mount
 * without an ownership rule.
 */
const KNOWN_PREFIXES = [
  "certificates",
  "certificate-templates",
  "agreement-signatures",
  "agreement-pdfs",
  "delivery-challans",
] as const;

/**
 * Resolves whether a principal may read a given uploads-relative path.
 *
 * Reads models directly rather than going through the owning contexts'
 * repositories: this runs as Express middleware ahead of Nest's DI-backed
 * request pipeline, and the five artifact types span five bounded contexts.
 * Every query here is a read-only ownership probe on an indexed path column —
 * no domain logic lives in this file.
 */
export class UploadsOwnershipResolver {
  /**
   * `false` denies. Callers must translate that into a 404-style response so
   * the path space stays non-enumerable.
   */
  async canRead(principal: UploadsPrincipal, relPath: string): Promise<boolean> {
    const prefix = relPath.split("/")[0];
    if (!KNOWN_PREFIXES.includes(prefix as (typeof KNOWN_PREFIXES)[number])) {
      return false;
    }

    // Admins are already scoped to the whole tenant surface by every other
    // admin route; regional staff-admin narrowing is tracked separately.
    if (principal.realm === "admin") return true;

    switch (prefix) {
      // Catalog artwork, not tenant data — and the coordinate editor that reads
      // it is admin-only.
      case "certificate-templates":
        return false;

      case "certificates":
        return this.ownsCertificate(principal, relPath);

      case "agreement-pdfs":
        return this.ownsAgreementPdf(principal, relPath);

      case "agreement-signatures":
        return this.ownsSignature(principal, relPath);

      case "delivery-challans":
        return this.ownsChallan(principal, relPath);

      default:
        return false;
    }
  }

  private async ownsCertificate(
    principal: UploadsPrincipal,
    relPath: string,
  ): Promise<boolean> {
    if (!principal.franchiseId) return false;
    const cert = (await StudentLevelCertificate.findOne({
      where: { certificatePdfPath: relPath } as any,
      attributes: ["studentId"],
    } as any)) as StudentLevelCertificate | null;
    if (!cert) return false;

    const student = (await Student.findOne({
      where: { id: cert.studentId } as any,
      attributes: ["franchiseId"],
    } as any)) as Student | null;
    return !!student && student.franchiseId === principal.franchiseId;
  }

  private async ownsAgreementPdf(
    principal: UploadsPrincipal,
    relPath: string,
  ): Promise<boolean> {
    const agreement = (await Agreement.findOne({
      where: { signedPdfPath: relPath } as any,
      attributes: ["franchiseeId", "courseInstructorId", "franchiseId"],
    } as any)) as Agreement | null;
    if (!agreement) return false;

    if (principal.realm === "franchisee") {
      return Number(agreement.franchiseeId) === Number(principal.sub);
    }
    // A CI may read their own agreement only.
    return (
      agreement.courseInstructorId != null &&
      Number(agreement.courseInstructorId) === Number(principal.instructorId)
    );
  }

  /**
   * Signatures are referenced from three places. A partner may read a signature
   * that is their own profile signature, or one attached to an agreement they
   * are a party to.
   */
  private async ownsSignature(
    principal: UploadsPrincipal,
    relPath: string,
  ): Promise<boolean> {
    if (principal.realm === "franchisee") {
      const own = (await Franchisee.findOne({
        where: { id: principal.sub, franchiseeSignature: relPath } as any,
        attributes: ["id"],
      } as any)) as Franchisee | null;
      if (own) return true;
    }

    if (principal.realm === "ci" && principal.instructorId != null) {
      const own = (await CourseInstructor.findOne({
        where: { id: principal.instructorId, ciSignature: relPath } as any,
        attributes: ["id"],
      } as any)) as CourseInstructor | null;
      if (own) return true;
    }

    // Otherwise it must hang off an agreement this principal is a party to.
    const signatory = (await AgreementSignatory.findOne({
      where: { signaturePath: relPath } as any,
      attributes: ["agreementId"],
    } as any)) as AgreementSignatory | null;
    if (!signatory) return false;

    const where: Record<string, unknown> = { id: signatory.agreementId };
    if (principal.realm === "franchisee") {
      where.franchiseeId = principal.sub;
    } else {
      where.courseInstructorId = principal.instructorId ?? -1;
    }
    const agreement = (await Agreement.findOne({
      where: where as any,
      attributes: ["id"],
    } as any)) as Agreement | null;
    return !!agreement;
  }

  private async ownsChallan(
    principal: UploadsPrincipal,
    relPath: string,
  ): Promise<boolean> {
    if (!principal.franchiseId) return false;
    const shipment = (await ShipmentRecord.findOne({
      where: {
        dcPdfPath: relPath,
        franchiseId: principal.franchiseId,
      } as any,
      attributes: ["id"],
    } as any)) as ShipmentRecord | null;
    return !!shipment;
  }
}

/**
 * Normalises a request path into an uploads-relative path, refusing anything
 * that escapes the mount. Exported for direct testing.
 */
export function toSafeRelPath(reqPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(reqPath);
  } catch {
    return null;
  }
  // Reject NUL and backslash before normalising — both are traversal vectors on
  // some platforms.
  if (decoded.includes("\0") || decoded.includes("\\")) return null;

  const rel = decoded.replace(/^\/+/, "");
  if (!rel) return null;

  const segments = rel.split("/");
  if (segments.some((s) => s === "." || s === ".." || s === "")) return null;

  return segments.join("/");
}

export { KNOWN_PREFIXES };
