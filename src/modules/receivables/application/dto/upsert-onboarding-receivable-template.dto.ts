import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpsertOnboardingReceivableTemplateDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  franchiseFeePrincipal: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  downPaymentAmount?: number | null;

  @ValidateIf((value) => value.installmentMonths != null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  installmentMonths: number;

  @Type(() => Number)
  @IsInt()
  franchiseeId: number;
}

