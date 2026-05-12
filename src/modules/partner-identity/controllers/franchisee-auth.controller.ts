import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import {
  COOKIE_FRANCHISEE_REFRESH,
  FranchiseeJwtPayload,
} from '@infra/auth/auth.types';
import { FranchiseNetworkReadFacade } from '../../franchise-network/application/services/franchise-network-read.facade';
import { FranchiseeAuthService } from '../application/services/franchisee-auth.service';
import { FranchiseeService } from '../application/services/franchisee.service';
import { SwitchFranchiseDto } from '../application/dto/switch-franchise.dto';

@Controller('franchisee/auth')
@UseGuards(FranchiseeJwtGuard)
export class PartnerIdentityFranchiseeAuthController {
  constructor(
    private readonly auth: FranchiseeAuthService,
    private readonly franchiseeService: FranchiseeService,
    private readonly franchiseNetwork: FranchiseNetworkReadFacade,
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
}
