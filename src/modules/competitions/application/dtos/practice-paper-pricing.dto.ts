import { IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, Min, ValidateNested } from "class-validator";
import { Type } from "class-transformer";

export class CreatePracticePaperPricingPlanDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  paidQuestionPapers!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  bonusQuestionPapers?: number;

  @IsNumber()
  @Min(0)
  priceInr!: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  displayOrder?: number;

  @IsOptional()
  @IsString()
  startsAt?: string | null;

  @IsOptional()
  @IsString()
  endsAt?: string | null;
}

export class UpdatePracticePaperPricingPlanDto extends CreatePracticePaperPricingPlanDto {}

export class PurchasePracticePaperPlanDto {
  @IsInt()
  studentId!: number;

  @IsInt()
  planId!: number;
}

export class VerifyPracticePaperPaymentDto {
  @IsString()
  razorpayOrderId!: string;

  @IsString()
  razorpayPaymentId!: string;

  @IsString()
  signature!: string;
}

export class StartPracticePaperAttemptDto {
  @IsInt()
  mappingId!: number;

  @IsString()
  questionPaperId!: string;
}

export class PracticePaperSectionAnswerDto {
  @IsInt()
  qNo!: number;

  @IsOptional()
  @IsNumber()
  value!: number | null;
}

export class SubmitPracticePaperSectionDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PracticePaperSectionAnswerDto)
  answers!: PracticePaperSectionAnswerDto[];
}
