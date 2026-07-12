import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from "class-validator";
import { AgreementKind } from "@shared/enums/domain.enums";

/**
 * Admin manual-draft creation. Only FRANCHISE drafts are creatable by hand —
 * PROGRAM agreements are born through program-request approval and CI
 * agreements through instructor approval.
 */
export class CreateAgreementDto {
  @IsOptional()
  @IsIn([AgreementKind.FRANCHISE])
  kind?: AgreementKind;

  @IsString()
  @IsNotEmpty()
  franchiseId: string;

  @Type(() => Number)
  @IsInt()
  franchiseeId: number;

  @Type(() => Number)
  @IsInt()
  programId: number;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
