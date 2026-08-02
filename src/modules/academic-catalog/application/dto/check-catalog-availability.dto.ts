import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { Type } from "class-transformer";

/** Eager-uniqueness probes for the catalog admin dialogs. */

export class CheckProgramNameDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}

export class CheckLevelOrderDto {
  @Type(() => Number)
  @IsInt()
  streamId!: number;

  @Type(() => Number)
  @IsInt()
  displayOrder!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}

export class CheckCiTrainingLevelDto {
  @Type(() => Number)
  @IsInt()
  programId!: number;

  @IsIn(["code", "displayOrder"])
  field!: "code" | "displayOrder";

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  value!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}

export class CheckStreamTransitionDto {
  @Type(() => Number)
  @IsInt()
  programId!: number;

  @Type(() => Number)
  @IsInt()
  fromStreamId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  excludeId?: number;
}
