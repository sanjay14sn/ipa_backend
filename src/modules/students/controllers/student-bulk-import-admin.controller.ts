import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { DOCUMENT_UPLOAD_LIMITS } from "@shared/upload/upload-limits";
import type { Response } from "express";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { AdminJwtGuard } from "../../../infrastructure/auth/admin-jwt.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { AdminJwtPayload } from "../../../infrastructure/auth/auth.types";
import { StudentBulkImportService } from "../application/services/student-bulk-import.service";

/** Max upload size — protects the in-memory parser. */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Shape of file from Nest `FileInterceptor` (multer memory storage). */
type BulkImportUploadFile = {
  mimetype: string;
  size: number;
  originalname: string;
  buffer: Buffer;
};

/** Reusable nested ref DTOs — mirror the service's *Ref types. */
class FranchiseRefDto {
  @IsString() @IsNotEmpty() id!: string;
  @IsString() name!: string;
}
class ProgramRefDto {
  @IsInt() id!: number;
  @IsString() name!: string;
}
class StreamRefDto {
  @IsInt() id!: number;
  @IsString() name!: string;
}
class LevelRefDto {
  @IsInt() id!: number;
  @IsString() code!: string;
  @IsString() name!: string;
  @IsInt() streamId!: number;
}
class InstructorRefDto {
  @IsInt() id!: number;
  @IsString() instructorCode!: string;
  @IsString() name!: string;
}

/**
 * Commit payload. Lookup objects are required at commit; previous-level
 * objects + numeric fields are nullable (only used when `existing=true`).
 * The service does final null-checks before calling `enroll()`.
 */
class CommitStudentDataDto {
  @ValidateNested() @Type(() => FranchiseRefDto) franchise!: FranchiseRefDto;
  @ValidateNested() @Type(() => ProgramRefDto) program!: ProgramRefDto;
  @ValidateNested() @Type(() => StreamRefDto) stream!: StreamRefDto;
  @ValidateNested() @Type(() => LevelRefDto) level!: LevelRefDto;

  @IsString() @IsNotEmpty() name!: string;
  @IsString() @IsNotEmpty() sex!: string;
  @IsDateString() dateOfBirth!: string;

  @IsString() @IsNotEmpty() dateOfJoining!: string;
  // Parent details — all required, both parents.
  @IsString() @IsNotEmpty() fatherName!: string;
  @IsString() @IsNotEmpty() fatherContactNo!: string;
  @IsString() @IsNotEmpty() fatherOccupation!: string;
  @IsString() @IsNotEmpty() fatherQualification!: string;
  @IsString() @IsNotEmpty() motherName!: string;
  @IsString() @IsNotEmpty() motherContactNo!: string;
  @IsString() @IsNotEmpty() motherOccupation!: string;
  @IsString() @IsNotEmpty() motherQualification!: string;
  @IsString() @IsNotEmpty() email!: string;
  @IsString() @IsNotEmpty() residentialAddress!: string;
  @IsString() @IsNotEmpty() standard!: string;

  @IsBoolean() existing!: boolean;
  @IsBoolean() idCardIssued!: boolean;

  @IsOptional() @ValidateNested() @Type(() => LevelRefDto)
  previousLevel!: LevelRefDto | null;
  /** Server-provided per-row candidates for the prev-level dropdown.
   *  Accepted on commit for round-tripping; not used server-side. */
  @IsOptional() @IsArray() previousLevelOptions?: unknown[];
  @IsOptional() @IsNumber() previousMarks!: number | null;
  @IsString() previousCompletedAt!: string;
  @IsOptional() @ValidateNested() @Type(() => InstructorRefDto)
  previousInstructor!: InstructorRefDto | null;
  @IsBoolean() materialsOrdered!: boolean;
  @IsBoolean() previousCertificateDispatched!: boolean;
}

class CommitStudentRowDto {
  @IsInt() rowIndex!: number;

  @ValidateNested()
  @Type(() => CommitStudentDataDto)
  data!: CommitStudentDataDto;
}

class StudentBulkCommitDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommitStudentRowDto)
  rows!: CommitStudentRowDto[];
}

