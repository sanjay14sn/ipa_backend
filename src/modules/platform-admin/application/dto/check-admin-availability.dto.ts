import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { Type } from "class-transformer";

/** Eager-uniqueness probe for admin accounts (emailId + name are unique). */
export class CheckAdminAvailabilityDto {
  @IsIn(["emailId", "name"])
  field!: "emailId" | "name";

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  value!: string;

  /** Exclude this admin (self) when editing. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}
