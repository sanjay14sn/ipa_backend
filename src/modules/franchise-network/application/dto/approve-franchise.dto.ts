import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class ApproveFranchiseDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  programId?: number;

  /** Admin-chosen portal password for the franchisee (no auto-generation). */
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}
