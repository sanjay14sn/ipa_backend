import { Certificate } from '../persistence/certificate.model';
import { CertificateEntity, CertificateProps } from '../../domain/entities/certificate.entity';

export class CertificateMapper {
  static toDomain(model: Certificate): CertificateEntity {
    const props: CertificateProps = {
      id: model.id,
      studentId: model.studentId,
      instructorId: model.instructorId ?? null,
      franchiseId: model.franchiseId,
      programId: model.programId,
      levelId: model.levelId,
      requestDate: model.requestDate,
      marksObtained: model.marksObtained ?? null,
      totalMarks: model.totalMarks ?? null,
      issueDate: model.issueDate ?? null,
      status: model.status,
      certificatePdfPath: model.certificatePdfPath ?? null,
      rejectionReason: model.rejectionReason ?? null,
      createdBy: model.createdBy,
      updatedBy: model.updatedBy ?? null,
    };
    return CertificateEntity.reconstitute(props);
  }
}
