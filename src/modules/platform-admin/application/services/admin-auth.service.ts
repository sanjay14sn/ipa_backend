import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { AdminRepository } from "../../infrastructure/repositories/admin.repository";
import { ErrorException } from "@shared/errors/error-exception";
import {
  COOKIE_ADMIN_ACCESS,
  COOKIE_ADMIN_REFRESH,
  refreshJtiDenyKey,
} from "@infra/auth/auth.types";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { parseExpiresToSeconds } from "@infra/auth/jwt-expires.util";
import { RedisService } from "@infra/cache/redis.service";
import { LoginAdminDto } from "../dto/login-admin.dto";

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly adminRepo: AdminRepository,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  private accessExpiresIn(): string {
    return this.config.get<string>("jwt.adminAccessExpires") ?? "15m";
  }

  private refreshExpiresIn(): string {
    return this.config.get<string>("jwt.adminRefreshExpires") ?? "7d";
  }

  private refreshTtlSeconds(): number {
    return parseExpiresToSeconds(this.refreshExpiresIn(), 604800);
  }

  private signAccess(payload: AdminJwtPayload) {
    return this.jwt.sign(
      payload as any,
      {
        secret: this.config.get<string>("jwt.adminAccessSecret"),
        expiresIn: this.accessExpiresIn(),
      } as any,
    );
  }

  private payloadFor(admin: {
    id: number;
    role: "super" | "staff";
    state: string | null;
    isActive: boolean;
    warehouseLocationId?: number | null;
  }): AdminJwtPayload {
    if (!admin.isActive) throw new ErrorException("UNAUTHORIZED");
    return {
      sub: admin.id,
      role: "admin",
      adminRole: admin.role,
      state: admin.role === "super" ? null : admin.state,
      warehouseLocationId:
        admin.role === "super" ? 1 : (admin.warehouseLocationId ?? null),
    };
  }

  /** Refresh tokens carry a unique `jti` for Redis denylist on logout. */
  private signRefresh(payload: AdminJwtPayload): { token: string } {
    const jti = randomUUID();
    const body = { ...payload, jti };
    const token = this.jwt.sign(
      body as any,
      {
        secret: this.config.get<string>("jwt.adminRefreshSecret"),
        expiresIn: this.refreshExpiresIn(),
      } as any,
    );
    return { token };
  }

  private cookieOpts() {
    const isProd = process.env.NODE_ENV === "production";
    const base: {
      httpOnly: boolean;
      sameSite: "strict";
      secure: boolean;
      path: string;
      domain?: string;
    } = {
      httpOnly: true,
      sameSite: "strict",
      secure: isProd,
      path: "/",
    };
    const domain = this.config.get<string | undefined>("cookie.domain");
    if (domain) base.domain = domain;
    return base;
  }

  /** Drop all variants (host-only, Domain=localhost, configured domain) to avoid duplicate cookies. */
  clearAuthCookies(res: Response) {
    const path = "/";
    const names = [COOKIE_ADMIN_ACCESS, COOKIE_ADMIN_REFRESH];
    const domain = this.config.get<string | undefined>("cookie.domain");
    for (const name of names) {
      res.clearCookie(name, { path });
      res.clearCookie(name, { path, domain: "localhost" });
      if (domain) res.clearCookie(name, { path, domain });
    }
  }

  private writeAuthCookiePair(res: Response, access: string, refresh: string) {
    const cookieBase = this.cookieOpts();
    const accessMs = parseExpiresToSeconds(this.accessExpiresIn(), 900) * 1000;
    const refreshMs =
      parseExpiresToSeconds(this.refreshExpiresIn(), 604800) * 1000;
    res.cookie(COOKIE_ADMIN_ACCESS, access, {
      ...cookieBase,
      maxAge: accessMs,
    });
    res.cookie(COOKIE_ADMIN_REFRESH, refresh, {
      ...cookieBase,
      maxAge: refreshMs,
    });
  }

  replaceAuthCookies(res: Response, access: string, refresh: string) {
    this.clearAuthCookies(res);
    this.writeAuthCookiePair(res, access, refresh);
  }

  /** Used by AdminJwtGuard when access cookie is missing or expired but refresh is valid. */
  async tryRotateFromRefreshCookie(
    req: Request,
    res: Response,
  ): Promise<AdminJwtPayload | null> {
    const raw = req.cookies?.[COOKIE_ADMIN_REFRESH];
    if (!raw || typeof raw !== "string") return null;
    try {
      const { access, newRefresh, payload } =
        await this.rotateAdminSession(raw);
      this.replaceAuthCookies(res, access, newRefresh);
      return payload;
    } catch {
      return null;
    }
  }

  private async rotateAdminSession(refreshToken: string): Promise<{
    access: string;
    newRefresh: string;
    payload: AdminJwtPayload;
  }> {
    let decoded: AdminJwtPayload;
    try {
      decoded = this.jwt.verify<AdminJwtPayload>(refreshToken, {
        secret: this.config.get<string>("jwt.adminRefreshSecret"),
      });
    } catch {
      throw new ErrorException("UNAUTHORIZED");
    }
    if (decoded.role !== "admin") throw new ErrorException("UNAUTHORIZED");
    if (decoded.jti) {
      const denied = await this.redis.get(refreshJtiDenyKey(decoded.jti));
      if (denied) throw new ErrorException("UNAUTHORIZED");
    }
    const admin = await this.adminRepo.findById(decoded.sub);
    if (!admin) throw new ErrorException("UNAUTHORIZED");
    const payload = this.payloadFor(admin);
    if (!admin?.refreshToken) throw new ErrorException("UNAUTHORIZED");
    const valid = await bcrypt.compare(refreshToken, admin.refreshToken);
    if (!valid) throw new ErrorException("UNAUTHORIZED");
    const access = this.signAccess(payload);
    const { token: newRefresh } = this.signRefresh(payload);
    await this.adminRepo.update(
      { id: admin.id } as any,
      {
        refreshToken: await bcrypt.hash(newRefresh, 10),
      } as any,
    );
    return { access, newRefresh, payload };
  }

  async login(dto: LoginAdminDto, res: Response) {
    // Admins can sign in with either their username (name) or their email.
    const identifier = dto.name.trim();
    const admin =
      (await this.adminRepo.findOne({ name: identifier } as any)) ??
      (await this.adminRepo.findOne({ emailId: identifier } as any));
    // Use constant-time fake bcrypt when user is missing to prevent timing enumeration
    const passwordHash =
      admin?.password ??
      "$2b$10$invalidhashthatisnevervalidXXXXXXXXXXXXXXXXXXXXXXXXX";
    const ok = await bcrypt.compare(dto.password, passwordHash);
    if (!admin || !ok)
      throw new ErrorException("INVALID_CREDENTIALS", "Invalid credentials");
    const payload = this.payloadFor(admin);
    const access = this.signAccess(payload);
    const { token: refresh } = this.signRefresh(payload);
    const refreshHash = await bcrypt.hash(refresh, 10);
    await this.adminRepo.update(
      { id: admin.id } as any,
      {
        refreshToken: refreshHash,
      } as any,
    );
    this.replaceAuthCookies(res, access, refresh);
    return {
      userId: admin.id,
      role: admin.role,
      state: admin.state ?? null,
      accessToken: access,
      refreshToken: refresh,
    };
  }

  async refresh(refreshToken: string, res: Response) {
    const { access, newRefresh } = await this.rotateAdminSession(refreshToken);
    this.replaceAuthCookies(res, access, newRefresh);
    return { ok: true, accessToken: access, refreshToken: newRefresh };
  }

  async logout(user: AdminJwtPayload, res: Response, refreshToken?: string) {
    const ttl = this.refreshTtlSeconds();
    if (refreshToken) {
      try {
        const pl = this.jwt.verify<AdminJwtPayload>(refreshToken, {
          secret: this.config.get<string>("jwt.adminRefreshSecret"),
        });
        if (pl.jti) {
          await this.redis.set(refreshJtiDenyKey(pl.jti), "1", ttl);
        }
      } catch {
        /* ignore invalid refresh on logout */
      }
    }
    await this.adminRepo.update(
      { id: user.sub } as any,
      {
        refreshToken: null,
      } as any,
    );
    this.clearAuthCookies(res);
    return { ok: true };
  }

  async me(user: AdminJwtPayload) {
    const admin = await this.adminRepo.findById(user.sub);
    if (!admin) throw new ErrorException("ADMIN_NOT_FOUND");
    return {
      id: admin.id,
      name: admin.name,
      emailId: admin.emailId,
      role: admin.role,
      state: admin.state ?? null,
    };
  }
}
