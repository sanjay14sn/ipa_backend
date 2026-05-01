import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { PaymentAlreadySettledError } from '../../billing.errors';

export interface FranchiseePaymentProps {
  id: number;
  payerType: PaymentPayerType;
  franchiseeId: number | null;
  courseInstructorId: number | null;
  franchiseId: string | null;
  type: PaymentType;
  orderId: number | null;
  agreementId: number | null;
  receivableItemId: number | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  amount: number;
  currency: string;
  status: PaymentRecordStatus;
  paidAt: Date | null;
  acquirerData: Record<string, unknown> | null;
}

export class FranchiseePaymentEntity {
  private constructor(private readonly props: FranchiseePaymentProps) {}

  static reconstitute(props: FranchiseePaymentProps): FranchiseePaymentEntity {
    return new FranchiseePaymentEntity(props);
  }

  get id() { return this.props.id; }
  get payerType() { return this.props.payerType; }
  get franchiseeId() { return this.props.franchiseeId; }
  get courseInstructorId() { return this.props.courseInstructorId; }
  get franchiseId() { return this.props.franchiseId; }
  get type() { return this.props.type; }
  get orderId() { return this.props.orderId; }
  get agreementId() { return this.props.agreementId; }
  get receivableItemId() { return this.props.receivableItemId; }
  get status() { return this.props.status; }
  get paidAt() { return this.props.paidAt; }
  get acquirerData() { return this.props.acquirerData; }

  complete(razorpayPaymentId: string): FranchiseePaymentEntity {
    if (this.props.status !== PaymentRecordStatus.Pending) {
      throw new PaymentAlreadySettledError();
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.Completed,
      razorpayPaymentId,
      paidAt: new Date(),
    });
  }

  abandon(note: string): FranchiseePaymentEntity {
    if (this.props.status !== PaymentRecordStatus.Pending) {
      return this;
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.Failed,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        clientCancelled: true,
        failureNote: note,
        abandonedAt: new Date().toISOString(),
      },
    });
  }

  toCompletionPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      razorpayPaymentId: this.props.razorpayPaymentId,
      paidAt: this.props.paidAt,
    };
  }

  toAbandonPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      acquirerData: this.props.acquirerData,
    };
  }
}
