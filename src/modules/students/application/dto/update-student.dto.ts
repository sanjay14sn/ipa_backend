import { OmitType, PartialType } from "@nestjs/mapped-types";
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";
import { EnrollStudentDto } from "./enroll-student.dto";

export class UpdateStudentDto extends OmitType(PartialType(EnrollStudentDto), [
  "existing",
  "idIssued",
  "idIssueDate",
  "previousLevel",
] as const) {
  @IsOptional()
  @IsIn(["active", "inactive"])
  status?: "active" | "inactive";

  @IsOptional()
  @IsString()
  @MaxLength(72)
  password?: string;
}

/**
 * Franchise users may not change core identity fields (name, dateOfBirth),
 * reassign level/program/stream, change the date of joining, or flip the
 * student's status. Stream is derived from the student's level, so omitting
 * levelId (and programId) also blocks any stream reassignment. The global
 * ValidationPipe runs with `whitelist: true` + `forbidNonWhitelisted: true`,
 * so a franchisee sending any of these fields gets the request rejected.
 */
export class UpdateStudentFranchiseDto extends OmitType(UpdateStudentDto, [
  "name",
  "dateOfBirth",
  "levelId",
  "programId",
  "dateOfJoining",
  "status",
] as const) {}

/** Parent/student app: contact + name only. Academic identity stays server-owned. */
export class UpdateStudentSelfDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsEmail()
  @MaxLength(120)
  email: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{10}$/, { message: "Phone must be a 10-digit mobile number" })
  fatherContactNo: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fatherName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  motherName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{10}$/, { message: "Mother phone must be a 10-digit mobile number" })
  motherContactNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  residentialAddress?: string;
}
