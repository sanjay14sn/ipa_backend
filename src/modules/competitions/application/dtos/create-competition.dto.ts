import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  Min,
  IsEnum,
  IsDateString,
  IsArray,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from "class-validator";
import { Type } from "class-transformer";
import { CompetitionType, CompetitionStatus } from "../../infrastructure/persistence/competition.model";

function parseDateOnly(value: string): number {
  const day = value.split("T")[0];
  return new Date(`${day}T00:00:00.000Z`).getTime();
}

export function assertClosingBeforeCompetitionDate(
  closingDate: string,
  competitionDate?: string | null,
): void {
  if (!competitionDate?.trim()) {
    return;
  }
  if (parseDateOnly(closingDate) >= parseDateOnly(competitionDate)) {
    throw new Error("Closing date must be before the competition date.");
  }
}

@ValidatorConstraint({ name: "ClosingBeforeCompetitionDate", async: false })
class ClosingBeforeCompetitionDateConstraint implements ValidatorConstraintInterface {
  validate(_: unknown, args: ValidationArguments): boolean {
    const { closingDate, competitionDate } = args.object as CreateCompetitionDto;
    if (!competitionDate?.trim() || !closingDate?.trim()) {
      return true;
    }
    return parseDateOnly(closingDate) < parseDateOnly(competitionDate);
  }

  defaultMessage(): string {
    return "Closing date must be before the competition date.";
  }
}

export class CreateCompetitionDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  baseFee: number;

  @IsDateString()
  @IsNotEmpty()
  @Validate(ClosingBeforeCompetitionDateConstraint)
  closingDate: string;

  @IsDateString()
  @IsOptional()
  competitionDate?: string;

  @IsEnum(["ONLINE", "OFFLINE", "BOTH"])
  type: CompetitionType;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  bothDiscountAmount?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  practicePaperCost?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  practicePaperCount?: number;

  @IsString()
  @IsOptional()
  venue?: string;

  @IsEnum(["DRAFT", "ACTIVE", "CLOSED"])
  @IsOptional()
  status?: CompetitionStatus;

  @IsArray()
  @IsNumber({}, { each: true })
  @IsOptional()
  eligibility?: number[];

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @IsOptional()
  franchiseBenefit?: number | null;
}
