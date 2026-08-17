import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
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
import { ErrorException } from "@shared/errors/error-exception";
import type { ToursCompleted } from "@shared/types/tour-state";
import { CourseInstructorRepository } from "@course-instructor/infrastructure/repositories/course-instructor.repository";
import { LoginCourseInstructorDto } from "../dto/login-course-instructor.dto";
import { CompleteTourDto } from "../dto/complete-tour.dto";

@Injectable()
export class CourseInstructorAuthService {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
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
    payload: CourseInstructorJwtPayload,
    res: Response,
  ): Promise<void> {
    const sid = randomUUID();
    const token = signSession(
      this.jwt,
      this.secret(),
      "ci",
      payload,
      this.ttlHours(),
      sid,
    );
    try {
      await this.sessions.create(
        sid,
        sessionPrincipal("ci", payload.sub),
        this.idleSeconds(),
      );
    } catch {
      throw new ServiceUnavailableException("Session store unavailable");
    }
    writeSessionCookie(
      res,
      "ci",
      token,
      this.ttlHours() * 3_600_000,
      this.cookieDomain(),
    );
  }

  async login(dto: LoginCourseInstructorDto, res: Response) {
    const ci = await this.ciRepo.findByEmail(dto.email.trim().toLowerCase());
    // Use constant-time fake bcrypt when user is missing to prevent timing enumeration
    const passwordHash =
      ci?.isActive && ci?.password
        ? ci.password
        : "$2b$10$invalidhashthatisnevervalidXXXXXXXXXXXXXXXXXXXXXXXXX";
    const ok = await bcrypt.compare(dto.password, passwordHash);
    if (!ci || !ci.isActive || !ok)
      throw new ErrorException("INVALID_CREDENTIALS", "Invalid credentials");

    const payload: CourseInstructorJwtPayload = {
      sub: ci.id,
      instructorId: ci.id,
      franchiseId: ci.franchiseId,
      programId: ci.programId,
      role: "course-instructor",
    };
    await this.establishSession(payload, res);
    return {
      instructorId: ci.id,
      franchiseId: ci.franchiseId,
      programId: ci.programId,
      role: "course-instructor",
    };
  }

  /**
   * Public + idempotent: revoke the server-side record FIRST, then clear the
   * cookie — clearing alone leaves the JWT replayable until exp, and an
   * idle-expired user must still be able to log out cleanly.
   */
  async logout(req: Request, res: Response) {
    const token = req.cookies?.[SESSION_COOKIE.ci];
    const claims =
      token && typeof token === "string"
        ? verifySession<CourseInstructorJwtPayload>(
            this.jwt,
            this.secret(),
            "ci",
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
    clearSessionCookie(res, "ci", this.cookieDomain());
    return { ok: true };
  }

  /** Load-or-throw shared by the self-scoped paths. */
  private async requireInstructor(instructorId: number) {
    const ci = await this.ciRepo.findById(instructorId);
    if (!ci)
      throw new ErrorException("NOT_FOUND", "Course instructor not found");
    return ci;
  }

  async me(payload: CourseInstructorJwtPayload) {
    const ci = await this.requireInstructor(payload.instructorId);
    return {
      id: ci.id,
      instructorCode: ci.instructorCode,
      name: ci.name,
      email: ci.email,
      phone: ci.phone,
      programId: ci.programId,
      franchiseId: ci.franchiseId,
      credentialsIssuedAt: ci.credentialsIssuedAt ?? null,
      toursCompleted: ci.toursCompleted ?? {},
    };
  }

  /** Self-scoped: record that the CI finished a guided tour (idempotent — re-completing overwrites the key). */
  async markTourComplete(instructorId: number, dto: CompleteTourDto) {
    const ci = await this.requireInstructor(instructorId);
    const toursCompleted: ToursCompleted = {
      ...(ci.toursCompleted ?? {}),
      [dto.tourKey]: {
        version: dto.version,
        completedAt: new Date().toISOString(),
      },
    };
    await this.ciRepo.updateToursCompleted(instructorId, toursCompleted);
    return { toursCompleted };
  }
}
