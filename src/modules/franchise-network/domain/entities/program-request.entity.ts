import { ProgramRequestStatus } from "@shared/enums/domain.enums";
import { ProgramRequestInvalidTransitionError } from "../../franchise-network.errors";

export interface ProgramRequestProps {
  id: number;
  franchiseId: string;
  programId: number;
  franchiseeId: number;
  status: ProgramRequestStatus;
  agreementId: number | null;
  requestedAt: Date;
  approvedAt: Date | null;
  /**
   * Post-refactor, "activation" lives entirely on the agreement
   * (status=Valid). This column is kept for historical / audit purposes only.
   */
  activatedAt: Date | null;
  rejectedAt: Date | null;
  rejectionReason: string | null;
  /** Kept for legacy data; new cancellations are recorded as Rejected. */
  cancelledAt: Date | null;
  createdBy: number;
  updatedBy: number | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

/**
 * ProgramRequest is now a HISTORICAL RECORD ONLY. It tracks who asked for
 * what, when, and what the admin decided — but it doesn't drive any UI
 * state. The linked Agreement's status is the single source of truth.
 *
 * Statuses (3-value collapse):
 *   - Pending  : franchisee submitted, awaiting admin
 *   - Approved : admin approved → spawned an Agreement(status=Approved)
 *                in the same transaction
 *   - Rejected : admin rejected; no Agreement exists
 */
const TERMINAL_STATUSES: ProgramRequestStatus[] = [
  ProgramRequestStatus.Approved,
  ProgramRequestStatus.Rejected,
];

export class ProgramRequestEntity {
  private constructor(private readonly props: ProgramRequestProps) {}

  static create(input: {
    franchiseId: string;
    programId: number;
    franchiseeId: number;
    createdBy: number;
  }): ProgramRequestEntity {
    return new ProgramRequestEntity({
      id: 0,
      franchiseId: input.franchiseId,
      programId: input.programId,
      franchiseeId: input.franchiseeId,
      status: ProgramRequestStatus.Pending,
      agreementId: null,
      requestedAt: new Date(),
      approvedAt: null,
      activatedAt: null,
      rejectedAt: null,
      rejectionReason: null,
      cancelledAt: null,
      createdBy: input.createdBy,
      updatedBy: null,
    });
  }

  static reconstitute(props: ProgramRequestProps): ProgramRequestEntity {
    return new ProgramRequestEntity(props);
  }

  /**
   * Admin approves the request. Pending → Approved.
   *
   * The agreement is created in the SAME transaction (with status=Approved
   * and all mandatory terms filled in), and its id is linked here. This is a
   * one-way terminal-ish state: the request itself doesn't transition further;
   * everything that happens after (signing, payment, suspension) is reflected
   * on the linked agreement.
   */
  approve(agreementId: number, approvedBy: number): ProgramRequestEntity {
    if (this.props.status !== ProgramRequestStatus.Pending) {
      throw new ProgramRequestInvalidTransitionError(
        "approve",
        this.props.status,
      );
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.Approved,
      agreementId,
      approvedAt: new Date(),
      updatedBy: approvedBy,
    });
  }

  /** Admin rejects the request. Pending → Rejected. */
  reject(reason: string, rejectedBy: number): ProgramRequestEntity {
    if (this.props.status !== ProgramRequestStatus.Pending) {
      throw new ProgramRequestInvalidTransitionError(
        "reject",
        this.props.status,
      );
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.Rejected,
      rejectedAt: new Date(),
      rejectionReason: reason,
      updatedBy: rejectedBy,
    });
  }

  /**
   * Legacy entry point — pre-refactor this performed a Pending→Cancelled
   * transition. Post-refactor cancellation is recorded as Rejected (the
   * historical record only distinguishes admin-action terminal states).
   * Kept for callers that haven't been updated yet.
   */
  cancel(cancelledBy: number, reason = "cancelled"): ProgramRequestEntity {
    if (TERMINAL_STATUSES.includes(this.props.status)) {
      throw new ProgramRequestInvalidTransitionError(
        "cancel",
        this.props.status,
      );
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.Rejected,
      rejectedAt: new Date(),
      cancelledAt: new Date(),
      rejectionReason: reason,
      updatedBy: cancelledBy,
    });
  }

  get id(): number {
    return this.props.id;
  }

  get status(): ProgramRequestStatus {
    return this.props.status;
  }

  get franchiseId(): string {
    return this.props.franchiseId;
  }

  get franchiseeId(): number {
    return this.props.franchiseeId;
  }

  get programId(): number {
    return this.props.programId;
  }

  get agreementId(): number | null {
    return this.props.agreementId;
  }

  /**
   * Post-refactor "isActive" no longer has meaning on a program request — the
   * agreement is the source of truth. Returns true iff the request was
   * approved (so an agreement exists). Callers that care about the agreement
   * being Valid should check `agreement.status` instead.
   */
  isActive(): boolean {
    return this.props.status === ProgramRequestStatus.Approved;
  }

  toProps(): ProgramRequestProps {
    return { ...this.props };
  }
}
