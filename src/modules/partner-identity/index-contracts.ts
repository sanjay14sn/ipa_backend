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
}

export interface ProvisionedFranchisee {
  id: number;
  name: string;
  email: string;
  /** Generated temp password — returned once, never stored in the clear. */
  plainPassword: string;
}

export interface FranchiseeProvisioningPort {
  /**
   * Insert a franchisee as part of the caller's transaction: partner-identity
   * owns the duplicate checks, temp-password generation and hashing.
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
