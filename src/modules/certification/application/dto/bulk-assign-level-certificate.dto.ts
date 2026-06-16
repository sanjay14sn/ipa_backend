import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Min,
  ValidateNested,
} from "class-validator";

class BulkAssignLevelCertificateEntryDto {
  @IsInt()
  @Min(1)
  certificateTemplateId: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;
}

export class BulkAssignLevelCertificateDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BulkAssignLevelCertificateEntryDto)
  items: BulkAssignLevelCertificateEntryDto[];
}
