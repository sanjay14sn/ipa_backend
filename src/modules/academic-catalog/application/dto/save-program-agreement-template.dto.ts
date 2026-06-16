import { IsObject } from "class-validator";
import type { AgreementContent } from "@shared/types/agreement-content";

export class SaveProgramAgreementTemplateDto {
  /**
   * Full agreement content (sections/points with `{token}` placeholders).
   * Structural validity is enforced in the domain entity on save.
   */
  @IsObject()
  content: AgreementContent;
}
