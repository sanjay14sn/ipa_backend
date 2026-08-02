import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

/** Eager-uniqueness probe for franchise names. */
export class CheckFranchiseNameDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  /** Exclude this franchise (self) when editing. */
  @IsOptional()
  @IsString()
  excludeId?: string;

  /**
   * Default mirrors the DB partial index (`WHERE status != 'Rejected'`);
   * the admin back-fill wizard passes true to match its stricter any-status
   * pre-check.
   */
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === "") return undefined;
    return value === "true" || value === true || value === "1";
  })
  @IsBoolean()
  anyStatus?: boolean;
}
