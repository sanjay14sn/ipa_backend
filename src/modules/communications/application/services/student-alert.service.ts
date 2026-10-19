import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Op } from "@sequelize/core";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { NotificationType } from "../../domain/notification-types";
import { Notification } from "../../infrastructure/persistence/notification.model";
import { NotificationService } from "./notification.service";
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { StudentFeeConfiguration } from "../../../students/infrastructure/persistence/student-fee-configuration.model";
import { ClassSession } from "../../../learning-management/infrastructure/persistence/class-session.model";
import { Competition } from "../../../competitions/infrastructure/persistence/competition.model";
import { StudentCompetitionRegistration } from "../../../competitions/infrastructure/persistence/student-competition-registration.model";

function todayIsoIst(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

@Injectable()
export class StudentAlertService {
  private readonly logger = new Logger(StudentAlertService.name);

  constructor(private readonly notifications: NotificationService) {}

  async notifyStudent(input: {
    studentId: number;
    type: NotificationType | string;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
  }) {
    if (!input.studentId || input.studentId <= 0) return;
    try {
      await this.notifications.send({
        recipientId: input.studentId,
        recipientType: NotificationRecipientType.student,
        type: input.type,
        title: input.title,
        body: input.body,
        metadata: input.metadata,
      });
    } catch (error) {
      this.logger.error(
        `Failed to notify student ${input.studentId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async notifyInstructor(input: {
    instructorId: number;
    type: NotificationType | string;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
  }) {
    if (!input.instructorId || input.instructorId <= 0) return;
    try {
      await this.notifications.send({
        recipientId: input.instructorId,
        recipientType: NotificationRecipientType.courseInstructor,
        type: input.type,
        title: input.title,
        body: input.body,
        metadata: input.metadata,
      });
    } catch (error) {
      this.logger.error(
        `Failed to notify instructor ${input.instructorId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async alreadySentToday(
    recipientId: number,
    recipientType: NotificationRecipientType,
    type: string,
    extra?: Record<string, unknown>,
  ): Promise<boolean> {
    const today = todayIsoIst();
    const rows = await Notification.findAll({
      where: { recipientId, recipientType, type },
      order: [["createdAt", "DESC"]],
      limit: 8,
    });
    return rows.some((row) => {
      const created = row.createdAt
        ? new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(row.createdAt)
        : "";
      if (created !== today) return false;
      if (!extra) return true;
      const meta = row.metadata ?? {};
      return Object.entries(extra).every(([key, value]) => meta[key] === value);
    });
  }

  @Cron("0 0 8 * * *", { timeZone: "Asia/Kolkata" })
  async sendBirthdayAlerts() {
    const today = todayIsoIst();
    const mmdd = today.slice(5);
    const students = await Student.findAll({
      attributes: ["id", "name", "dateOfBirth"],
    });
    let sent = 0;
    for (const student of students) {
      const dob = String(student.dateOfBirth ?? "").slice(0, 10);
      if (dob.length < 10 || dob.slice(5) !== mmdd) continue;
      const already = await this.alreadySentToday(
        student.id,
        NotificationRecipientType.student,
        NotificationType.STUDENT_BIRTHDAY,
      );
      if (already) continue;
      await this.notifyStudent({
        studentId: student.id,
        type: NotificationType.STUDENT_BIRTHDAY,
        title: `Happy Birthday, ${student.name?.split(" ")[0] || "student"}!`,
        body: "The IPA family wishes you a wonderful year of learning and success.",
        metadata: { route: "home" },
      });
      sent += 1;
    }
    this.logger.log(`Birthday alerts sent: ${sent}`);
  }

  @Cron("0 0 7 * * *", { timeZone: "Asia/Kolkata" })
  async sendClassReminders() {
    const today = todayIsoIst();
    const sessions = await ClassSession.findAll({ where: { date: today } });
    let sent = 0;
    for (const session of sessions) {
      const roster = Array.isArray(session.roster) ? session.roster : [];
      const time = `${session.startTime ?? ""} – ${session.endTime ?? ""}`.trim();
      for (const row of roster) {
        const studentId = Number(row?.studentId ?? 0);
        if (!studentId) continue;
        const already = await this.alreadySentToday(
          studentId,
          NotificationRecipientType.student,
          NotificationType.STUDENT_CLASS_REMINDER,
          { sessionId: session.id },
        );
        if (already) continue;
        await this.notifyStudent({
          studentId,
          type: NotificationType.STUDENT_CLASS_REMINDER,
          title: "Class today",
          body: `${session.subject} · ${session.batchName} · ${time}`,
          metadata: { route: "schedule", sessionId: session.id },
        });
        sent += 1;
      }
    }
    this.logger.log(`Class reminders sent: ${sent}`);
  }

  @Cron("0 30 8 * * *", { timeZone: "Asia/Kolkata" })
  async sendFeeDueAlerts() {
    const today = todayIsoIst();
    const dues = await StudentFeeConfiguration.findAll({
      where: {
        nextDueDate: { [Op.ne]: null, [Op.lte]: today },
      },
      attributes: ["studentId", "nextDueDate", "nextDueAmount"],
    });
    let sent = 0;
    for (const due of dues) {
      const studentId = Number(due.studentId);
      const dueDate = String(due.nextDueDate ?? "").slice(0, 10);
      if (!studentId || !dueDate) continue;
      const already = await this.alreadySentToday(
        studentId,
        NotificationRecipientType.student,
        NotificationType.STUDENT_FEE_DUE,
        { dueDate },
      );
      if (already) continue;
      const amount =
        due.nextDueAmount != null ? `₹${due.nextDueAmount}` : "your fee";
      const overdue = dueDate < today;
      await this.notifyStudent({
        studentId,
        type: NotificationType.STUDENT_FEE_DUE,
        title: overdue ? "Fee overdue" : "Fee due today",
        body: overdue
          ? `${amount} was due on ${dueDate}. Please pay to avoid interruption.`
          : `${amount} is due today.`,
        metadata: { route: "fees", dueDate },
      });
      sent += 1;
    }
    this.logger.log(`Fee due alerts sent: ${sent}`);
  }

  @Cron("0 0 9 * * *", { timeZone: "Asia/Kolkata" })
  async sendCompetitionAlerts() {
    const today = todayIsoIst();
    const competitions = await Competition.findAll({
      where: { status: "ACTIVE" },
      attributes: ["id", "title", "competitionDate", "closingDate"],
    });
    let sent = 0;
    for (const competition of competitions) {
      const eventDate = String(
        competition.competitionDate ?? competition.closingDate ?? "",
      ).slice(0, 10);
      if (eventDate !== today) continue;
      const regs = await StudentCompetitionRegistration.findAll({
        where: { competitionId: competition.id },
        attributes: ["studentId"],
      });
      for (const reg of regs) {
        const studentId = Number(reg.studentId);
        if (!studentId) continue;
        const already = await this.alreadySentToday(
          studentId,
          NotificationRecipientType.student,
          NotificationType.STUDENT_COMPETITION,
          { competitionId: competition.id },
        );
        if (already) continue;
        await this.notifyStudent({
          studentId,
          type: NotificationType.STUDENT_COMPETITION,
          title: "Competition today",
          body: `${competition.title} is scheduled today. Best of luck!`,
          metadata: { route: "competitions", competitionId: competition.id },
        });
        sent += 1;
      }
    }
    this.logger.log(`Competition alerts sent: ${sent}`);
  }
}
