import { Type } from "class-transformer";
import {
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  Min,
} from "class-validator";

export class ApproveFranchiseCompetitionDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  markupFee!: number;

  @IsOptional()
  @IsArray()
  markupBreakdown?: Record<string, unknown>[];

  @IsDateString()
  franchiseClosingDate!: string;
}
