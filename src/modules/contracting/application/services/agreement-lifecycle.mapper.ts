import {
  AgreementStatus,
  ProgramRequestStatus,
} from "@shared/enums/domain.enums";

/**
 * User-facing switcher lifecycle status.
 *
 * The agreement IS the lifecycle, so this is a pass-through over
 * `AgreementStatus`. The one extra value — `Pending` — represents a Pending
 * program request that hasn't yet resulted in an agreement (admin hasn't
 * approved/rejected). NOTE: "Pending" is a program-request status, not an
 * agreement status — it is deliberately NOT recased.
 */
export type SwitcherLifecycleStatus = "Pending" | AgreementStatus;

export type LifecycleInputs = {
  agreementStatus?: AgreementStatus | null;
  /** True when the agreement ever entered force (activatedAt non-null). */
  paymentLinked?: boolean;
  programRequestStatus?: ProgramRequestStatus | null;
};

/**
 * Returns the user-facing lifecycle status for a switcher row: the agreement
 * status when one exists; "Pending" for a request-only row.
 */
export function toLifecycleStatus(
  inputs: LifecycleInputs,
): SwitcherLifecycleStatus | null {
  const { agreementStatus, programRequestStatus } = inputs;

  if (agreementStatus != null) {
    return agreementStatus;
  }

  if (programRequestStatus === ProgramRequestStatus.Pending) {
    return "Pending";
  }

  return null;
}
