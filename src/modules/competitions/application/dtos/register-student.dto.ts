import { IsNotEmpty, IsNumber, Min, IsEnum, IsBoolean, IsOptional } from "class-validator";
import { CompetitionType } from "../../infrastructure/persistence/competition.model";

export class RegisterStudentDto {
  @IsNumber()
  @IsNotEmpty()
  studentId: number;

  @IsNumber()
  @IsNotEmpty()
  competitionId: number;

  @IsEnum(["ONLINE", "OFFLINE", "BOTH"])
  @IsNotEmpty()
  typeSelected: CompetitionType;

  @IsBoolean()
  @IsOptional()
  includePracticePaper?: boolean;
}
