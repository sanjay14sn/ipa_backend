import { IsBoolean, IsInt, IsNumber, Min } from "class-validator";
import { Type } from "class-transformer";

/**
 * Admin-supplied terms for issuing a program renewal. The renewal fee is
 * `franchiseFee`; it can differ from the expired agreement's fee.
 */
export class RenewProgramAgreementDto {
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

  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;
}
