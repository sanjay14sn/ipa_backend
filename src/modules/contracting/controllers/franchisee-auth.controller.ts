import {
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
import { AgreementDetailViewService } from '../application/services/agreement-detail-view.service';
import { AgreementScheduleBPdfService } from '../application/services/agreement-schedule-b-pdf.service';
import { AgreementsService } from '../application/services/agreements.service';
import { AgreementSwitcherService } from '../application/services/agreement-switcher.service';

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
    private readonly switcher: AgreementSwitcherService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.detailView.listForFranchisee(user.sub, query);
  }

  /**
   * Agreement switcher feed for the current active franchise. Returns one item
   * per program-scope the franchisee can act on, with a derived lifecycle status.
   * Drives the second-level switcher below the franchise picker on the frontend.
   */
  @Get('switcher')
  switcherFeed(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.switcher.listForFranchisee(user.franchiseId, user.sub);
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

  /**
   * Franchisee signs an Approved agreement.
   *
   * Two paths share this endpoint:
   *   1. Upload path: multipart upload with a `signature` file. The file is
   *      persisted under `uploads/agreement-signatures/` and recorded against
   *      this agreement.
   *   2. Use-existing path: pass `useExisting=true` as a form field (or query
   *      param) with no file. The franchisee's on-file signature
   *      (`franchisee.franchiseeSignature`) is reused — no upload needed.
   *
   * Both paths flip `agreement.signed = true`. The status remains `Approved`
   * until payment is linked (separate flow), at which point it transitions
   * to `Valid`.
   */
  @Post(':id/sign')
  @UseInterceptors(FileInterceptor('signature'))
  sign(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @UploadedFile() file?: UploadedSignatureFile,
    @Body() body?: { useExisting?: boolean | string },
  ) {
    // Frontend may send `useExisting` as a form-data string ('true') or
    // boolean — normalize both.
    const useExisting =
      body?.useExisting === true || body?.useExisting === 'true';

    let uploadedPath: string | undefined;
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
      uploadedPath = `agreement-signatures/${name}`;
    }
    return this.agreements.submitSignature({
      agreementId: id,
      franchiseeId: user.sub,
      useExisting,
      uploadedPath,
    });
  }
}
