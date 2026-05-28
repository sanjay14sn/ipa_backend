import {
  StudentInactiveError,
  StudentIdAlreadyRequestedError,
  StudentIdAlreadyIssuedError,
  StudentIdNotRequestedError,
} from "../../students.errors";

export type IdCardStatus = "Not Requested" | "Requested" | "Issued";
export type StudentLifecycleStatus =
  | "ACTIVE"
  | "AT_RISK"
  | "EXTENDED"
  | "INVALIDATED"
  | "REACTIVATED";
export type StudentLifecycleInvalidationReason =
  "CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE";

export type StudentStatus = "active" | "inactive" | "completed";

export interface StudentProps {
  id: number;
  franchiseId: string;
  programId: number;
  levelId: number;
  name: string;
  rollNo: string;
  sex: string;
  dateOfBirth: string;
  status: StudentStatus;
  idIssued: IdCardStatus;
  idIssueDate: string | null;
  idRequestedAt: Date | null;
  updatedBy: number | null;
}

export class StudentEntity {
  private constructor(private readonly props: StudentProps) {}

  static reconstitute(props: StudentProps): StudentEntity {
    return new StudentEntity(props);
  }

  promoteToLevel(levelId: number, updatedBy: number): StudentEntity {
    if (this.props.status !== "active") throw new StudentInactiveError();
    return new StudentEntity({ ...this.props, levelId, updatedBy });
  }

  graduate(): StudentEntity {
    return new StudentEntity({ ...this.props, status: "completed" });
  }

  requestIdCard(): StudentEntity {
    if (this.props.status !== "active") throw new StudentInactiveError();
    if (this.props.idIssued === "Requested")
      throw new StudentIdAlreadyRequestedError();
    if (this.props.idIssued === "Issued")
      throw new StudentIdAlreadyIssuedError();
    return new StudentEntity({
      ...this.props,
      idIssued: "Requested",
      idRequestedAt: new Date(),
    });
  }

  issueIdCard(issuedAt: string): StudentEntity {
    if (this.props.idIssued !== "Requested")
      throw new StudentIdNotRequestedError();
    return new StudentEntity({
      ...this.props,
      idIssued: "Issued",
      idIssueDate: issuedAt,
    });
  }

  toProps(): StudentProps {
    return { ...this.props };
  }

  toLevelUpdate(): { levelId: number; updatedBy: number } {
    return { levelId: this.props.levelId, updatedBy: this.props.updatedBy! };
  }

  toIdUpdate(): {
    idIssued: IdCardStatus;
    idIssueDate: string | null;
    idRequestedAt?: Date | null;
  } {
    return {
      idIssued: this.props.idIssued,
      idIssueDate: this.props.idIssueDate,
      idRequestedAt: this.props.idRequestedAt,
    };
  }
}
