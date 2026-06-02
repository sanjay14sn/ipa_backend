import {
  AgreementStatus,
  ProgramRequestStatus,
} from "@shared/enums/domain.enums";

/**
 * User-facing switcher lifecycle status.
 *
 * After the agreement-status refactor the agreement IS the lifecycle, so this
 * is mostly a pass-through over `AgreementStatus`. The one extra value —
 * `Pending` — represents a Pending program request that hasn't yet resulted
 * in an agreement (admin hasn't approved/rejected). Once the admin acts, the
 * row becomes agreement-backed and uses the agreement's status.
 */
export type SwitcherLifecycleStatus =
  | "Pending"
  | AgreementStatus.Draft
  | AgreementStatus.Approved
  | AgreementStatus.Valid
  | AgreementStatus.Suspended
  | AgreementStatus.Void
  | AgreementStatus.Expired;

export type LifecycleInputs = {
  agreementStatus?: AgreementStatus | null;
  /** True when `agreement.paymentId` is non-null. Post-refactor this is
   *  redundant with `status === Valid` but kept for compatibility. */
  paymentLinked?: boolean;
  programRequestStatus?: ProgramRequestStatus | null;
};

/**
 * Returns the user-facing lifecycle status for a switcher row.
 *
 * Resolution order:
 *   1. If an agreement status is supplied, use it directly (the agreement is
 *      the source of truth).
 *   2. Otherwise, derive from the program-request status. A Pending request
 *      maps to "Pending"; Approved/Rejected requests should always have an
 *      agreement attached, so they fall back to null and the caller should
 *      use the agreement's status instead.
 */
export function toLifecycleStatus(
  inputs: LifecycleInputs,
): SwitcherLifecycleStatus | null {
  const { agreementStatus, programRequestStatus } = inputs;

  if (agreementStatus != null) {
    // AgreementStatus values are already the lifecycle values; pass through.
    return agreementStatus;
  }

  if (programRequestStatus === ProgramRequestStatus.Pending) {
    return "Pending";
  }

  return null;
}
