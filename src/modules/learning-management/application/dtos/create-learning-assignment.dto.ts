import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

export class CreateLearningAssignmentDto {
  @IsInt()
  bookId!: number;

  @IsOptional()
  @IsInt()
  chapterId?: number;

  @IsInt()
  @Min(1)
  pageFrom!: number;

  @IsInt()
  @Min(1)
  pageTo!: number;

  @IsIn(["INDIVIDUAL", "BATCH"])
  targetType!: "INDIVIDUAL" | "BATCH";

  @IsOptional()
  @IsInt()
  batchId?: number;

  @IsArray()
  @IsInt({ each: true })
  studentIds!: number[];

  @IsDateString()
  assignedDate!: string;

  @IsDateString()
  dueDate!: string;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsOptional()
  @IsIn(["NORMAL", "IMPORTANT"])
  priority?: "NORMAL" | "IMPORTANT";
}
