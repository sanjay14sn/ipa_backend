import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as fs from 'fs';
import * as path from 'path';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { resolveProjectRoot } from '@infra/paths/project-root';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { SignAgreementDto } from '../application/dto/sign-agreement.dto';
import { CIAgreementsService } from '../application/services/ci-agreements.service';

type UploadedSignatureFile = {
  buffer?: Buffer;
  originalname?: string;
};

@Controller('contracting/ci-agreements')
@UseGuards(FranchiseeJwtGuard)
export class ContractingFranchiseeCiAgreementController {
  constructor(private readonly ciAgreements: CIAgreementsService) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.ciAgreements.listForFranchisee(user.sub, query);
  }

  @Get(':id')
  getOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.ciAgreements.getForFranchisee(id, user.sub);
  }

  @Post(':id/sign-franchisee')
  @UseInterceptors(FileInterceptor('signature'))
  signFranchisee(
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
      const name = `ci-ag-${id}-${Date.now()}${ext}`;
      const full = path.join(dir, name);
      fs.writeFileSync(full, file.buffer);
      signaturePath = `agreement-signatures/${name}`;
    }
    return this.ciAgreements.signAsFranchisee({
      agreementId: id,
      franchiseeId: user.sub,
      signaturePath: signaturePath || undefined,
    });
  }
}
