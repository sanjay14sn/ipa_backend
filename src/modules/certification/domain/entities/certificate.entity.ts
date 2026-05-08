import { CertificateAlreadyProcessedError } from '../../certification.errors';

export type CertificateStatus = 'Pending' | 'Issued' | 'Rejected';

export interface CertificateProps {
  id: number;
  studentId: number;
  instructorId: number | null;
  franchiseId: string;
  programId: number;
  levelId: number;
  requestDate: string;
  marksObtained: number | null;
  totalMarks: number | null;
  issueDate: string | null;
  status: CertificateStatus;
  certificatePdfPath: string | null;
  rejectionReason: string | null;
  createdBy: number;
  updatedBy: number | null;
}

export class CertificateEntity {
  private constructor(private readonly props: CertificateProps) {}

  static reconstitute(props: CertificateProps): CertificateEntity {
    return new CertificateEntity(props);
  }

  approve(adminId: number): CertificateEntity {
    if (this.props.status !== 'Pending') throw new CertificateAlreadyProcessedError();
    return new CertificateEntity({
      ...this.props,
      status: 'Issued',
      issueDate: new Date().toISOString().slice(0, 10),
      certificatePdfPath: null,
      updatedBy: adminId,
    });
  }

  reject(reason: string, adminId: number): CertificateEntity {
    if (this.props.status !== 'Pending') throw new CertificateAlreadyProcessedError();
    return new CertificateEntity({
      ...this.props,
      status: 'Rejected',
      rejectionReason: reason,
      updatedBy: adminId,
    });
  }

  toProps(): CertificateProps {
    return { ...this.props };
  }

  toApprovalPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      issueDate: this.props.issueDate,
      certificatePdfPath: this.props.certificatePdfPath,
      updatedBy: this.props.updatedBy,
    };
  }

  toRejectionPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      rejectionReason: this.props.rejectionReason,
      updatedBy: this.props.updatedBy,
    };
  }
}
