import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

export class UpsertSupplierItemTermDto {
  @IsInt()
  supplierId: number;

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
