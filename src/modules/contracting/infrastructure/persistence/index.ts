import { Agreement } from "./agreement.model";
import { AgreementSignatory } from "./agreement-signatory.model";
import { AgreementSignatureAudit } from "./agreement-signature-audit.model";

export { Agreement, AgreementSignatory, AgreementSignatureAudit };

export const contractingModels = [
  Agreement,
  AgreementSignatory,
  AgreementSignatureAudit,
];
