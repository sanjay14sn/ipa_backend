import { OmitType, PartialType } from "@nestjs/mapped-types";
import { IsIn, IsOptional } from "class-validator";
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
