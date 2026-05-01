import { FranchiseePayment } from '../persistence/franchisee-payment.model';
import { PaymentPayerType } from '@shared/enums/domain.enums';
import {
  FranchiseePaymentEntity,
  FranchiseePaymentProps,
} from '../../domain/entities/franchisee-payment.entity';

export class FranchiseePaymentMapper {
  static toDomain(model: FranchiseePayment): FranchiseePaymentEntity {
    const props: FranchiseePaymentProps = {
      id: model.id,
      payerType: model.payerType ?? PaymentPayerType.FRANCHISEE,
      franchiseeId: model.franchiseeId,
      courseInstructorId: model.courseInstructorId ?? null,
      franchiseId: model.franchiseId ?? null,
      type: model.type,
      orderId: model.orderId ?? null,
      agreementId: model.agreementId ?? null,
      receivableItemId: model.receivableItemId ?? null,
      razorpayOrderId: model.razorpayOrderId,
      razorpayPaymentId: model.razorpayPaymentId ?? null,
      amount: Number(model.amount),
      currency: model.currency,
      status: model.status,
      paidAt: model.paidAt ?? null,
      acquirerData: model.acquirerData ?? null,
    };
    return FranchiseePaymentEntity.reconstitute(props);
  }
}
