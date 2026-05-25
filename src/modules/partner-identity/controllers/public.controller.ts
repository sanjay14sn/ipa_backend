import { Body, Controller, Post, Req, Res } from "@nestjs/common";
import { Request, Response } from "express";
import { ErrorException } from "@shared/errors/error-exception";
import { COOKIE_FRANCHISEE_REFRESH } from "@infra/auth/auth.types";
import { FranchiseeAuthService } from "../application/services/franchisee-auth.service";
import { LoginFranchiseeDto } from "../application/dto/login-franchisee.dto";

@Controller("franchisee/auth")
export class PartnerIdentityPublicController {
  constructor(private readonly auth: FranchiseeAuthService) {}

  @Post("login")
  login(
    @Body() dto: LoginFranchiseeDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(dto, res);
  }

  @Post("refresh")
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body("refreshToken") bodyRefresh?: string,
  ) {
    const token =
      (req.cookies?.[COOKIE_FRANCHISEE_REFRESH] as string | undefined) ??
      bodyRefresh;
    if (!token) throw new ErrorException("UNAUTHORIZED", "Missing refresh");
    return this.auth.refresh(token, res);
  }
}
