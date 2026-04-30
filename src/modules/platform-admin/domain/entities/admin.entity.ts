export interface AdminProps {
  id: number;
  emailId: string;
  refreshToken: string | null;
}

export class AdminEntity {
  private constructor(private readonly props: AdminProps) {}

  static reconstitute(props: AdminProps): AdminEntity {
    return new AdminEntity(props);
  }

  storeRefreshTokenHash(hashed: string | null): AdminEntity {
    return new AdminEntity({ ...this.props, refreshToken: hashed });
  }

  toProps(): AdminProps {
    return { ...this.props };
  }
}
