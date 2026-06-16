import { StudentLevelCertificate } from "../persistence/student-level-certificate.model";
import {
  StudentLevelCertificateEntity,
  StudentLevelCertificateDispatchProps,
} from "../../domain/entities/student-level-certificate.entity";

/**
 * Maps StudentLevelCertificate (Sequelize model row) ↔ domain entity props.
 * Narrow to dispatch-state fields, mirroring StudentLevelProgressionMapper.
 */
export class StudentLevelCertificateMapper {
  static toDispatchProps(
    row: StudentLevelCertificate,
  ): StudentLevelCertificateDispatchProps {
    const p = row.get({ plain: true }) as any;
    return {
      id: p.id,
      progressionId: p.progressionId,
      studentId: p.studentId,
      levelId: p.levelId,
      certificateStatus: p.certificateStatus,
      certificateDispatchStatus:
        p.certificateDispatchStatus ?? "NOT_DISPATCHED",
      certificateDispatchedAt: p.certificateDispatchedAt ?? null,
      dispatchOrderId: p.dispatchOrderId ?? null,
    };
  }

  static toDispatchEntity(
    row: StudentLevelCertificate,
  ): StudentLevelCertificateEntity {
    return StudentLevelCertificateEntity.reconstitute(
      this.toDispatchProps(row),
    );
  }
}
