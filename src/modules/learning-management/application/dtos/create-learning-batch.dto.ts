import { IsArray, IsInt, IsOptional, IsString, Min } from "class-validator";

export class CreateLearningBatchDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsInt()
  levelId?: number;

  @IsOptional()
  @IsInt()
  coordinatorInstructorId?: number;

  @IsArray()
  @IsInt({ each: true })
  studentIds!: number[];
}

export class UpdateLearningBatchDto extends CreateLearningBatchDto {}
