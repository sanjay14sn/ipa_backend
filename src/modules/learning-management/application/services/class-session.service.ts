import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { NotificationType } from "../../../communications/domain/notification-types";
import { StudentAlertService } from "../../../communications/application/services/student-alert.service";
import { ClassSession } from "../../infrastructure/persistence/class-session.model";
import { LearningBatchStudent } from "../../infrastructure/persistence/learning-batch-student.model";
import {
  CreateClassSessionDto,
  UpdateClassSessionDto,
  SessionAttendanceRosterDto,
} from "../dtos/create-class-session.dto";

@Injectable()
export class ClassSessionService {
  constructor(private readonly alerts: StudentAlertService) {}

  /**
   * Ensures class_sessions table exists in PostgreSQL database before executing queries.
   */
  private async ensureTableExists(): Promise<void> {
    try {
      await ClassSession.sync();
    } catch {
      /* ignore table sync error if table already exists */
    }
  }

  /**
   * Seed default initial sessions if a franchise has 0 sessions created.
   */
  private async seedDefaultSessionsIfEmpty(franchiseId: string): Promise<void> {
    await this.ensureTableExists();
    const count = await ClassSession.count({ where: { franchiseId } });
    if (count > 0) return;

    const defaultRoster1 = [
      { studentId: 101, studentName: "Arjun Kumar", studentRollNo: "IPA2023-01", status: "PRESENT" as const },
      { studentId: 102, studentName: "Rohan Sharma", studentRollNo: "IPA2023-02", status: "PRESENT" as const },
      { studentId: 103, studentName: "Priya Dharshini", studentRollNo: "IPA2023-03", status: "ABSENT" as const },
      { studentId: 104, studentName: "Karthik Raja", studentRollNo: "IPA2023-04", status: "PRESENT" as const },
      { studentId: 105, studentName: "Ananya V", studentRollNo: "IPA2023-05", status: "LEAVE" as const },
    ];

    const defaultRoster2 = [
      { studentId: 106, studentName: "Siddharth M", studentRollNo: "IPA2023-06", status: "PRESENT" as const },
      { studentId: 107, studentName: "Kavya S", studentRollNo: "IPA2023-07", status: "PRESENT" as const },
      { studentId: 108, studentName: "Nivin P", studentRollNo: "IPA2023-08", status: "PRESENT" as const },
    ];

    const defaultRoster3 = [
      { studentId: 101, studentName: "Arjun Kumar", studentRollNo: "IPA2023-01", status: "PRESENT" as const },
      { studentId: 102, studentName: "Rohan Sharma", studentRollNo: "IPA2023-02", status: "PRESENT" as const },
      { studentId: 103, studentName: "Priya Dharshini", studentRollNo: "IPA2023-03", status: "PRESENT" as const },
    ];

    await ClassSession.bulkCreate([
      {
        franchiseId,
        batchName: "Batch A – Level 4",
        subject: "Abacus Level 4",
        dayOfWeek: "Mon",
        date: "2026-09-01",
        startTime: "17:00",
        endTime: "18:00",
        roomNo: "Room 102",
        instructorName: "Mrs. S. Meenakshi",
        isAttendanceMarked: true,
        roster: defaultRoster1,
      },
      {
        franchiseId,
        batchName: "Batch B – Mental Math",
        subject: "Mental Speed Drills",
        dayOfWeek: "Mon",
        date: "2026-09-01",
        startTime: "18:15",
        endTime: "19:15",
        roomNo: "Lab B",
        instructorName: "Mr. Rajesh K",
        isAttendanceMarked: false,
        roster: defaultRoster2,
      },
      {
        franchiseId,
        batchName: "Batch A – Level 4",
        subject: "Abacus Speed Test & Practice",
        dayOfWeek: "Wed",
        date: "2026-09-03",
        startTime: "17:00",
        endTime: "18:00",
        roomNo: "Room 102",
        instructorName: "Mrs. S. Meenakshi",
        isAttendanceMarked: false,
        roster: defaultRoster3,
      },
    ]);
  }

  async listForStudent(
    franchiseId: string,
    studentId: number,
    rollNo?: string | null,
  ): Promise<ClassSession[]> {
    await this.ensureTableExists();
    const sessions = await ClassSession.findAll({
      where: { franchiseId },
      order: [
        ["date", "ASC"],
        ["startTime", "ASC"],
      ],
    });

    let memberships: LearningBatchStudent[] = [];
    try {
      memberships = await LearningBatchStudent.findAll({ where: { studentId } });
    } catch {
      memberships = [];
    }

    const batchIds = new Set(memberships.map((row) => row.batchId));

    return sessions.filter((session) => {
      if (session.batchId != null && batchIds.has(session.batchId)) {
        return true;
      }
      const roster = session.roster ?? [];
      return roster.some((row) => {
        if (row.studentId === studentId) return true;
        if (rollNo && row.studentRollNo && row.studentRollNo === rollNo) {
          return true;
        }
        return false;
      });
    });
  }

