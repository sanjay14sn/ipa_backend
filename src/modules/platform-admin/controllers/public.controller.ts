import { Body, Controller, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Request, Response } from "express";
import { AdminAuthService } from "../application/services/admin-auth.service";
import { LoginAdminDto } from "../application/dto/login-admin.dto";

@Controller("admin/auth")
export class PlatformAdminPublicController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post("login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(
    @Body() dto: LoginAdminDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(dto, res);
  }

  /**
   * Deliberately unguarded + idempotent: an idle-expired session (dead server
   * record, cookie still present) must always be able to log out and get its
   * cookies cleared — a guarded logout 401s and strands the browser in a
   * redirect loop.
   */
  @Post("logout")
  @HttpCode(200)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.logout(req, res);
  }
}
