import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import {
  AdminJwtPayload,
  FranchiseeJwtPayload,
} from '@infra/auth/auth.types';
import { CertificationService } from '../../../../contexts/certification/application/services/certification.service';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsNumber } from 'class-validator';
import { ListQueryDto } from '@shared/pagination/pagination.dto';

class RequestCertDto {
  @Type(() => Number)
  @IsInt()
  studentId: number;

  @Type(() => Number)
  @IsInt()
  programId: number;

  @Type(() => Number)
  @IsInt()
  levelId: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  marksObtained?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  totalMarks?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  courseInstructorId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  courseInstructerId?: number;
}

@Controller('admin/certification')
@UseGuards(AdminJwtGuard)
export class CertificationAdminController {
  constructor(private readonly cert: CertificationService) {}

  @Get('template')
  templates(@Query() query: ListQueryDto) {
    return this.cert.listTemplates(query);
  }

  @Post('student/:studentId/promote')
  promote(
    @Param('studentId', ParseIntPipe) studentId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.cert.promoteStudent(studentId, admin.sub);
  }

  @Patch('certificate/:id/approve')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.cert.approveCertificate(id, admin.sub);
  }

  @Get('requests')
  listRequests(@Query() query: ListQueryDto) {
    return this.cert.listAllCertificatesAdmin(query);
  }
}

@Controller('certification')
export class CertificationFranchiseeController {
  constructor(private readonly cert: CertificationService) {}

  @Post('request')
  @UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
  request(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: RequestCertDto,
  ) {
    return this.cert.requestCertificate({
      studentId: dto.studentId,
      franchiseId: user.franchiseId,
      programId: dto.programId,
      levelId: dto.levelId,
      createdBy: user.sub,
      marksObtained: dto.marksObtained,
      totalMarks: dto.totalMarks,
      courseInstructorId: dto.courseInstructorId ?? dto.courseInstructerId,
    });
  }

  @Get()
  @UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.cert.listCertificatesForFranchise(user.franchiseId, query);
  }
}

