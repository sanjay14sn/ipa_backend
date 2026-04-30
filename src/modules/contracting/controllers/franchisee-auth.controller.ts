import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as fs from 'fs';
import * as path from 'path';
import type { Response } from 'express';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { resolveProjectRoot } from '@infra/paths/project-root';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { SignAgreementDto } from '../application/dto/sign-agreement.dto';
import { AgreementDetailViewService } from '../application/services/agreement-detail-view.service';
import { AgreementScheduleBPdfService } from '../application/services/agreement-schedule-b-pdf.service';
import { AgreementsService } from '../application/services/agreements.service';

type UploadedSignatureFile = {
  buffer?: Buffer;
  originalname?: string;
};

@Controller('agreement')
@UseGuards(FranchiseeJwtGuard)
export class ContractingFranchiseeAuthController {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly detailView: AgreementDetailViewService,
    private readonly scheduleB: AgreementScheduleBPdfService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.detailView.listForFranchisee(user.sub, query);
  }

  @Get(':id')
  one(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.detailView.getForFranchisee(id, user.sub);
  }

  @Get(':id/schedule-b-pdf')
  async scheduleBMine(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Res() res: Response,
  ) {
    const agreement = await this.agreements.getAgreementForFranchisee(
      id,
      user.sub,
    );
    const pdf = await this.scheduleB.buildBuffer(agreement);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="IPA-agreement-${id}-schedule-b.pdf"`,
    );
    res.send(Buffer.from(pdf));
  }

  @Post(':id/sign')
  @UseInterceptors(FileInterceptor('signature'))
  sign(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: SignAgreementDto,
    @UploadedFile() file?: UploadedSignatureFile,
  ) {
    let signaturePath = dto?.signaturePath?.trim();
    if (file?.buffer?.length) {
      const dir = path.join(
        resolveProjectRoot(),
        'uploads',
        'agreement-signatures',
      );
      fs.mkdirSync(dir, { recursive: true });
      const ext = path.extname(file.originalname || '') || '.png';
      const name = `ag-${id}-${Date.now()}${ext}`;
      const full = path.join(dir, name);
      fs.writeFileSync(full, file.buffer);
      signaturePath = `agreement-signatures/${name}`;
    }
    if (!signaturePath) {
      throw new BadRequestException(
        'signature file or signaturePath is required',
      );
    }
    return this.agreements.submitSignature({
      agreementId: id,
      franchiseeId: user.sub,
      signaturePath,
    });
  }
}
