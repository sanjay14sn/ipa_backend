import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdminJwtGuard } from '../../../infrastructure/auth/admin-jwt.guard';
import { CurrentUser } from '../../../infrastructure/auth/current-user.decorator';
import { AdminJwtPayload } from '../../../infrastructure/auth/auth.types';
import { ListQueryDto } from '../../../shared-kernel/pagination/pagination.dto';
import { CertificateIssuanceService } from '../application/services/certificate-issuance.service';
import {
  CertificateTemplateService,
  type CertificateTemplateUploadFile,
} from '../application/services/certificate-template.service';
import { RejectCertificateDto } from '../application/dto/reject-certificate.dto';
import { SetCertificateTemplateDto } from '../application/dto/set-certificate-template.dto';

@Controller('admin/certification')
@UseGuards(AdminJwtGuard)
export class CertificationAdminController {
  constructor(
    private readonly issuance: CertificateIssuanceService,
    private readonly templateService: CertificateTemplateService,
  ) {}

  @Get('summary')
  listSummaries(@Query() query: ListQueryDto) {
    return this.issuance.listSummariesForAdmin(query);
  }

  @Get('requests')
  listRequests(@Query() query: ListQueryDto) {
    return this.issuance.listForAdmin(query);
  }

  @Get('certificate/:id/pdf')
  async getCertificatePdf(
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const pdfBytes = await this.issuance.buildCertificatePdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="certificate-${id}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  }

  @Post('certificates/bulk-dispatch')
  bulkDispatchCertificates(
    @Body() dto: { ids: number[]; orderId?: number },
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.issuance.bulkDispatchCertificates(dto.ids ?? [], admin.sub, dto.orderId);
  }

  @Patch('certificate/:id/approve')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.issuance.approveCertificate(id, admin.sub);
  }

  @Patch('certificate/:id/reject')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: RejectCertificateDto,
  ) {
    return this.issuance.rejectCertificate(id, dto.reason, admin.sub);
  }

  @Get('template')
  listTemplates(@Query() query: ListQueryDto) {
    return this.templateService.listTemplates(query);
  }

  @Post('template/upload')
  @UseInterceptors(FileInterceptor('file'))
  uploadTemplate(
    @CurrentUser() admin: AdminJwtPayload,
    @Body('programId') programId: string,
    @Body('data') rawData: string,
    @UploadedFile() file: CertificateTemplateUploadFile,
  ) {
    const data = rawData ? JSON.parse(rawData) : {};
    return this.templateService.uploadAndSaveTemplate(Number(programId), admin.sub, file, data);
  }

  @Post('template')
  createTemplate(
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: SetCertificateTemplateDto,
  ) {
    return this.templateService.createTemplate(admin.sub, dto);
  }

  @Patch('template/:id')
  updateTemplate(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: Partial<SetCertificateTemplateDto>,
  ) {
    return this.templateService.updateTemplate(id, admin.sub, dto);
  }
}
