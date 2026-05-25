import { FranchiseStatus } from "@shared/enums/domain.enums";
import { FranchiseInvalidTransitionError } from "../../franchise-network.errors";

export interface FranchiseProps {
  id: string;
  status: FranchiseStatus;
  franchiseeId: number | null;
  approvedBy: number | null;
  approvedAt: Date | null;
}

export class FranchiseEntity {
  private constructor(private readonly props: FranchiseProps) {}

  static reconstitute(props: FranchiseProps): FranchiseEntity {
    return new FranchiseEntity(props);
  }

  approve(adminId: number): FranchiseEntity {
    if (this.props.status !== FranchiseStatus.Pending) {
      throw new FranchiseInvalidTransitionError("approve", this.props.status);
    }
    return new FranchiseEntity({
      ...this.props,
      status: FranchiseStatus.Approved,
      approvedBy: adminId,
      approvedAt: new Date(),
    });
  }

  activate(): FranchiseEntity {
    if (this.props.status !== FranchiseStatus.Approved) {
      throw new FranchiseInvalidTransitionError("activate", this.props.status);
    }
    return new FranchiseEntity({
      ...this.props,
      status: FranchiseStatus.Active,
    });
  }

  assertCanApprove(): void {
    if (this.props.status !== FranchiseStatus.Pending) {
      throw new FranchiseInvalidTransitionError("approve", this.props.status);
    }
  }

  assertCanSetTerms(): void {
    if (this.props.status !== FranchiseStatus.Pending) {
      throw new FranchiseInvalidTransitionError(
        "set terms for",
        this.props.status,
      );
    }
  }

  assertCanReject(): void {
    if (this.props.status !== FranchiseStatus.Pending) {
      throw new FranchiseInvalidTransitionError("reject", this.props.status);
    }
  }

  suspend(): FranchiseEntity {
    if (this.props.status === FranchiseStatus.Suspended) {
      throw new FranchiseInvalidTransitionError("suspend", this.props.status);
    }
    if (
      this.props.status === FranchiseStatus.Pending ||
      this.props.status === FranchiseStatus.Rejected
    ) {
      throw new FranchiseInvalidTransitionError("suspend", this.props.status);
    }
    return new FranchiseEntity({
      ...this.props,
      status: FranchiseStatus.Suspended,
    });
  }

  isActive(): boolean {
    return this.props.status === FranchiseStatus.Active;
  }

  toProps(): FranchiseProps {
    return { ...this.props };
  }
}
