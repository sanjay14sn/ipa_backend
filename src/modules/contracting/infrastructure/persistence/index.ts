import { Agreement } from "./agreement.model";
import { CIAgreementModel } from "./ci-agreement.model";
import { AgreementSignatureAudit } from "./agreement-signature-audit.model";

export { Agreement, CIAgreementModel, AgreementSignatureAudit };

export const contractingModels = [
  Agreement,
  CIAgreementModel,
  AgreementSignatureAudit,
];