// Bulk import is for EXISTING / TRANSFER students only. New enrollments must
// go through the single-create modal. The CSV therefore has no `existing`
// column — every row is treated as `existing=true`. The previous level is
// auto-derived from the picked `levelCode` (one displayOrder below, within
// the same stream), so there's no `previousLevelCode` column either.
const TEMPLATE_HEADERS = [
  // Lookup fields
  "franchiseName",
  "programCode",
  "streamName",
  "levelCode",
  // Student info
  "name",
  "sex",
  "dateOfBirth",
  "dateOfJoining",
  "standard",
  "idCardIssued",
  // Parent info — full details for both parents
  "fatherName",
  "fatherContactNo",
  "fatherOccupation",
  "fatherQualification",
  "motherName",
  "motherContactNo",
  "motherOccupation",
  "motherQualification",
  // Contact
  "email",
  "residentialAddress",
  // Previous-level (transfer-in) — totalMarks lives on the Level so it's
  // no longer captured here. `previousMarks` is what the student scored.
  "previousMarks",
  "previousCompletedAt",
  "previousInstructorCode",
  "materialsOrdered",
  "previousCertificateDispatched",
] as const;

const TEMPLATE_EXAMPLE_ROWS: string[][] = [
  [
    // Lookup
    "Chennai T-Nagar",
    "Abacus",
    "Regular",
    "RL2",
    // Student
    "Alice Example",
    "F",
    "2014-03-15",
    "2026-06-01",
    "Class 4",
    "false", // idCardIssued
    // Parents
    "John Example", // fatherName
    "9876543210", // fatherContactNo
    "Software Engineer", // fatherOccupation
    "B.Tech", // fatherQualification
    "Mary Example", // motherName
    "9876543211", // motherContactNo
    "Homemaker", // motherOccupation
    "B.A.", // motherQualification
    // Contact — note the address is wrapped in quotes because it contains
    // a comma. ANY field with a comma must be wrapped in double quotes or
    // it'll be split into multiple cells.
    "alice@example.com",
    '"123 Main Street, Chennai"',
    // Previous level
    "85", // previousMarks
    "2025-12-15", // previousCompletedAt
    "CI-001", // previousInstructorCode
    "false", // materialsOrdered
    "false", // previousCertificateDispatched
  ],
];

@Controller("admin/student/bulk-import")
@UseGuards(AdminJwtGuard)
export class StudentBulkImportAdminController {
  constructor(private readonly bulk: StudentBulkImportService) {}

  @Post("preview")
  @UseInterceptors(FileInterceptor("file", DOCUMENT_UPLOAD_LIMITS))
  async preview(@UploadedFile() file: BulkImportUploadFile) {
    this.assertCsvFile(file);
    return this.bulk.preview(file.buffer);
  }

  @Post("commit")
  async commit(
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: StudentBulkCommitDto,
  ) {
    // previousLevelOptions is a server-provided round-trip array; the DTO
    // validates it loosely as unknown[] — cast to the service's shape here.
    return this.bulk.commit(dto.rows as any, admin.sub);
  }

  @Get("template")
  template(@Res() res: Response): void {
    // Bypass the global ResponseInterceptor so the body is raw CSV, not
    // `{success, data, requestId}`. Taking control of @Res() does this.
    const header = TEMPLATE_HEADERS.join(",");
    const exampleRows = TEMPLATE_EXAMPLE_ROWS.map((r) => r.join(",")).join(
      "\n",
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="students-bulk-import-template.csv"',
    );
    res.send(`${header}\n${exampleRows}\n`);
  }

  private assertCsvFile(file: BulkImportUploadFile | undefined): void {
    if (!file) {
      throw new BadRequestException("file is required");
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new BadRequestException(
        `File exceeds maximum size of ${MAX_UPLOAD_BYTES} bytes`,
      );
    }
    const looksLikeCsv =
      file.mimetype === "text/csv" ||
      file.mimetype === "application/vnd.ms-excel" ||
      file.mimetype === "application/octet-stream" || // some clients
      file.originalname.toLowerCase().endsWith(".csv");
    if (!looksLikeCsv) {
      throw new BadRequestException(
        `Expected a CSV file, got mimetype '${file.mimetype}'`,
      );
    }
  }
}
