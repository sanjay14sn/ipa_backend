import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { FranchiseeRepository } from "../../infrastructure/repositories/franchisee.repository";
import { ErrorException } from "@shared/errors/error-exception";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import {
  SESSION_COOKIE,
  sessionPrincipal,
  signSession,
  verifySession,
} from "@infra/auth/session";
import { SESSION_STORE, SessionStore } from "@infra/auth/session-store";
import {
  clearSessionCookie,
  writeSessionCookie,
} from "@infra/auth/session-cookies.helper";
import { LoginFranchiseeDto } from "../dto/login-franchisee.dto";
import { ChangeFranchiseePasswordDto } from "../dto/change-franchisee-password.dto";
import { FRANCHISE_READER, type FranchiseReader } from "@franchise-network/index-contracts";
import { FranchiseStatus } from "@shared/enums/domain.enums";

@Injectable()
export class FranchiseeAuthService {
  constructor(
    private readonly franchiseeRepo: FranchiseeRepository,
    @Inject(FRANCHISE_READER)
    private readonly franchiseRepo: FranchiseReader,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
  ) {}

  private secret(): string {
    return this.config.get<string>("session.secret") as string;
  }

  private idleSeconds(): number {
    return (this.config.get<number>("session.idleMinutes") ?? 60) * 60;
  }

  private ttlHours(): number {
    return this.config.get<number>("session.ttlHours") ?? 12;
  }

  private cookieDomain(): string | undefined {
    return this.config.get<string | undefined>("cookie.domain");
  }

  private async establishSession(
    payload: FranchiseeJwtPayload,
    res: Response,
  ): Promise<void> {
    const sid = randomUUID();
    const token = signSession(
      this.jwt,
      this.secret(),
      "franchisee",
      payload,
      this.ttlHours(),
      sid,
    );
    try {
      await this.sessions.create(
        sid,
        sessionPrincipal("franchisee", payload.sub),
        this.idleSeconds(),
      );
    } catch {
      throw new ServiceUnavailableException("Session store unavailable");
    }
    writeSessionCookie(
      res,
      "franchisee",
      token,
      this.ttlHours() * 3_600_000,
      this.cookieDomain(),
    );
  }

  private async pickDefaultFranchise(franchiseeId: number) {
    const pick =
      await this.franchiseRepo.findFirstApprovedForFranchisee(franchiseeId);
    if (!pick)
      throw new ErrorException("INVALID_PASSWORD", "No active franchise");
    return pick;
  }

  private async ensureCredentialsIssued(franchiseeId: number) {
    const franchisee = await this.franchiseeRepo.findById(franchiseeId);
    if (!franchisee) throw new ErrorException("FRANCHISEE_NOT_FOUND");
    if (franchisee.credentialsIssuedAt) return;

    const existingActive =
      await this.franchiseRepo.findFirstApprovedForFranchisee(franchiseeId);
    if (!existingActive) {
      throw new ErrorException(
        "INVALID_PASSWORD",
        "Credentials have not been issued yet",
      );
    }

    // Legacy stamp only. This must NOT clear `mustChangePassword` — the flag
    // is set when temp credentials are issued and is cleared exclusively by
    // an actual password change (changePassword below).
    await this.franchiseeRepo.update(
      { id: franchisee.id } as any,
      {
        credentialsIssuedAt: new Date(),
      } as any,
    );
  }

