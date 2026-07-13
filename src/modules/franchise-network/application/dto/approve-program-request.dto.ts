import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export class ProgramTermsDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  franchiseFee: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  kitCost: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  materialCost: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyFee: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  ciShare: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  franchiseShare: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  royalty: number;

  @IsBoolean()
  installment: boolean;

  // Required when installment === true — mirrors set-franchise-terms.dto so
  // the approval payload carries everything the terms-driven receivable plan
  // needs (installmentMonths/downPayment land in the agreement's terms).
  @ValidateIf((dto: ProgramTermsDto) => dto.installment === true)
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

  @IsBoolean()
  gstFranchiseFee: boolean;

  @IsBoolean()
  gstRoyalty: boolean;

  @IsBoolean()
  gstMaterialCost: boolean;
}

export class ApproveProgramRequestDto {
  @ValidateNested()
  @Type(() => ProgramTermsDto)
  terms: ProgramTermsDto;

  @IsOptional()
  @IsString()
  dateOfPayment?: string;

  @IsOptional()
  @IsString()
  dateOfJoining?: string;
}
