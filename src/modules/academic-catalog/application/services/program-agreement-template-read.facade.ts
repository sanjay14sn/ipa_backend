import { Injectable } from "@nestjs/common";
import { AgreementTemplateKind } from "@shared/types/agreement-content";
import { ProgramAgreementTemplateService } from "./program-agreement-template.service";
import type { ProgramAgreementTemplateProps } from "../../domain/entities/program-agreement-template.entity";

/**
 * Cross-context read access to program agreement templates, for the
 * `contracting` context to look up the template to snapshot onto an agreement.
 */
@Injectable()
export class ProgramAgreementTemplateReadFacade {
  constructor(private readonly service: ProgramAgreementTemplateService) {}

  getCurrentOrDefault(
    programId: number | null,
    kind: AgreementTemplateKind,
  ): Promise<ProgramAgreementTemplateProps | null> {
    return this.service.getCurrentOrDefault(programId, kind);
  }

  getVersion(id: number): Promise<ProgramAgreementTemplateProps | null> {
    return this.service.getVersion(id);
  }
}