  async login(dto: LoginFranchiseeDto, res: Response) {
    const franchisee = await this.franchiseeRepo.findOne({
      email: dto.email,
    } as any);
    const rawHash = franchisee
      ? typeof (franchisee as { password?: string | null }).password ===
        "string"
        ? (franchisee as { password: string }).password
        : (franchisee as { get?: (k: string) => unknown }).get?.("password")
      : undefined;
    // Use constant-time fake bcrypt when user is missing to prevent timing enumeration
    const passwordHash =
      typeof rawHash === "string" && rawHash
        ? rawHash
        : "$2b$10$invalidhashthatisnevervalidXXXXXXXXXXXXXXXXXXXXXXXXX";
    const ok = await bcrypt.compare(dto.password, passwordHash);
    if (!franchisee || !ok)
      throw new ErrorException("INVALID_CREDENTIALS", "Invalid credentials");
    await this.ensureCredentialsIssued(franchisee.id);
    const franchise = await this.pickDefaultFranchise(franchisee.id);
    const payload: FranchiseeJwtPayload = {
      sub: franchisee.id,
      franchiseId: franchise.id,
      role: "franchisee",
    };
    await this.establishSession(payload, res);
    return {
      franchiseeId: franchisee.id,
      franchiseId: franchise.id,
      role: "franchisee",
      // FE gate: force the change-password dialog while the account is still
      // on an issued temporary password.
      mustChangePassword: !!franchisee.mustChangePassword,
    };
  }

  async changePassword(
    user: FranchiseeJwtPayload,
    dto: ChangeFranchiseePasswordDto,
    res: Response,
  ) {
    const franchisee = await this.franchiseeRepo.findById(user.sub);
    if (!franchisee) throw new ErrorException("FRANCHISEE_NOT_FOUND");
    const ok = await bcrypt.compare(
      dto.currentPassword,
      franchisee.password ?? "",
    );
    if (!ok) {
      throw new ErrorException("INVALID_CREDENTIALS", "Invalid credentials");
    }
    const password = await bcrypt.hash(dto.newPassword, 10);
    await this.franchiseeRepo.update(
      { id: franchisee.id } as any,
      {
        password,
        mustChangePassword: false,
      } as any,
    );
    // Kill every session that was opened with the old password (other
    // devices/browsers), then re-establish this one so the caller continues
    // seamlessly on a fresh cookie.
    try {
      await this.sessions.revokeAllFor(
        sessionPrincipal("franchisee", user.sub),
      );
    } catch {
      /* Best-effort: the password change itself already succeeded. */
    }
    await this.establishSession(
      { sub: user.sub, franchiseId: user.franchiseId, role: "franchisee" },
      res,
    );
    return { ok: true };
  }

  /**
   * Public + idempotent: revoke the server-side record FIRST, then clear the
   * cookie — clearing alone leaves the JWT replayable until exp, and an
   * idle-expired user must still be able to log out cleanly.
   */
  async logout(req: Request, res: Response) {
    const token = req.cookies?.[SESSION_COOKIE.franchisee];
    const claims =
      token && typeof token === "string"
        ? verifySession<FranchiseeJwtPayload>(
            this.jwt,
            this.secret(),
            "franchisee",
            token,
          )
        : null;
    if (claims?.sid) {
      try {
        await this.sessions.revoke(claims.sid);
      } catch {
        /* Store down — proceed with cookie clearing; the record dies by idle TTL at worst. */
      }
    }
    clearSessionCookie(res, "franchisee", this.cookieDomain());
    return { ok: true };
  }

  async switchFranchise(
    user: FranchiseeJwtPayload,
    franchiseId: string,
    res: Response,
  ) {
    const franchise = await this.franchiseRepo.findByIdAndFranchisee(
      franchiseId,
      user.sub,
    );
    if (!franchise) throw new ErrorException("FRANCHISE_NOT_FOUND");
    // Operational state is derived from agreements now; the franchise row only
    // carries review status. Only an approved franchise can be switched to
    // (Pending/Rejected applications are not selectable).
    if (franchise.status !== FranchiseStatus.Approved) {
      throw new ErrorException("INVALID_STATE", "Franchise not allowed");
    }
    // A switch is a re-login onto the new franchise: retire the old session
    // record, then mint a fresh session whose token carries the new tenancy.
    if (user.sid) {
      try {
        await this.sessions.revoke(user.sid);
      } catch {
        /* establishSession below fails closed if the store is down */
      }
    }
    await this.establishSession(
      { sub: user.sub, franchiseId: franchise.id, role: "franchisee" },
      res,
    );
    return { franchiseId: franchise.id };
  }
}
