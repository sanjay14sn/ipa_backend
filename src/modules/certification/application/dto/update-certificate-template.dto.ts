import { PartialType } from "@nestjs/mapped-types";
import { SetCertificateTemplateDto } from "./set-certificate-template.dto";

export class UpdateCertificateTemplateDto extends PartialType(
  SetCertificateTemplateDto,
) {}
