import { Body, Controller, Post, Req, Res } from "@nestjs/common";
import { Request, Response } from "express";
import { ErrorException } from "@shared/errors/error-exception";
import { COOKIE_ADMIN_REFRESH } from "@infra/auth/auth.types";
import { AdminAuthService } from "../application/services/admin-auth.service";
import { LoginAdminDto } from "../application/dto/login-admin.dto";

@Controller("admin/auth")
export class PlatformAdminPublicController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post("login")
  async login(
    @Body() dto: LoginAdminDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(dto, res);
  }

  @Post("refresh")
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body("refreshToken") bodyRefresh?: string,
  ) {
    const token =
      (req.cookies?.[COOKIE_ADMIN_REFRESH] as string) || bodyRefresh;
    if (!token) throw new ErrorException("UNAUTHORIZED", "Missing refresh");
    return this.auth.refresh(token, res);
  }
}
