import { FranchiseeAlreadyInactiveError } from "../../partner-identity.errors";

export interface FranchiseeProps {
  id: number;
  isActive: boolean;
  refreshToken: string | null;
  franchiseeSignature: string | null;
}

export class FranchiseeEntity {
  private constructor(private readonly props: FranchiseeProps) {}

  static create(): FranchiseeEntity {
    return new FranchiseeEntity({
      id: 0,
      isActive: true,
      refreshToken: null,
      franchiseeSignature: null,
    });
  }

  static reconstitute(props: FranchiseeProps): FranchiseeEntity {
    return new FranchiseeEntity(props);
  }

  deactivate(): FranchiseeEntity {
    if (!this.props.isActive) throw new FranchiseeAlreadyInactiveError();
    return new FranchiseeEntity({ ...this.props, isActive: false });
  }

  storeRefreshToken(hashed: string | null): FranchiseeEntity {
    return new FranchiseeEntity({ ...this.props, refreshToken: hashed });
  }

  setSignature(path: string): FranchiseeEntity {
    return new FranchiseeEntity({ ...this.props, franchiseeSignature: path });
  }

  hasSignature(): boolean {
    return this.props.franchiseeSignature != null;
  }

  toProps(): FranchiseeProps {
    return { ...this.props };
  }
}
