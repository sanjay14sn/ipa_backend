import { CiStatus } from "../../../../shared-kernel/enums/domain.enums";
import { CiInvalidTransitionError } from "../../course-instructor.errors";

export interface CourseInstructorProps {
  id: number;
  status: CiStatus;
  updatedBy: number | null;
}

export class CourseInstructorEntity {
  private constructor(private readonly props: CourseInstructorProps) {}

  static reconstitute(props: CourseInstructorProps): CourseInstructorEntity {
    return new CourseInstructorEntity(props);
  }

  approve(adminId: number): CourseInstructorEntity {
    if (this.props.status !== CiStatus.Pending) {
      throw new CiInvalidTransitionError("approve", this.props.status);
    }
    return new CourseInstructorEntity({
      ...this.props,
      status: CiStatus.Approved,
      updatedBy: adminId,
    });
  }

  reject(adminId: number): CourseInstructorEntity {
    if (this.props.status !== CiStatus.Pending) {
      throw new CiInvalidTransitionError("reject", this.props.status);
    }
    return new CourseInstructorEntity({
      ...this.props,
      status: CiStatus.Rejected,
      updatedBy: adminId,
    });
  }

  assertCanReceiveCredentials(): void {
    if (
      this.props.status === CiStatus.Pending ||
      this.props.status === CiStatus.Rejected
    ) {
      throw new CiInvalidTransitionError(
        "issue credentials to",
        this.props.status,
      );
    }
  }

  toStatusPatch(): { status: CiStatus; updatedBy: number | null } {
    return { status: this.props.status, updatedBy: this.props.updatedBy };
  }
}
