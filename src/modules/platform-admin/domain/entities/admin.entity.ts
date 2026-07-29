export interface AdminProps {
  id: number;
  emailId: string;
}

export class AdminEntity {
  private constructor(private readonly props: AdminProps) {}

  static reconstitute(props: AdminProps): AdminEntity {
    return new AdminEntity(props);
  }

  toProps(): AdminProps {
    return { ...this.props };
  }
}
