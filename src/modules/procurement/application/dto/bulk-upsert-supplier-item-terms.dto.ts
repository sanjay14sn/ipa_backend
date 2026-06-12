import { OmitType } from "@nestjs/mapped-types";
import { ArrayMinSize, IsArray, IsInt, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { UpsertSupplierItemTermDto } from "./upsert-supplier-item-term.dto";

export class BulkUpsertSupplierItemTermLineDto extends OmitType(
  UpsertSupplierItemTermDto,
  ["supplierId"] as const,
) {}

export class BulkUpsertSupplierItemTermsDto {
  @IsInt()
  supplierId: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BulkUpsertSupplierItemTermLineDto)
  lines: BulkUpsertSupplierItemTermLineDto[];
}
