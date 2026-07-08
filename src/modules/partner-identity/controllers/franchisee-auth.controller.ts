import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Request, Response } from "express";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import { COOKIE_FRANCHISEE_REFRESH } from "@infra/auth/auth.types";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { FranchiseNetworkReadFacade } from "../../franchise-network/application/services/franchise-network-read.facade";
import { FranchiseeAuthService } from "../application/services/franchisee-auth.service";
import { FranchiseeService } from "../application/services/franchisee.service";
import { FranchiseeSignatureService } from "../application/services/franchisee-signature.service";
import {
  SignatureSanitizerService,
  UploadedSignatureBuffer,
} from "../application/services/signature-sanitizer.service";
import { SwitchFranchiseDto } from "../application/dto/switch-franchise.dto";
import { ChangeFranchiseePasswordDto } from "../application/dto/change-franchisee-password.dto";

@Controller("franchisee/auth")
@UseGuards(FranchiseeJwtGuard)
export class PartnerIdentityFranchiseeAuthController {
  constructor(
    private readonly auth: FranchiseeAuthService,
    private readonly franchiseeService: FranchiseeService,
    private readonly franchiseNetwork: FranchiseNetworkReadFacade,
    private readonly franchiseeSignatureService: FranchiseeSignatureService,
    private readonly signatureSanitizer: SignatureSanitizerService,
  ) {}

  @Post("logout")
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

  @Get("me")
  async me(@CurrentUser() user: FranchiseeJwtPayload) {
    const profile = await this.franchiseeService.meProfile(user.sub);
    const franchise = await this.franchiseNetwork.franchiseContextForFranchisee(
      user.franchiseId,
      user.sub,
    );
    return { ...profile, franchise: franchise ?? undefined };
  }

  @Post("switch")
  switch(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: SwitchFranchiseDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.switchFranchise(user, dto.franchiseId, res);
  }

  @Post("change-password")
  changePassword(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: ChangeFranchiseePasswordDto,
  ) {
    return this.auth.changePassword(user, dto);
  }

  @Post("me/signature")
  @UseInterceptors(FileInterceptor("signature"))
  async replaceSignature(
    @CurrentUser() user: FranchiseeJwtPayload,
    @UploadedFile() file?: UploadedSignatureBuffer,
  ) {
    const saved = this.signatureSanitizer.saveSignature(
      file ?? {},
      `franchisee-${user.sub}`,
    );
    await this.franchiseeSignatureService.replaceSignature(
      user.sub,
      saved.relativePath,
    );
    return { ok: true };
  }
}
