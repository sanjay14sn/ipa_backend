import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SetFranchiseTermsDto {
  @Type(() => Number)
  @IsInt()
  programId: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  franchiseFee: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyFee: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  royalty: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  materialCost: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  kitCost: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  ciShare: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  franchiseShare: number;

  @IsBoolean()
  gstFranchiseFee: boolean;

  @IsBoolean()
  gstRoyalty: boolean;

  @IsBoolean()
  gstMaterialCost: boolean;

  @IsBoolean()
  installment: boolean;

  @ValidateIf((dto: SetFranchiseTermsDto) => dto.installment === true)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  installmentMonths?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  downPaymentAmount?: number | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;
}
