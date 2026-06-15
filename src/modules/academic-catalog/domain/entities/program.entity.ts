import { ProgramNameRequiredError } from "../../academic-catalog.errors";

export interface ProgramProps {
  id: number;
  name: string;
  code: string | null;
  description: string | null;
  isActive: boolean;
  createdBy: number;
  updatedBy: number;
}

export class ProgramEntity {
  private constructor(private readonly props: ProgramProps) {}

  static create(
    name: string,
    adminId: number,
    code?: string | null,
  ): ProgramEntity {
    const trimmed = name?.trim();
    if (!trimmed) throw new ProgramNameRequiredError();
    const trimmedCode = code?.trim();
    return new ProgramEntity({
      id: 0,
      name: trimmed,
      code: trimmedCode ? trimmedCode : null,
      description: null,
      isActive: true,
      createdBy: adminId,
      updatedBy: adminId,
    });
  }

  static reconstitute(props: ProgramProps): ProgramEntity {
    return new ProgramEntity(props);
  }

  rename(name: string, updatedBy: number): ProgramEntity {
    const trimmed = name?.trim();
    if (!trimmed) throw new ProgramNameRequiredError();
    return new ProgramEntity({ ...this.props, name: trimmed, updatedBy });
  }

  toProps(): ProgramProps {
    return { ...this.props };
  }
}
