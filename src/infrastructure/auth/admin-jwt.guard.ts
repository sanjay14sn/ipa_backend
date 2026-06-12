import { Injectable, Inject, forwardRef } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request, Response } from "express";
import { COOKIE_ADMIN_ACCESS } from "./auth.types";
import { AdminAuthService } from "../../modules/platform-admin/application/services/admin-auth.service";
import { JwtGuardBase } from "./jwt-guard.base";

@Injectable()
export class AdminJwtGuard extends JwtGuardBase {
  protected override readonly cookieName = COOKIE_ADMIN_ACCESS;
  protected override readonly secretKey = "jwt.adminAccessSecret";
  protected override readonly expectedRole = "admin";

  constructor(
    jwt: JwtService,
    config: ConfigService,
    @Inject(forwardRef(() => AdminAuthService))
    private readonly adminAuth: AdminAuthService,
  ) {
    super(jwt, config);
  }

  protected override tryRotate(req: Request, res: Response) {
    return this.adminAuth.tryRotateFromRefreshCookie(req, res);
  }
}
