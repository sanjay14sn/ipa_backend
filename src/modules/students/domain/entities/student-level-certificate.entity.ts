import { ErrorException } from "@shared/errors/error-exception";
import type {
  CertificateStatus,
  CertificateDispatchStatus,
} from "../../infrastructure/persistence/student-level-progression.model";

/**
 * Plain-props view of a StudentLevelCertificate row, narrowed to the fields the
 * dispatch state machine cares about. Reconstitute via
 * `StudentLevelCertificateMapper.toDispatchProps()`.
 */
export interface StudentLevelCertificateDispatchProps {
  id: number;
  progressionId: number;
  studentId: number;
  levelId: number;
  certificateStatus: CertificateStatus;
  certificateDispatchStatus: CertificateDispatchStatus;
  certificateDispatchedAt: Date | null;
  dispatchOrderId: number | null;
}

/**
 * Domain entity owning the per-cert dispatch state machine.
 *
 * Invariant: only an ISSUED + NOT_DISPATCHED certificate can transition to
 * DISPATCHED. `markDispatched` throws on a second call (idempotency-safe).
 */
export class StudentLevelCertificateEntity {
  private constructor(
    private readonly props: StudentLevelCertificateDispatchProps,
  ) {}

  static reconstitute(
    props: StudentLevelCertificateDispatchProps,
  ): StudentLevelCertificateEntity {
    return new StudentLevelCertificateEntity(props);
  }

  toProps(): StudentLevelCertificateDispatchProps {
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
  ): StudentLevelCertificateEntity {
    if (!this.canBeDispatched()) {
      throw new ErrorException(
        "INVALID_STATE",
        `Certificate ${this.props.id} cannot be dispatched ` +
          `(status=${this.props.certificateStatus}, ` +
          `dispatch=${this.props.certificateDispatchStatus})`,
      );
    }
    return new StudentLevelCertificateEntity({
      ...this.props,
      certificateDispatchStatus: "DISPATCHED",
      certificateDispatchedAt: dispatchedAt,
      dispatchOrderId,
    });
  }
}
