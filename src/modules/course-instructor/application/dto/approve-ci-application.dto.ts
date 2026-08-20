import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export class ApproveCiTrainingPlanRowDto {
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  order?: number;

  @IsOptional()
  @IsString()
  label?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelFrom: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelTo: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee: number;
}

export class ApproveCiApplicationDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;

  /** Admin-chosen portal password for the CI (no auto-generation). */
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  /**
   * Single-call approval: the training-fee plan rides the approval and is
   * validated + snapshotted into the CI agreement's terms at issuance. When
   * omitted, the admin ci-training create route stays the repair hatch.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ApproveCiTrainingPlanRowDto)
  trainingPlan?: ApproveCiTrainingPlanRowDto[];
}
