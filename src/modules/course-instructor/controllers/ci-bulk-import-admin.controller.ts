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
import type { Response } from "express";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { CIBulkImportService } from "../application/services/ci-bulk-import.service";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

type BulkImportUploadFile = {
  mimetype: string;
  size: number;
  originalname: string;
  buffer: Buffer;
};

class FranchiseRefDto {
  @IsString() @IsNotEmpty() id!: string;
  @IsString() name!: string;
}
class ProgramRefDto {
  @IsInt() id!: number;
  @IsString() name!: string;
}
class CITrainingLevelRefDto {
  @IsInt() id!: number;
  @IsString() code!: string;
  @IsString() name!: string;
}

/**
 * Commit payload. Lookup objects are required at commit; setup-existing
 * package/agreement fields are validated by the service when `existing=true`.
 */
class CommitCIDataDto {
  @ValidateNested() @Type(() => FranchiseRefDto) franchise!: FranchiseRefDto;
  @ValidateNested() @Type(() => ProgramRefDto) program!: ProgramRefDto;

  @IsString() @IsNotEmpty() name!: string;
  @IsString() @IsNotEmpty() dob!: string;
  @IsString() @IsNotEmpty() phone!: string;
  @IsEmail() email!: string;
  @IsString() @IsNotEmpty() address!: string;
  @IsString() @IsNotEmpty() city!: string;
  @IsString() @IsNotEmpty() bloodGroup!: string;
  @IsString() @IsNotEmpty() education!: string;
  @IsString() @IsNotEmpty() occupation!: string;
  @IsString() @IsNotEmpty() reference!: string;

  @IsBoolean() existing!: boolean;
  @IsString() state!: string;
  @IsString() validFrom!: string;
  @IsString() validUntil!: string;
  @IsString() agreementSignedAt!: string;
  @IsOptional() @IsInt() completedThrough!: number | null;

  @IsString() packageName!: string;
  @IsString() packageCode!: string;
  @IsString() packageDescription!: string;
  @IsOptional() @IsInt() packageOrder!: number | null;
  @IsOptional() @IsNumber() packageFee!: number | null;
  @IsBoolean() packagePaid!: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CITrainingLevelRefDto)
  trainingLevels!: CITrainingLevelRefDto[];
}

class CommitCIRowDto {
  @IsInt() rowIndex!: number;
  @ValidateNested() @Type(() => CommitCIDataDto)
  data!: CommitCIDataDto;
}

class CIBulkCommitDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommitCIRowDto)
  rows!: CommitCIRowDto[];
}

const TEMPLATE_HEADERS = [
  "franchiseName",
  "programCode",
  "name",
  "dob",
  "phone",
  "email",
  "address",
  "city",
  "bloodGroup",
  "education",
  "occupation",
  "reference",
  // Setup-existing fields — leave blank for fresh-CI imports.
  "existing",
  "state",
  "validFrom",
  "validUntil",
  "agreementSignedAt",
  "completedThrough",
  "packageName",
  "packageCode",
  "packageDescription",
  "packageOrder",
  "packageFee",
  "packagePaid",
  "trainingLevelCodes", // pipe-separated, e.g. "TL-101|TL-102"
] as const;

// Two example rows: a fresh-CI import, then an existing/back-filled CI.
const TEMPLATE_EXAMPLE_ROWS: string[][] = [
  [
    "Chennai T-Nagar",
    "Abacus",
    "Jane Smith",
    "1990-05-20",
    "9876543210",
    "jane@example.com",
    "456 Main Road",
    "Chennai",
    "O+",
    "B.Ed",
    "Teacher",
    "Friend",
    "", // existing
    "", "", "", "", "", // state / validFrom / validUntil / agreementSignedAt / completedThrough
    "", "", "", "", "", "", "", // package* / trainingLevelCodes
  ],
  [
    "Chennai T-Nagar",
    "Abacus",
    "John Backfill",
    "1988-08-12",
    "9876543211",
    "john@example.com",
    "789 Old Road",
    "Chennai",
    "B+",
    "M.Ed",
    "Teacher",
    "Referral",
    "true",
    "Tamil Nadu",
    "2026-01-01",
    "2027-01-01",
    "2025-12-01",
    "2", // completedThrough — already done up to level displayOrder 2
    "Foundation Package",
    "PKG-FOUND",
    "Foundation training", // description
    "1", // packageOrder
    "5000", // packageFee
    "true", // packagePaid
    "TL-101|TL-102", // trainingLevelCodes, pipe-separated
  ],
];

@Controller("admin/course-instructor/bulk-import")
@UseGuards(AdminJwtGuard)
export class CIBulkImportAdminController {
  constructor(private readonly bulk: CIBulkImportService) {}

  @Post("preview")
  @UseInterceptors(FileInterceptor("file"))
  async preview(@UploadedFile() file: BulkImportUploadFile) {
    this.assertCsvFile(file);
    return this.bulk.preview(file.buffer);
  }

  @Post("commit")
  async commit(
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: CIBulkCommitDto,
  ) {
    return this.bulk.commit(dto.rows, admin.sub);
  }

  @Get("template")
  template(@Res() res: Response): void {
    // Bypass the global ResponseInterceptor so the body is raw CSV, not
    // `{success, data, requestId}`. Taking control of @Res() does this.
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="course-instructors-bulk-import-template.csv"',
    );
    const header = TEMPLATE_HEADERS.join(",");
    const exampleRows = TEMPLATE_EXAMPLE_ROWS.map((r) => r.join(",")).join(
      "\n",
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
      file.mimetype === "application/octet-stream" ||
      file.originalname.toLowerCase().endsWith(".csv");
    if (!looksLikeCsv) {
      throw new BadRequestException(
        `Expected a CSV file, got mimetype '${file.mimetype}'`,
      );
    }
  }
}
