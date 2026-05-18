import { ProgramRequestStatus } from '@shared/enums/domain.enums';
import { ProgramRequestInvalidTransitionError } from '../../franchise-network.errors';

export interface ProgramRequestProps {
  id: number;
  franchiseId: string;
  programId: number;
  franchiseeId: number;
  status: ProgramRequestStatus;
  agreementId: number | null;
  requestedAt: Date;
  approvedAt: Date | null;
  activatedAt: Date | null;
  rejectedAt: Date | null;
  rejectionReason: string | null;
  cancelledAt: Date | null;
  createdBy: number;
  updatedBy: number | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

const TERMINAL_STATUSES: ProgramRequestStatus[] = [
  ProgramRequestStatus.Active,
  ProgramRequestStatus.Rejected,
  ProgramRequestStatus.Cancelled,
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
      status: ProgramRequestStatus.Requested,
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

  /** Admin sets terms and links an agreement. Requested → TermsSet */
  approveWithAgreement(agreementId: number, approvedBy: number): ProgramRequestEntity {
    if (this.props.status !== ProgramRequestStatus.Requested) {
      throw new ProgramRequestInvalidTransitionError('approve with agreement', this.props.status);
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.TermsSet,
      agreementId,
      approvedAt: new Date(),
      updatedBy: approvedBy,
    });
  }

  /** Agreement is sent to franchisee for signature. TermsSet → PendingSignature */
  sendForSignature(updatedBy: number): ProgramRequestEntity {
    if (this.props.status !== ProgramRequestStatus.TermsSet) {
      throw new ProgramRequestInvalidTransitionError('send for signature', this.props.status);
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.PendingSignature,
      updatedBy,
    });
  }

  /** Franchisee signed the linked agreement. PendingSignature → Active */
  markSigned(activatedBy: number): ProgramRequestEntity {
    if (this.props.agreementId == null) {
      throw new ProgramRequestInvalidTransitionError('markSigned', this.props.status);
    }
    if (this.props.status !== ProgramRequestStatus.PendingSignature) {
      throw new ProgramRequestInvalidTransitionError('mark signed', this.props.status);
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.Active,
      activatedAt: new Date(),
      updatedBy: activatedBy,
    });
  }

  /** Admin rejects the request. Requested | TermsSet → Rejected */
  reject(reason: string, rejectedBy: number): ProgramRequestEntity {
    if (
      this.props.status !== ProgramRequestStatus.Requested &&
      this.props.status !== ProgramRequestStatus.TermsSet
    ) {
      throw new ProgramRequestInvalidTransitionError('reject', this.props.status);
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.Rejected,
      rejectedAt: new Date(),
      rejectionReason: reason,
      updatedBy: rejectedBy,
    });
  }

  /** Franchisee or admin cancels. Requested | TermsSet | PendingSignature → Cancelled */
  cancel(cancelledBy: number): ProgramRequestEntity {
    if (TERMINAL_STATUSES.includes(this.props.status)) {
      throw new ProgramRequestInvalidTransitionError('cancel', this.props.status);
    }
    return new ProgramRequestEntity({
      ...this.props,
      status: ProgramRequestStatus.Cancelled,
      cancelledAt: new Date(),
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

  isActive(): boolean {
    return this.props.status === ProgramRequestStatus.Active;
  }

  toProps(): ProgramRequestProps {
    return { ...this.props };
  }
}
