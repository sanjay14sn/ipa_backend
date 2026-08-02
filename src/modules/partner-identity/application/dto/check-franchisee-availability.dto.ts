import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { Type } from "class-transformer";

/** Eager-uniqueness probe for the admin franchise-setup wizard. */
export class CheckFranchiseeAvailabilityDto {
  @IsIn(["email", "phone"])
  field!: "email" | "phone";

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  value!: string;

  /** Exclude this franchisee (self) when editing. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}
