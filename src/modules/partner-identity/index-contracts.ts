/**
 * The partner-identity context's cross-module port surface.
 *
 * IMPORT-FREE by rule (`index-contracts-is-leaf`, severity error) — that is what
 * lets PartnerIdentityReadModule declare `imports: []` and be importable from any
 * direction without forming a cycle.
 *
 * Reads are not here: partner-identity's read facade and FranchiseeRepository
 * were already repository-only, so the leaf exports them directly and no port
 * was needed. This file exists for the one WRITE other contexts perform —
 * provisioning a franchisee — which franchise-network needs while setting up a
 * franchise, and which used to cost it a forwardRef on the whole module.
 *
 * The signature ports below serve contracting, which stamps franchisee
 * signatures onto agreements. Both implementations need nothing beyond this
 * context's repository (the sanitizer needs nothing at all), so both are served
 * from the leaf.
 */

export const FRANCHISEE_PROVISIONING = Symbol('FRANCHISEE_PROVISIONING');

export interface ProvisionFranchiseeInput {
  name: string;
  dob: string;
  bloodGroup?: string | null;
  communicationAddress: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string;
  education?: string | null;
  occupation?: string | null;
  reference?: string | null;
  /** Admin-chosen portal password (plaintext in, hashed at rest). */
  password: string;
}

export interface ProvisionedFranchisee {
  id: number;
  name: string;
  email: string;
  /** The admin-chosen password — echoed once for the post-commit credential email, never stored in the clear. */
  plainPassword: string;
}

export interface FranchiseeProvisioningPort {
  /**
   * Insert a franchisee as part of the caller's transaction: partner-identity
   * owns the duplicate checks and password hashing.
   *
   * `transaction` is deliberately opaque — typing it would mean importing
   * Sequelize here, and this file has to stay import-free. Callers pass the
   * handle they already hold; the adapter narrows it.
   */
  createProvisionedFranchisee(
    input: ProvisionFranchiseeInput,
    opts: { transaction: unknown },
  ): Promise<ProvisionedFranchisee>;
}

export const FRANCHISEE_SIGNATURE = Symbol('FRANCHISEE_SIGNATURE');

/** Signature capture for the agreement-signing flow. Mirrors the CI port. */
export interface FranchiseeSignaturePort {
  /**
   * Resolve the signature path to stamp on an agreement: the stored one when it
   * is still fetchable and no new upload was given, otherwise the upload (which
   * is persisted first). Throws SIGNATURE_REQUIRED when neither is available.
   */
  resolveOrCaptureSignature(
    franchiseeId: number,
    uploadedPath?: string,
  ): Promise<string>;
  replaceSignature(franchiseeId: number, uploadedPath: string): Promise<void>;
}

export const SIGNATURE_SANITIZER = Symbol('SIGNATURE_SANITIZER');

/** A multipart upload, structurally — so this file need not import Multer. */
export interface UploadedSignatureBuffer {
  buffer?: Buffer;
  originalname?: string;
  mimetype?: string;
}

export interface SanitizedSignature {
  relativePath: string;
  absolutePath: string;
  sanitizedSvg: string;
}

export interface SignatureSanitizerPort {
  /**
   * Validate, sanitize and persist an SVG e-signature. Rejects non-SVG
   * payloads, anything over 256KB, scriptable nodes and external references.
   */
  saveSignature(
    file: UploadedSignatureBuffer,
    namePrefix: string,
  ): SanitizedSignature;
}
