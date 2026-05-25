import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import {
  COOKIE_CI_ACCESS,
  COOKIE_CI_REFRESH,
  refreshJtiDenyKey,
} from "@infra/auth/auth.types";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { parseExpiresToSeconds } from "@infra/auth/jwt-expires.util";
import { RedisService } from "@infra/cache/redis.service";
import { ErrorException } from "@shared/errors/error-exception";
import { CourseInstructorIdentityRepository } from "../../infrastructure/repositories/course-instructor-identity.repository";
import { CourseInstructorReadFacade } from "@course-instructor/application/services/course-instructor-read.facade";
import { LoginCourseInstructorDto } from "../dto/login-course-instructor.dto";

@Injectable()
export class CourseInstructorAuthService {
  constructor(
    private readonly identities: CourseInstructorIdentityRepository,
    private readonly instructors: CourseInstructorReadFacade,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  private accessExpiresIn(): string {
    return (
      this.config.get<string>("jwt.courseInstructorAccessExpires") ?? "15m"
    );
  }

  private refreshExpiresIn(): string {
    return (
      this.config.get<string>("jwt.courseInstructorRefreshExpires") ?? "7d"
    );
  }

  private refreshTtlSeconds(): number {
    return parseExpiresToSeconds(this.refreshExpiresIn(), 604800);
  }

  private signAccess(payload: CourseInstructorJwtPayload) {
    return this.jwt.sign(
      payload as any,
      {
        secret: this.config.get<string>("jwt.courseInstructorAccessSecret"),
        expiresIn: this.accessExpiresIn(),
      } as any,
    );
  }

  private signRefresh(payload: CourseInstructorJwtPayload): { token: string } {
    const jti = randomUUID();
    const body = { ...payload, jti };
    const token = this.jwt.sign(
      body as any,
      {
        secret: this.config.get<string>("jwt.courseInstructorRefreshSecret"),
        expiresIn: this.refreshExpiresIn(),
      } as any,
    );
    return { token };
  }

  setCookies(res: Response, access: string, refresh: string) {
    const isProd = process.env.NODE_ENV === "production";
    const accessMs = parseExpiresToSeconds(this.accessExpiresIn(), 900) * 1000;
    const refreshMs =
      parseExpiresToSeconds(this.refreshExpiresIn(), 604800) * 1000;
    res.cookie(COOKIE_CI_ACCESS, access, {
      httpOnly: true,
      sameSite: "strict",
      secure: isProd,
      maxAge: accessMs,
    });
    res.cookie(COOKIE_CI_REFRESH, refresh, {
      httpOnly: true,
      sameSite: "strict",
      secure: isProd,
      maxAge: refreshMs,
    });
  }

  clearCookies(res: Response) {
    res.clearCookie(COOKIE_CI_ACCESS);
    res.clearCookie(COOKIE_CI_REFRESH);
  }

  private async rotateSession(refreshToken: string): Promise<{
    access: string;
    newRefresh: string;
    payload: CourseInstructorJwtPayload;
  }> {
    let decoded: CourseInstructorJwtPayload;
    try {
      decoded = this.jwt.verify<CourseInstructorJwtPayload>(refreshToken, {
        secret: this.config.get<string>("jwt.courseInstructorRefreshSecret"),
      });
    } catch {
      throw new ErrorException("UNAUTHORIZED");
    }

    if (decoded.role !== "course-instructor") {
      throw new ErrorException("UNAUTHORIZED");
    }

    if (decoded.jti) {
      const denied = await this.redis.get(refreshJtiDenyKey(decoded.jti));
      if (denied) throw new ErrorException("UNAUTHORIZED");
    }

    const identity = await this.identities.findByInstructorId(
      decoded.instructorId,
    );
    if (!identity?.refreshToken || !identity.isActive) {
      throw new ErrorException("UNAUTHORIZED");
    }

    const valid = await bcrypt.compare(refreshToken, identity.refreshToken);
    if (!valid) throw new ErrorException("UNAUTHORIZED");

    const payload: CourseInstructorJwtPayload = {
      sub: decoded.instructorId,
      instructorId: decoded.instructorId,
      franchiseId: decoded.franchiseId,
      programId: decoded.programId,
      role: "course-instructor",
    };
    const access = this.signAccess(payload);
    const { token: newRefresh } = this.signRefresh(payload);
    await this.identities.update(
      { id: identity.id } as any,
      { refreshToken: await bcrypt.hash(newRefresh, 10) } as any,
    );
    return { access, newRefresh, payload };
  }

  async tryRotateFromRefreshCookie(
    req: Request,
    res: Response,
  ): Promise<CourseInstructorJwtPayload | null> {
    const raw = req.cookies?.[COOKIE_CI_REFRESH];
    if (!raw || typeof raw !== "string") return null;
    try {
      const { access, newRefresh, payload } = await this.rotateSession(raw);
      this.setCookies(res, access, newRefresh);
      return payload;
    } catch {
      return null;
    }
  }

  async login(dto: LoginCourseInstructorDto, res: Response) {
    const identity = await this.identities.findByEmail(
      dto.email.trim().toLowerCase(),
    );
    // Use constant-time fake bcrypt when user is missing to prevent timing enumeration
    const passwordHash =
      identity?.isActive && identity?.password
        ? identity.password
        : "$2b$10$invalidhashthatisnevervalidXXXXXXXXXXXXXXXXXXXXXXXXX";
    const ok = await bcrypt.compare(dto.password, passwordHash);
    if (!identity || !identity.isActive || !ok)
      throw new ErrorException("INVALID_CREDENTIALS", "Invalid credentials");

    const ci = await this.instructors.findById(identity.instructorId);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");

    const payload: CourseInstructorJwtPayload = {
      sub: identity.instructorId,
      instructorId: identity.instructorId,
      franchiseId: identity.franchiseId,
      programId: identity.programId,
      role: "course-instructor",
    };
    const access = this.signAccess(payload);
    const { token: refresh } = this.signRefresh(payload);
    await this.identities.update(
      { id: identity.id } as any,
      { refreshToken: await bcrypt.hash(refresh, 10) } as any,
    );
    this.setCookies(res, access, refresh);
    return {
      instructorId: identity.instructorId,
      franchiseId: identity.franchiseId,
      programId: identity.programId,
      role: "course-instructor",
    };
  }

  async refresh(token: string, res: Response) {
    const { access, newRefresh } = await this.rotateSession(token);
    this.setCookies(res, access, newRefresh);
    return { ok: true };
  }

  async logout(
    user: CourseInstructorJwtPayload,
    res: Response,
    refreshToken?: string,
  ) {
    const ttl = this.refreshTtlSeconds();
    if (refreshToken) {
      try {
        const payload = this.jwt.verify<CourseInstructorJwtPayload>(
          refreshToken,
          {
            secret: this.config.get<string>(
              "jwt.courseInstructorRefreshSecret",
            ),
          },
        );
        if (payload.jti) {
          await this.redis.set(refreshJtiDenyKey(payload.jti), "1", ttl);
        }
      } catch {
        /* ignore invalid refresh token during logout */
      }
    }

    const identity = await this.identities.findByInstructorId(
      user.instructorId,
    );
    if (identity) {
      await this.identities.update(
        { id: identity.id } as any,
        { refreshToken: null } as any,
      );
    }

    this.clearCookies(res);
    return { ok: true };
  }

  async changePassword(
    instructorId: number,
    currentPassword: string,
    newPassword: string,
  ) {
    const identity = await this.identities.findByInstructorId(instructorId);
    if (!identity || !identity.isActive) {
      throw new ErrorException("UNAUTHORIZED");
    }
    const ok = await bcrypt.compare(currentPassword, identity.password);
    if (!ok)
      throw new ErrorException(
        "INVALID_PASSWORD",
        "Current password is incorrect",
      );
    if (newPassword.length < 8) {
      throw new ErrorException(
        "BAD_REQUEST",
        "New password must be at least 8 characters",
      );
    }
    const hashed = await bcrypt.hash(newPassword, 10);
    await this.identities.update(
      { id: identity.id } as any,
      { password: hashed, mustChangePassword: false } as any,
    );
    return { ok: true };
  }

  async me(payload: CourseInstructorJwtPayload) {
    const ci = await this.instructors.findById(payload.instructorId);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");
    const identity = await this.identities.findByInstructorId(
      payload.instructorId,
    );
    return {
      id: ci.id,
      instructorCode: ci.instructorCode,
      name: ci.name,
      email: ci.email,
      phone: ci.phone,
      programId: ci.programId,
      franchiseId: ci.franchiseId,
      credentialsIssuedAt: identity?.credentialsIssuedAt ?? null,
      mustChangePassword: identity?.mustChangePassword ?? false,
    };
  }
}
