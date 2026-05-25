import {
  FranchiseePaymentEntity,
  FranchiseePaymentProps,
} from "../entities/franchisee-payment.entity";
import { PaymentRecordStatus, PaymentType } from "@shared/enums/domain.enums";

export interface IFranchiseePaymentRepository {
  findById(id: number): Promise<FranchiseePaymentEntity | null>;
  findOne(
    where: Partial<FranchiseePaymentProps>,
  ): Promise<FranchiseePaymentEntity | null>;
  create(
    data: Omit<FranchiseePaymentProps, "id">,
  ): Promise<FranchiseePaymentEntity>;
  update(id: number, patch: Partial<FranchiseePaymentProps>): Promise<void>;
  findCompletedFees(
    franchiseId: string,
    types: PaymentType[],
  ): Promise<FranchiseePaymentEntity[]>;
  findLatestCompletedFeePaymentId(franchiseId: string): Promise<number | null>;
}
