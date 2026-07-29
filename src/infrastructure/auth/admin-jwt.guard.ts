import { Inject, Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import type { SessionRealm } from "./session";
import { SESSION_STORE, SessionStore } from "./session-store";
import { SessionGuardBase } from "./session-guard.base";

@Injectable()
export class AdminJwtGuard extends SessionGuardBase {
  protected override readonly realm: SessionRealm = "admin";
  protected override readonly expectedRole = "admin";

  constructor(
    jwt: JwtService,
    config: ConfigService,
    @Inject(SESSION_STORE) sessions: SessionStore,
  ) {
    super(jwt, config, sessions);
  }
}
