import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { AdminRepository } from "../../infrastructure/repositories/admin.repository";
import { ErrorException } from "@shared/errors/error-exception";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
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
import type { ToursCompleted } from "@shared/types/tour-state";
import { LoginAdminDto } from "../dto/login-admin.dto";
import { CompleteTourDto } from "../dto/complete-tour.dto";

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly adminRepo: AdminRepository,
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

  private async establishSession(
    payload: AdminJwtPayload,
    res: Response,
  ): Promise<void> {
    const sid = randomUUID();
    const token = signSession(
      this.jwt,
      this.secret(),
      "admin",
      payload,
      this.ttlHours(),
      sid,
    );
    try {
      await this.sessions.create(
        sid,
        sessionPrincipal("admin", payload.sub),
        this.idleSeconds(),
      );
    } catch {
      throw new ServiceUnavailableException("Session store unavailable");
    }
    writeSessionCookie(
      res,
      "admin",
      token,
      this.ttlHours() * 3_600_000,
      this.cookieDomain(),
    );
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
    await this.establishSession(payload, res);
    return {
      userId: admin.id,
      role: admin.role,
      state: admin.state ?? null,
    };
  }

  /**
   * Public + idempotent: revoke the server-side record FIRST, then clear the
   * cookie — clearing alone leaves the JWT replayable until exp, and an
   * idle-expired user must still be able to log out cleanly.
   */
  async logout(req: Request, res: Response) {
    const token = req.cookies?.[SESSION_COOKIE.admin];
    const claims =
      token && typeof token === "string"
        ? verifySession<AdminJwtPayload>(
            this.jwt,
            this.secret(),
            "admin",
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
    clearSessionCookie(res, "admin", this.cookieDomain());
    return { ok: true };
  }

  /** Load-or-throw shared by the self-scoped paths. */
  private async requireAdmin(adminId: number) {
    const admin = await this.adminRepo.findById(adminId);
    if (!admin) throw new ErrorException("ADMIN_NOT_FOUND");
    return admin;
  }

  async me(user: AdminJwtPayload) {
    const admin = await this.requireAdmin(user.sub);
    return {
      id: admin.id,
      name: admin.name,
      emailId: admin.emailId,
      role: admin.role,
      state: admin.state ?? null,
      toursCompleted: admin.toursCompleted ?? {},
    };
  }

  /** Self-scoped: record that the admin finished a guided tour (idempotent — re-completing overwrites the key). */
  async markTourComplete(adminId: number, dto: CompleteTourDto) {
    const admin = await this.requireAdmin(adminId);
    const toursCompleted: ToursCompleted = {
      ...(admin.toursCompleted ?? {}),
      [dto.tourKey]: {
        version: dto.version,
        completedAt: new Date().toISOString(),
      },
    };
    await this.adminRepo.updateToursCompleted(adminId, toursCompleted);
    return { toursCompleted };
  }
}
