import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { PHOTO_UPLOAD_LIMITS } from "../../../shared-kernel/upload/upload-limits";
import type { UploadedPhoto } from "../../../infrastructure/uploads/profile-photo-storage.service";
import { Throttle } from "@nestjs/throttler";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Response } from "express";
import { StudentRepository } from "../infrastructure/repositories/student.repository";
import { StudentFeeConfigurationService } from "../application/services/student-fee-configuration.service";
import { StudentEnrollmentService } from "../application/services/student-enrollment.service";
import { StudentPhotoService } from "../application/services/student-photo.service";
import { UpdateStudentSelfDto } from "../application/dto/update-student.dto";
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

function franchiseAddress(student: Student): string | null {
  const franchise = student.franchise as
    | { address?: string | null; city?: string | null }
    | undefined;
  if (!franchise) return null;
  const parts = [franchise.address, franchise.city]
    .map((value) => value?.toString().trim())
    .filter((value): value is string => !!value && value.length > 0);
  return parts.length ? parts.join(", ") : null;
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
    franchiseAddress: franchiseAddress(student),
    fatherName: student.fatherName ?? null,
    motherName: student.motherName ?? null,
    email: student.email ?? null,
    fatherContactNo: student.fatherContactNo ?? null,
    motherContactNo: student.motherContactNo ?? null,
    residentialAddress: student.residentialAddress ?? null,
    photoPath: student.photoPath ?? null,
    dateOfBirth: student.dateOfBirth ?? null,
    sex: student.sex ?? null,
    idIssued: student.idIssued ?? "Not Requested",
    idIssueDate: student.idIssueDate ?? null,
  };
}

function mapIdCard(student: Student) {
  const profile = mapAuthStudent(student);
  const issued = String(profile.idIssued ?? "").toLowerCase() === "issued";
  return {
    ...profile,
    status: profile.idIssued,
    issuedAt: profile.idIssueDate,
    /** App shows the digital card only after the centre issues it. */
    available: issued,
  };
}

@Controller("students/auth")
export class StudentPublicController {
  constructor(
    private readonly repo: StudentRepository,
    private readonly feeConfigurations: StudentFeeConfigurationService,
    private readonly enrollment: StudentEnrollmentService,
    private readonly photos: StudentPhotoService,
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

  @Get("id-card")
  @UseGuards(StudentJwtGuard)
  async idCard(@CurrentUser() user: StudentJwtPayload) {
    const student = await this.repo.findAuthProfileById(Number(user.sub));
    if (!student) {
      throw new ErrorException("NOT_FOUND", "Student not found");
    }
    return mapIdCard(student);
  }

  @Patch("profile")
  @UseGuards(StudentJwtGuard)
  async updateProfile(
    @CurrentUser() user: StudentJwtPayload,
    @Body() dto: UpdateStudentSelfDto,
  ) {
    const student = await this.enrollment.updateForSelf(Number(user.sub), dto);
    if (!student) {
      throw new ErrorException("NOT_FOUND", "Student not found");
    }
    return mapAuthStudent(student);
  }

  @Post("profile/photo")
  @UseGuards(StudentJwtGuard)
  @UseInterceptors(FileInterceptor("photo", PHOTO_UPLOAD_LIMITS))
  async replacePhoto(
    @CurrentUser() user: StudentJwtPayload,
    @UploadedFile() file?: UploadedPhoto,
  ) {
    return this.photos.replaceForSelf(Number(user.sub), file ?? {});
  }

  @Delete("profile/photo")
  @UseGuards(StudentJwtGuard)
  async removePhoto(@CurrentUser() user: StudentJwtPayload) {
    return this.photos.removeForSelf(Number(user.sub));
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
