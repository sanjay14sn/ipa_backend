import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export class SessionAttendanceRosterDto {
  @IsInt()
  @IsNotEmpty()
  studentId: number;

  @IsString()
  @IsNotEmpty()
  studentName: string;

  @IsString()
  @IsNotEmpty()
  studentRollNo: string;

  @IsEnum(["PRESENT", "ABSENT", "LATE", "LEAVE"])
  @IsNotEmpty()
  status: "PRESENT" | "ABSENT" | "LATE" | "LEAVE";

  @IsString()
  @IsOptional()
  remarks?: string | null;
}

export class CreateClassSessionDto {
  @IsInt()
  @IsOptional()
  batchId?: number | null;

  @IsString()
  @IsNotEmpty()
  batchName: string;

  @IsString()
  @IsNotEmpty()
  subject: string;

  @IsString()
  @IsNotEmpty()
  dayOfWeek: string;

  @IsString()
  @IsNotEmpty()
  date: string;

  @IsString()
  @IsNotEmpty()
  startTime: string;

  @IsString()
  @IsNotEmpty()
  endTime: string;

  @IsString()
  @IsNotEmpty()
  roomNo: string;

  @IsString()
  @IsNotEmpty()
  instructorName: string;

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => SessionAttendanceRosterDto)
  roster?: SessionAttendanceRosterDto[];
}

export class UpdateClassSessionDto {
  @IsInt()
  @IsOptional()
  batchId?: number | null;

  @IsString()
  @IsOptional()
  batchName?: string;

  @IsString()
  @IsOptional()
  subject?: string;

  @IsString()
  @IsOptional()
  dayOfWeek?: string;

  @IsString()
  @IsOptional()
  date?: string;

  @IsString()
  @IsOptional()
  startTime?: string;

  @IsString()
  @IsOptional()
  endTime?: string;

  @IsString()
  @IsOptional()
  roomNo?: string;

  @IsString()
  @IsOptional()
  instructorName?: string;

  @IsBoolean()
  @IsOptional()
  isAttendanceMarked?: boolean;

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => SessionAttendanceRosterDto)
  roster?: SessionAttendanceRosterDto[];
}

export class SaveAttendanceDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SessionAttendanceRosterDto)
  roster: SessionAttendanceRosterDto[];
}
