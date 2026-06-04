import { Franchise } from "../persistence/franchise.model";
import {
  FranchiseEntity,
  FranchiseProps,
} from "../../domain/entities/franchise.entity";
import { FranchiseStatus, FranchiseType } from "@shared/enums/domain.enums";

export interface FranchiseReadDto {
  id: string;
  code: string | null;
  name: string;
  type: FranchiseType;
  /**
   * Application-review status only (Pending/Approved/Rejected). Operational
   * standing is NOT here — read it from the derived `validAgreementsCount` /
   * `isOperational` fields below, which the service populates.
   */
  status: FranchiseStatus;
  /** Derived: count of in-force (Valid) agreements, excluding CI agreements. */
  validAgreementsCount?: number;
  /** Derived: true when the franchise has at least one valid agreement. */
  isOperational?: boolean;
  address: string | null;
  city: string;
  state: string;
  pincode: string | null;
  franchiseeId: number;
  approvedBy: number | null;
  approvedAt: Date | null;
  rejectedBy: number | null;
  rejectedAt: Date | null;
  rejectionReason: string | null;
  assignedAdminId: number | null;
  assignedAt: Date | null;
  assignedByAdminId: number | null;
  createdAt: Date | undefined;
  updatedAt: Date | undefined;
}

export interface FranchiseePublicDto {
  id: number;
  name: string;
  dob: string;
  bloodGroup: string | null;
  communicationAddress: string | null;
  phone: string;
  email: string;
  education: string | null;
  occupation: string | null;
  reference: string | null;
}

export class FranchiseMapper {
  static toDomain(model: Franchise): FranchiseEntity {
    const props: FranchiseProps = {
      id: model.id,
      status: model.status,
      franchiseeId: model.franchiseeId,
      approvedBy: model.approvedBy ?? null,
      approvedAt: model.approvedAt ?? null,
    };
    return FranchiseEntity.reconstitute(props);
  }

  static toReadDto(model: Franchise): FranchiseReadDto {
    return {
      id: model.id,
      code: model.code ?? null,
      name: model.name,
      type: model.type,
      status: model.status,
      address: model.address ?? null,
      city: model.city,
      state: model.state,
      pincode: model.pincode ?? null,
      franchiseeId: model.franchiseeId,
      approvedBy: model.approvedBy ?? null,
      approvedAt: model.approvedAt ?? null,
      rejectedBy: model.rejectedBy ?? null,
      rejectedAt: model.rejectedAt ?? null,
      rejectionReason: model.rejectionReason ?? null,
      assignedAdminId: model.assignedAdminId ?? null,
      assignedAt: model.assignedAt ?? null,
      assignedByAdminId: model.assignedByAdminId ?? null,
      createdAt: (model as any).createdAt,
      updatedAt: (model as any).updatedAt,
    };
  }
}
