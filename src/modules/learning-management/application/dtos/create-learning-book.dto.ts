import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export class LearningBookChapterInputDto {
  @IsString()
  title!: string;

  @IsInt()
  @Min(1)
  pageFrom!: number;

  @IsInt()
  @Min(1)
  pageTo!: number;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class CreateLearningBookDto {
  @IsString()
  title!: string;

  @IsInt()
  programId!: number;

  @IsInt()
  levelId!: number;

  @IsString()
  subject!: string;

  @IsInt()
  @Min(1)
  totalPages!: number;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LearningBookChapterInputDto)
  chapters?: LearningBookChapterInputDto[];
}

export class UpdateLearningBookDto extends CreateLearningBookDto {}
