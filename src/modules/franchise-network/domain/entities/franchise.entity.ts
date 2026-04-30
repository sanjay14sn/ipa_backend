import { FranchiseStatus } from '@shared/enums/domain.enums';
import { FranchiseInvalidTransitionError } from '../../franchise-network.errors';

export interface FranchiseProps {
  id: string;
  status: FranchiseStatus;
  franchiseeId: number;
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
      throw new FranchiseInvalidTransitionError('approve', this.props.status);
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
      throw new FranchiseInvalidTransitionError('activate', this.props.status);
    }
    return new FranchiseEntity({ ...this.props, status: FranchiseStatus.Active });
  }

  suspend(): FranchiseEntity {
    if (this.props.status === FranchiseStatus.Suspended) {
      throw new FranchiseInvalidTransitionError('suspend', this.props.status);
    }
    return new FranchiseEntity({ ...this.props, status: FranchiseStatus.Suspended });
  }

  isActive(): boolean {
    return this.props.status === FranchiseStatus.Active;
  }

  toProps(): FranchiseProps {
    return { ...this.props };
  }
}
