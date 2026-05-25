export interface CertificateTemplateProps {
  id: number;
  programId: number;
  templatePdfPath: string;
  certificateTitle: string;
  issuerName: string;
  fieldCoordinates: Record<string, unknown>;
  additionalText: string | null;
  isActive: boolean;
  createdBy: number | null;
  updatedBy: number | null;
}

export class CertificateTemplateEntity {
  private constructor(private readonly props: CertificateTemplateProps) {}

  static reconstitute(
    props: CertificateTemplateProps,
  ): CertificateTemplateEntity {
    return new CertificateTemplateEntity(props);
  }

  toProps(): CertificateTemplateProps {
    return { ...this.props };
  }
}
