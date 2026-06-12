import { Injectable, Inject, forwardRef } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request, Response } from "express";
import { COOKIE_FRANCHISEE_ACCESS } from "./auth.types";
import { FranchiseeAuthService } from "@partner-identity/application/services/franchisee-auth.service";
import { JwtGuardBase } from "./jwt-guard.base";

@Injectable()
export class FranchiseeJwtGuard extends JwtGuardBase {
  protected override readonly cookieName = COOKIE_FRANCHISEE_ACCESS;
  protected override readonly secretKey = "jwt.franchiseeAccessSecret";
  protected override readonly expectedRole = "franchisee";

  constructor(
    jwt: JwtService,
    config: ConfigService,
    @Inject(forwardRef(() => FranchiseeAuthService))
    private readonly franchiseeAuth: FranchiseeAuthService,
  ) {
    super(jwt, config);
  }

  protected override tryRotate(req: Request, res: Response) {
    return this.franchiseeAuth.tryRotateFromRefreshCookie(req, res);
  }
}