  async listForInstructor(
    franchiseId: string,
    options: {
      instructorName?: string | null;
      assignedBatchIds?: number[];
      assignedBatchNames?: string[];
      day?: string;
    },
  ): Promise<ClassSession[]> {
    const sessions = await this.list(franchiseId, options.day);
    return sessions.filter((session) =>
      this.isVisibleToInstructor(session, options),
    );
  }

  isVisibleToInstructor(
    session: ClassSession,
    options: {
      instructorName?: string | null;
      assignedBatchIds?: number[];
      assignedBatchNames?: string[];
    },
  ): boolean {
    const batchIds = new Set(
      (options.assignedBatchIds ?? []).map((id) => Number(id)),
    );
    const batchNames = new Set(
      (options.assignedBatchNames ?? [])
        .map((name) => name.trim().toLowerCase())
        .filter((name) => name.length > 0),
    );
    if (session.batchId != null && batchIds.has(Number(session.batchId))) {
      return true;
    }
    const sessionBatchName = session.batchName?.trim().toLowerCase() ?? "";
    if (sessionBatchName && batchNames.has(sessionBatchName)) {
      return true;
    }
    if (session.batchId != null || sessionBatchName) {
      return false;
    }
    const name = options.instructorName?.trim().toLowerCase() ?? "";
    if (!name) return false;
    return session.instructorName?.trim().toLowerCase() === name;
  }

  assertInstructorAccess(
    session: ClassSession,
    options: {
      instructorName?: string | null;
      assignedBatchIds?: number[];
      assignedBatchNames?: string[];
    },
  ) {
    if (!this.isVisibleToInstructor(session, options)) {
      throw new ForbiddenException("This class is not assigned to you");
    }
  }

  async list(franchiseId: string, day?: string): Promise<ClassSession[]> {
    await this.seedDefaultSessionsIfEmpty(franchiseId);

    const where: any = { franchiseId };
    if (day && day !== "All") {
      where.dayOfWeek = day;
    }

    return ClassSession.findAll({
      where,
      order: [
        ["date", "ASC"],
        ["startTime", "ASC"],
      ],
    });
  }

  async getById(franchiseId: string, id: number): Promise<ClassSession> {
    await this.ensureTableExists();
    const session = await ClassSession.findOne({ where: { id, franchiseId } });
    if (!session) {
      throw new NotFoundException(`Class session #${id} not found`);
    }
    return session;
  }

  async create(
    franchiseId: string,
    dto: CreateClassSessionDto,
    userId: number,
  ): Promise<ClassSession> {
    await this.ensureTableExists();
    return ClassSession.create({
      franchiseId,
      batchId: dto.batchId ?? null,
      batchName: dto.batchName,
      subject: dto.subject,
      dayOfWeek: dto.dayOfWeek,
      date: dto.date,
      startTime: dto.startTime,
      endTime: dto.endTime,
      roomNo: dto.roomNo,
      instructorName: dto.instructorName,
      isAttendanceMarked: false,
      roster: dto.roster && dto.roster.length > 0 ? dto.roster : [],
      createdBy: userId,
    });
  }

  async update(
    franchiseId: string,
    id: number,
    dto: UpdateClassSessionDto,
    userId: number,
  ): Promise<ClassSession> {
    const session = await this.getById(franchiseId, id);

    if (dto.batchId !== undefined) session.batchId = dto.batchId;
    if (dto.batchName !== undefined) session.batchName = dto.batchName;
    if (dto.subject !== undefined) session.subject = dto.subject;
    if (dto.dayOfWeek !== undefined) session.dayOfWeek = dto.dayOfWeek;
    if (dto.date !== undefined) session.date = dto.date;
    if (dto.startTime !== undefined) session.startTime = dto.startTime;
    if (dto.endTime !== undefined) session.endTime = dto.endTime;
    if (dto.roomNo !== undefined) session.roomNo = dto.roomNo;
    if (dto.instructorName !== undefined) session.instructorName = dto.instructorName;
    if (dto.isAttendanceMarked !== undefined) session.isAttendanceMarked = dto.isAttendanceMarked;
    if (dto.roster !== undefined) session.roster = dto.roster;
    session.updatedBy = userId;

    await session.save();
    return session;
  }

  async saveAttendance(
    franchiseId: string,
    id: number,
    roster: SessionAttendanceRosterDto[],
  ): Promise<ClassSession> {
    const session = await this.getById(franchiseId, id);
    session.roster = roster;
    session.isAttendanceMarked = true;
    await session.save();
    for (const row of roster ?? []) {
      const studentId = Number(row.studentId ?? 0);
      if (!studentId) continue;
      const status = String(row.status || "PRESENT").toUpperCase();
      void this.alerts.notifyStudent({
        studentId,
        type: NotificationType.STUDENT_ATTENDANCE,
        title: "Attendance marked",
        body: `${session.subject} on ${session.date}: marked ${status}.`,
        metadata: { route: "attendance", sessionId: session.id, status },
      });
    }
    return session;
  }

  async remove(franchiseId: string, id: number): Promise<{ success: boolean }> {
    const session = await this.getById(franchiseId, id);
    await session.destroy();
    return { success: true };
  }
}
