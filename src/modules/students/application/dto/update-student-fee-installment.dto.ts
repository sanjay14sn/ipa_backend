import { Allow, IsNumber, IsOptional, IsString, Min } from "class-validator";

export class UpdateStudentFeeInstallmentDto {
  @IsNumber()
  @Min(0)
  amount!: number;

  @IsString()
  dueDate!: string;

  /** ISO datetime when paid; omit or send null to mark as not paid. */
  @Allow()
  @IsOptional()
  @IsString()
  paidAt?: string | null;
}
