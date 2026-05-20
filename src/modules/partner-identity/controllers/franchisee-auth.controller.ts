import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as fs from 'fs';
import * as path from 'path';
import { Request, Response } from 'express';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import {
  COOKIE_FRANCHISEE_REFRESH,
  FranchiseeJwtPayload,
} from '@infra/auth/auth.types';
import { resolveProjectRoot } from '@infra/paths/project-root';
import { FranchiseNetworkReadFacade } from '../../franchise-network/application/services/franchise-network-read.facade';
import { FranchiseeAuthService } from '../application/services/franchisee-auth.service';
import { FranchiseeService } from '../application/services/franchisee.service';
import { FranchiseeSignatureService } from '../application/services/franchisee-signature.service';
import { SwitchFranchiseDto } from '../application/dto/switch-franchise.dto';

type UploadedSignatureFile = {
  buffer?: Buffer;
  originalname?: string;
};

@Controller('franchisee/auth')
@UseGuards(FranchiseeJwtGuard)
export class PartnerIdentityFranchiseeAuthController {
  constructor(
    private readonly auth: FranchiseeAuthService,
    private readonly franchiseeService: FranchiseeService,
    private readonly franchiseNetwork: FranchiseNetworkReadFacade,
    private readonly franchiseeSignatureService: FranchiseeSignatureService,
  ) {}

  @Post('logout')
  logout(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies?.[COOKIE_FRANCHISEE_REFRESH] as
      | string
      | undefined;
    return this.auth.logout(user, res, refreshToken);
  }

  @Get('me')
  async me(@CurrentUser() user: FranchiseeJwtPayload) {
    const profile = await this.franchiseeService.meProfile(user.sub);
    const franchise = await this.franchiseNetwork.franchiseContextForFranchisee(
      user.franchiseId,
      user.sub,
    );
    return { ...profile, franchise: franchise ?? undefined };
  }

  @Post('switch')
  switch(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: SwitchFranchiseDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.switchFranchise(user, dto.franchiseId, res);
  }

  @Post('me/signature')
  @UseInterceptors(FileInterceptor('signature'))
  async replaceSignature(
    @CurrentUser() user: FranchiseeJwtPayload,
    @UploadedFile() file?: UploadedSignatureFile,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('signature file is required');
    }
    const dir = path.join(
      resolveProjectRoot(),
      'uploads',
      'agreement-signatures',
    );
    fs.mkdirSync(dir, { recursive: true });
    const ext = path.extname(file.originalname || '') || '.png';
    const name = `franchisee-${user.sub}-${Date.now()}${ext}`;
    const full = path.join(dir, name);
    fs.writeFileSync(full, file.buffer);
    const uploadedPath = `agreement-signatures/${name}`;
    await this.franchiseeSignatureService.replaceSignature(user.sub, uploadedPath);
    return { ok: true };
  }
}
