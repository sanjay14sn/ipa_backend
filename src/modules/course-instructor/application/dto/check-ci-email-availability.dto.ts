import { IsEmail, IsInt, IsOptional } from "class-validator";
import { Type } from "class-transformer";

/** Eager-uniqueness probe for course-instructor emails. */
export class CheckCiEmailAvailabilityDto {
  @IsEmail()
  value!: string;

  /** Exclude this course instructor (self) when editing. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}
