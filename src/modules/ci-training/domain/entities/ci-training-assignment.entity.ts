import { CITrainingAssignmentInvalidStateError } from "../../ci-training.errors";

export type AssignmentStatus =
  | "WAITING"
  | "ASSIGNED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface CITrainingAssignmentProps {
  id: number;
  status: AssignmentStatus;
}

export class CITrainingAssignmentEntity {
  private constructor(private readonly props: CITrainingAssignmentProps) {}

  static reconstitute(
    props: CITrainingAssignmentProps,
  ): CITrainingAssignmentEntity {
    return new CITrainingAssignmentEntity(props);
  }

  assertAssignable(): void {
    if (this.props.status !== "WAITING" && this.props.status !== "ASSIGNED") {
      throw new CITrainingAssignmentInvalidStateError(
        "reassigned — create a new retake for failed attempts",
      );
    }
  }

  assertCompletable(): void {
    if (this.props.status !== "ASSIGNED") {
      throw new CITrainingAssignmentInvalidStateError(
        "completed (not currently active)",
      );
    }
  }
}
