import { Body, Controller, Get, Post, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Response } from "express";
import { StudentRepository } from "../infrastructure/repositories/student.repository";
import { StudentFeeConfigurationService } from "../application/services/student-fee-configuration.service";
import { ErrorException } from "@shared/errors/error-exception";
import { StudentJwtPayload } from "@infra/auth/auth.types";
import { IsString, IsNotEmpty } from "class-validator";
import { StudentJwtGuard } from "@infra/auth/student-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import { Student } from "../infrastructure/persistence/student.model";

function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export class LoginStudentDto {
  @IsString()
  @IsNotEmpty()
  mobile: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}

function mapAuthStudent(student: Student) {
  return {
    id: student.id,
    name: student.name,
    rollNo: student.rollNo,
    levelId: student.levelId,
    levelName: student.level?.name ?? null,
    streamName: student.level?.stream?.name ?? null,
    franchiseId: student.franchiseId,
    franchiseName: student.franchise?.name ?? null,
    fatherName: student.fatherName ?? null,
  };
}

@Controller("students/auth")
export class StudentPublicController {
  constructor(
    private readonly repo: StudentRepository,
    private readonly feeConfigurations: StudentFeeConfigurationService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  @Post("login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(
    @Body() dto: LoginStudentDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const student = await this.repo.findForMobileLogin(
      normalizeMobile(dto.mobile),
      dto.password.trim(),
    );

    if (!student) {
      throw new ErrorException("INVALID_CREDENTIALS", "Invalid credentials");
    }
    if (student.status !== "active") {
      throw new ErrorException("UNAUTHORIZED", "Account is inactive");
    }

    const payload: StudentJwtPayload = {
      sub: student.id,
      role: "student",
      franchiseId: student.franchiseId,
    };

    const secret = this.config.get<string>("session.secret");
    const token = this.jwt.sign(payload, {
      secret,
      expiresIn: "30d",
    });

    return {
      token,
      student: mapAuthStudent(student),
    };
  }

  @Get("fees/summary")
  @UseGuards(StudentJwtGuard)
  async feeSummary(@CurrentUser() user: StudentJwtPayload) {
    return this.feeConfigurations.getMobileSummary(user.sub);
  }

  @Get("fees/history")
  @UseGuards(StudentJwtGuard)
  async feeHistory(@CurrentUser() user: StudentJwtPayload) {
    return this.feeConfigurations.getMobileFeeHistory(user.sub);
  }

  @Get("profile")
  @UseGuards(StudentJwtGuard)
  async profile(@CurrentUser() user: StudentJwtPayload) {
    const student = await this.repo.findAuthProfileById(user.sub);
    if (!student) {
      throw new ErrorException("NOT_FOUND", "Student not found");
    }
    return mapAuthStudent(student);
  }

  @Get("attendance/summary")
  @UseGuards(StudentJwtGuard)
  async attendanceSummary(@CurrentUser() user: StudentJwtPayload) {
    return {
      presentCount: 0,
      absentCount: 0,
      leaveCount: 0,
      total: 0,
      percentage: 0.0,
      items: [],
    };
  }
}
