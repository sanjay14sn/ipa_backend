import { Type } from "class-transformer";
import { IsArray, IsInt, IsOptional, IsString } from "class-validator";

export class CreateLearningBatchDto {
  @IsString()
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  levelId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  coordinatorInstructorId?: number | null;

  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  studentIds!: number[];
}

export class UpdateLearningBatchDto extends CreateLearningBatchDto {}
