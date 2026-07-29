import { Body, Controller, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Request, Response } from "express";
import { FranchiseeAuthService } from "../application/services/franchisee-auth.service";
import { LoginFranchiseeDto } from "../application/dto/login-franchisee.dto";

@Controller("franchisee/auth")
export class PartnerIdentityPublicController {
  constructor(private readonly auth: FranchiseeAuthService) {}

  @Post("login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(
    @Body() dto: LoginFranchiseeDto,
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
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.logout(req, res);
  }
}
