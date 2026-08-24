import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

const FEE_RULES = [
  "REG_PLUS_FULL_COURSE",
  "REG_PLUS_FIRST_MONTH",
  "REG_ONLY",
  "CUSTOM",
] as const;

const DURATION_OPTIONS = ["level", "custom"] as const;
const SESSIONS_OPTIONS = ["3", "4", "5", "custom"] as const;

export class SaveStudentFeeConfigurationDto {
  @IsIn(FEE_RULES)
  feeRule!: (typeof FEE_RULES)[number];

  @IsNumber()
  @Min(0)
  registrationFee!: number;

  @IsNumber()
  @Min(0)
  courseFee!: number;

  @IsString()
  startDate!: string;

  @IsString()
  endDate!: string;

  @IsBoolean()
  isManualEndDate!: boolean;

  @IsIn(DURATION_OPTIONS)
  durationOption!: (typeof DURATION_OPTIONS)[number];

  @IsInt()
  @Min(1)
  durationMonths!: number;

  @IsIn(SESSIONS_OPTIONS)
  sessionsOption!: (typeof SESSIONS_OPTIONS)[number];

  @IsInt()
  @Min(1)
  sessionsPerMonth!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  installmentDays?: number;
}
