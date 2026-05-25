import { ErrorException } from "@shared/errors/error-exception";
import type {
  CertificateStatus,
  CertificateDispatchStatus,
} from "../../infrastructure/persistence/student-level-progression.model";

/**
 * Plain-props view of a StudentLevelProgression row, narrowed to fields the
 * dispatch state machine cares about. Other persisted columns (marks, materials,
 * lifecycle) are deliberately omitted — methods on this entity only enforce
 * certificate-dispatch invariants. Reconstitute from the model via
 * `StudentLevelProgressionMapper.toDispatchProps()`.
 */
export interface StudentLevelProgressionDispatchProps {
  id: number;
  studentId: number;
  levelId: number;
  certificateStatus: CertificateStatus;
  certificateDispatchStatus: CertificateDispatchStatus;
  certificateDispatchedAt: Date | null;
  dispatchOrderId: number | null;
}

/**
 * Domain entity that owns the certificate-dispatch state machine.
 *
 * Invariants:
 * - Only a row with `certificateStatus === 'ISSUED'` AND
 *   `certificateDispatchStatus === 'NOT_DISPATCHED'` can transition to DISPATCHED.
 * - `markDispatched` is idempotency-safe by virtue of throwing on the second call.
 */
export class StudentLevelProgressionEntity {
  private constructor(
    private readonly props: StudentLevelProgressionDispatchProps,
  ) {}

  static reconstitute(
    props: StudentLevelProgressionDispatchProps,
  ): StudentLevelProgressionEntity {
    return new StudentLevelProgressionEntity(props);
  }

  toProps(): StudentLevelProgressionDispatchProps {
    return { ...this.props };
  }

  get id(): number {
    return this.props.id;
  }

  canBeDispatched(): boolean {
    return (
      this.props.certificateStatus === "ISSUED" &&
      this.props.certificateDispatchStatus === "NOT_DISPATCHED"
    );
  }

  markDispatched(
    dispatchOrderId: number,
    dispatchedAt: Date,
  ): StudentLevelProgressionEntity {
    if (!this.canBeDispatched()) {
      throw new ErrorException(
        "INVALID_STATE",
        `Progression ${this.props.id} cannot be dispatched ` +
          `(status=${this.props.certificateStatus}, ` +
          `dispatch=${this.props.certificateDispatchStatus})`,
      );
    }
    return new StudentLevelProgressionEntity({
      ...this.props,
      certificateDispatchStatus: "DISPATCHED",
      certificateDispatchedAt: dispatchedAt,
      dispatchOrderId,
    });
  }
}
