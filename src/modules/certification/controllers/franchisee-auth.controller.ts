import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { IsDateString, IsInt, IsNumber, IsOptional } from "class-validator";
import { Type } from "class-transformer";
import { FranchiseeJwtGuard } from "../../../infrastructure/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "../../../infrastructure/auth/franchise-operational-access.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "../../../infrastructure/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { CertificateIssuanceService } from "../application/services/certificate-issuance.service";
import { StreamCertificateService } from "@students/application/services/stream-certificate.service";
import { BulkCertificateRequestDto } from "../application/dto/bulk-certificate-request.dto";

class SingleCertificateRequestDto {
  @Type(() => Number) @IsInt() studentId: number;
  @Type(() => Number) @IsInt() programId: number;
  @Type(() => Number) @IsInt() levelId: number;
  @Type(() => Number) @IsInt() courseInstructorId: number;
  @IsOptional() @Type(() => Number) @IsNumber() marksObtained?: number;
  @IsDateString() completionDate: string;
  // `totalMarks` is intrinsic to the Level — no longer accepted per request.
}

@Controller("certification")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class CertificationFranchiseeController {
  constructor(
    private readonly issuance: CertificateIssuanceService,
    private readonly streamCertificates: StreamCertificateService,
  ) {}

  @Post("request")
  singleRequest(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: SingleCertificateRequestDto,
  ) {
    return this.issuance.bulkRequestCertificate(user.sub, user.franchiseId, {
      groups: [
        {
          programId: dto.programId,
          levelId: dto.levelId,
          courseInstructorId: dto.courseInstructorId,
          students: [{ studentId: dto.studentId, marksObtained: dto.marksObtained, completionDate: dto.completionDate }],
        },
      ],
    });
  }

  @Post("bulk-request")
  bulkRequest(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: BulkCertificateRequestDto,
  ) {
    return this.issuance.bulkRequestCertificate(
      user.sub,
      user.franchiseId,
      dto,
    );
  }

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.issuance.listForFranchise(user.franchiseId, query);
  }

  @Get("stream-certificates")
  listStreamCertificates(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.streamCertificates.listForFranchise(user.franchiseId);
  }

  @Get("stream-certificates/student/:studentId")
  listStreamCertificatesForStudent(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("studentId", ParseIntPipe) studentId: number,
  ) {
    return this.streamCertificates.listForStudent(studentId, user.franchiseId);
  }

  @Get("stream-certificates/:id/pdf")
  async getStreamCertificatePdf(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Res() res: Response,
  ) {
    const pdfBytes = await this.streamCertificates.getPdfBytes(
      id,
      user.franchiseId,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="stream-certificate-${id}.pdf"`,
    );
    res.send(Buffer.from(pdfBytes));
  }

  @Get(":id/pdf")
  async getCertificatePdf(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Res() res: Response,
  ) {
    const pdfBytes = await this.issuance.buildCertificatePdfBuffer(
      id,
      user.franchiseId,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="certificate-${id}.pdf"`,
    );
    res.send(Buffer.from(pdfBytes));
  }

  @Get("student/:studentId")
  listForStudent(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("studentId", ParseIntPipe) studentId: number,
    @Query() query: ListQueryDto,
  ) {
    return this.issuance.listForStudentInFranchise(
      studentId,
      user.franchiseId,
      query,
    );
  }
}
