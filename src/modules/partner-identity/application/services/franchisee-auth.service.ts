import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { FranchiseeRepository } from "../../infrastructure/repositories/franchisee.repository";
import { ErrorException } from "@shared/errors/error-exception";
import {
  COOKIE_FRANCHISEE_ACCESS,
  COOKIE_FRANCHISEE_REFRESH,
  refreshJtiDenyKey,
} from "@infra/auth/auth.types";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { parseExpiresToSeconds } from "@infra/auth/jwt-expires.util";
import { writeAuthCookiePair } from "@infra/auth/auth-cookies.helper";
import { RedisService } from "@infra/cache/redis.service";
import { LoginFranchiseeDto } from "../dto/login-franchisee.dto";
import { ChangeFranchiseePasswordDto } from "../dto/change-franchisee-password.dto";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";
import { FranchiseStatus } from "@shared/enums/domain.enums";

@Injectable()
export class FranchiseeAuthService {
  constructor(
    private readonly franchiseeRepo: FranchiseeRepository,
    private readonly franchiseRepo: FranchiseRepository,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  private accessExpiresIn(): string {
    return this.config.get<string>("jwt.franchiseeAccessExpires") ?? "15m";
  }

  private refreshExpiresIn(): string {
    return this.config.get<string>("jwt.franchiseeRefreshExpires") ?? "7d";
  }

  private refreshTtlSeconds(): number {
    return parseExpiresToSeconds(this.refreshExpiresIn(), 604800);
  }

  private signAccess(payload: FranchiseeJwtPayload) {
    return this.jwt.sign(
      payload as any,
      {
        secret: this.config.get<string>("jwt.franchiseeAccessSecret"),
        expiresIn: this.accessExpiresIn(),
      } as any,
    );
  }

  /** Refresh tokens carry a unique `jti` for Redis denylist on logout. */
  private signRefresh(payload: FranchiseeJwtPayload): { token: string } {
    const jti = randomUUID();
    const body = { ...payload, jti };
    const token = this.jwt.sign(
      body as any,
      {
        secret: this.config.get<string>("jwt.franchiseeRefreshSecret"),
        expiresIn: this.refreshExpiresIn(),
      } as any,
    );
    return { token };
  }

  setCookies(res: Response, access: string, refresh: string) {
    writeAuthCookiePair(
      res,
      COOKIE_FRANCHISEE_ACCESS,
      COOKIE_FRANCHISEE_REFRESH,
      access,
      refresh,
      parseExpiresToSeconds(this.accessExpiresIn(), 900) * 1000,
      parseExpiresToSeconds(this.refreshExpiresIn(), 604800) * 1000,
    );
  }

  clearCookies(res: Response) {
    res.clearCookie(COOKIE_FRANCHISEE_ACCESS);
    res.clearCookie(COOKIE_FRANCHISEE_REFRESH);
  }

  private async pickDefaultFranchise(franchiseeId: number) {
    const pick =
      await this.franchiseRepo.findFirstActiveOrApprovedForFranchisee(
        franchiseeId,
      );
    if (!pick)
      throw new ErrorException("INVALID_PASSWORD", "No active franchise");
    return pick;
  }

  private async ensureCredentialsIssued(franchiseeId: number) {
    const franchisee = await this.franchiseeRepo.findById(franchiseeId);
    if (!franchisee) throw new ErrorException("FRANCHISEE_NOT_FOUND");
    if (franchisee.credentialsIssuedAt) return;

    const existingActive =
      await this.franchiseRepo.findFirstActiveOrApprovedForFranchisee(
        franchiseeId,
      );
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

  /** Used by FranchiseeJwtGuard when access cookie is missing or expired but refresh is valid. */
  async tryRotateFromRefreshCookie(
    req: Request,
    res: Response,
  ): Promise<FranchiseeJwtPayload | null> {
    const raw = req.cookies?.[COOKIE_FRANCHISEE_REFRESH];
    if (!raw || typeof raw !== "string") return null;
    try {
      const { access, newRefresh, payload } =
        await this.rotateFranchiseeSession(raw);
      this.setCookies(res, access, newRefresh);
      return payload;
    } catch {
      return null;
    }
  }

  private async rotateFranchiseeSession(refreshToken: string): Promise<{
    access: string;
    newRefresh: string;
    payload: FranchiseeJwtPayload;
  }> {
    let decoded: FranchiseeJwtPayload;
    try {
      decoded = this.jwt.verify<FranchiseeJwtPayload>(refreshToken, {
        secret: this.config.get<string>("jwt.franchiseeRefreshSecret"),
      });
    } catch {
      throw new ErrorException("UNAUTHORIZED");
    }
    if (decoded.role !== "franchisee") {
      throw new ErrorException("UNAUTHORIZED");
    }
    if (decoded.jti) {
      const denied = await this.redis.get(refreshJtiDenyKey(decoded.jti));
      if (denied) throw new ErrorException("UNAUTHORIZED");
    }
    const payload: FranchiseeJwtPayload = {
      sub: decoded.sub,
      franchiseId: decoded.franchiseId,
      role: "franchisee",
    };
    const franchisee = await this.franchiseeRepo.findById(payload.sub);
    if (!franchisee?.refreshToken) throw new ErrorException("UNAUTHORIZED");
    const valid = await bcrypt.compare(refreshToken, franchisee.refreshToken);
    if (!valid) throw new ErrorException("UNAUTHORIZED");
    const access = this.signAccess(payload);
    const { token: newRefresh } = this.signRefresh(payload);
    await this.franchiseeRepo.update(
      { id: franchisee.id } as any,
      {
        refreshToken: await bcrypt.hash(newRefresh, 10),
      } as any,
    );
    return { access, newRefresh, payload };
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
    const access = this.signAccess(payload);
    const { token: refresh } = this.signRefresh(payload);
    await this.franchiseeRepo.update(
      { id: franchisee.id } as any,
      {
        refreshToken: await bcrypt.hash(refresh, 10),
      } as any,
    );
    this.setCookies(res, access, refresh);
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
    return { ok: true };
  }

  async refresh(token: string, res: Response) {
    const { access, newRefresh } = await this.rotateFranchiseeSession(token);
    this.setCookies(res, access, newRefresh);
    return { ok: true };
  }

  async logout(
    user: FranchiseeJwtPayload,
    res: Response,
    refreshToken?: string,
  ) {
    const ttl = this.refreshTtlSeconds();
    if (refreshToken) {
      try {
        const pl = this.jwt.verify<FranchiseeJwtPayload>(refreshToken, {
          secret: this.config.get<string>("jwt.franchiseeRefreshSecret"),
        });
        if (pl.jti) {
          await this.redis.set(refreshJtiDenyKey(pl.jti), "1", ttl);
        }
      } catch {
        /* ignore invalid refresh on logout */
      }
    }
    await this.franchiseeRepo.update(
      { id: user.sub } as any,
      {
        refreshToken: null,
      } as any,
    );
    this.clearCookies(res);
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
    const payload: FranchiseeJwtPayload = {
      sub: user.sub,
      franchiseId: franchise.id,
      role: "franchisee",
    };
    const access = this.signAccess(payload);
    const { token: refresh } = this.signRefresh(payload);
    await this.franchiseeRepo.update(
      { id: user.sub } as any,
      {
        refreshToken: await bcrypt.hash(refresh, 10),
      } as any,
    );
    this.setCookies(res, access, refresh);
    return { franchiseId: franchise.id };
  }
}
