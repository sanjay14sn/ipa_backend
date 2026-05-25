import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export class BulkUpsertSupplierItemTermLineDto {
  @IsInt()
  inventoryItemId: number;

  @IsOptional()
  @IsString()
  supplierSku?: string;

  @IsOptional()
  @IsBoolean()
  isPreferred?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  currentUnitCost?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  leadTimeDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  moq?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  casePack?: number;
}

export class BulkUpsertSupplierItemTermsDto {
  @IsInt()
  supplierId: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BulkUpsertSupplierItemTermLineDto)
  lines: BulkUpsertSupplierItemTermLineDto[];
}
