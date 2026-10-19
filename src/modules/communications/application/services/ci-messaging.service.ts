import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Op } from "@sequelize/core";
import { ParentMessage } from "../../infrastructure/persistence/parent-message.model";
import { LearningStudentBatch } from "../../../learning-management/infrastructure/persistence/learning-student-batch.model";
import { LearningBatchStudent } from "../../../learning-management/infrastructure/persistence/learning-batch-student.model";
import { Student } from "@students/infrastructure/persistence/student.model";
import { NotificationType } from "../../domain/notification-types";
import { StudentAlertService } from "./student-alert.service";

type AssignedStudent = {
  studentId: number;
  studentName: string;
  parentName: string;
  parentRollNo: string;
  batchName: string;
};

@Injectable()
export class CiMessagingService {
  constructor(private readonly alerts: StudentAlertService) {}

  teacherRecipientFilter(instructorId: number) {
    return {
      [Op.or]: [
        { recipientType: "teacher" },
        { recipientType: `ci:${instructorId}` },
        { recipientType: { [Op.like]: "teacher_%" } },
      ],
    };
  }

  async assignedStudents(
    franchiseId: string,
    instructorId: number,
  ): Promise<AssignedStudent[]> {
    const batches = await LearningStudentBatch.findAll({
      where: {
        franchiseId,
        coordinatorInstructorId: instructorId,
        isActive: true,
      },
      attributes: ["id", "name"],
    });
    if (batches.length === 0) return [];

    const batchIds = batches.map((batch) => batch.id);
    const members = await LearningBatchStudent.findAll({
      where: { batchId: batchIds },
      attributes: ["batchId", "studentId"],
    });
    if (members.length === 0) return [];

    const batchNameById = new Map(
      batches.map((batch) => [batch.id, batch.name]),
    );
    const studentIds = [...new Set(members.map((row) => Number(row.studentId)))];
    const students = await Student.findAll({
      where: { id: studentIds, franchiseId },
      attributes: ["id", "name", "rollNo", "fatherName", "motherName"],
    });
    const studentById = new Map(students.map((row) => [Number(row.id), row]));
    const seen = new Set<number>();
    const out: AssignedStudent[] = [];
    for (const member of members) {
      const studentId = Number(member.studentId);
      if (seen.has(studentId)) continue;
      const student = studentById.get(studentId);
      if (!student) continue;
      seen.add(studentId);
      const studentName = student.name?.toString() || "Student";
      const parentName =
        student.fatherName?.trim() ||
        student.motherName?.trim() ||
        `Parent of ${studentName}`;
      out.push({
        studentId,
        studentName,
        parentName,
        parentRollNo: student.rollNo?.toString() || "",
        batchName: batchNameById.get(Number(member.batchId)) || "",
      });
    }
    return out;
  }

  async listThreads(franchiseId: string, instructorId: number) {
    const students = await this.assignedStudents(franchiseId, instructorId);
    if (students.length === 0) return [];

    const studentIds = students.map((row) => row.studentId);
    const messages = await ParentMessage.findAll({
      where: {
        franchiseId,
        studentId: studentIds,
        ...this.teacherRecipientFilter(instructorId),
      },
      order: [["createdAt", "ASC"]],
    });

    const lastByStudent = new Map<
      number,
      { lastMessage: string; lastMessageAt: Date; unreadCount: number }
    >();
    for (const message of messages) {
      const studentId = Number(message.studentId);
      const prev = lastByStudent.get(studentId);
      const unreadBump =
        !message.isRead && message.senderRole === "parent" ? 1 : 0;
      lastByStudent.set(studentId, {
        lastMessage: message.content,
        lastMessageAt: message.createdAt,
        unreadCount: (prev?.unreadCount ?? 0) + unreadBump,
      });
    }

    return students
      .map((student) => {
        const last = lastByStudent.get(student.studentId);
        return {
          studentId: student.studentId,
          parentName: student.parentName,
          studentName: student.studentName,
          parentRollNo: student.parentRollNo,
          batchName: student.batchName,
          franchiseId,
          lastMessage: last?.lastMessage ?? "",
          lastMessageAt: last?.lastMessageAt ?? null,
          unreadCount: last?.unreadCount ?? 0,
          hasMessages: Boolean(last),
        };
      })
      .sort((a, b) => {
        const aTime = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
        const bTime = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
        if (bTime !== aTime) return bTime - aTime;
        return a.studentName.localeCompare(b.studentName);
      });
  }

  async listMessages(
    franchiseId: string,
    instructorId: number,
    studentId: number,
  ) {
    await this.assertAssigned(franchiseId, instructorId, studentId);
    return ParentMessage.findAll({
      where: {
        franchiseId,
        studentId,
        ...this.teacherRecipientFilter(instructorId),
      },
      order: [["createdAt", "ASC"]],
    });
  }

  async sendMessage(
    franchiseId: string,
    instructorId: number,
    body: {
      studentId: number;
      content: string;
      parentName?: string;
      studentName?: string;
      parentRollNo?: string;
    },
  ) {
    const content = body.content?.trim();
    if (!content) {
      throw new BadRequestException("Message cannot be empty");
    }
    const assigned = await this.assertAssigned(
      franchiseId,
      instructorId,
      Number(body.studentId),
    );
    const message = await ParentMessage.create({
      studentId: assigned.studentId,
      parentName: body.parentName?.trim() || assigned.parentName,
      studentName: body.studentName?.trim() || assigned.studentName,
      parentRollNo: body.parentRollNo?.trim() || assigned.parentRollNo,
      franchiseId,
      recipientType: "teacher",
      senderRole: "teacher",
      content,
      isRead: false,
    });
    void this.alerts.notifyStudent({
      studentId: assigned.studentId,
      type: NotificationType.STUDENT_CHAT,
      title: "New message from teacher",
      body: content.length > 80 ? `${content.slice(0, 77)}...` : content,
      metadata: { route: "messages" },
    });
    return message;
  }

  async markRead(franchiseId: string, instructorId: number, studentId: number) {
    await this.assertAssigned(franchiseId, instructorId, studentId);
    const messages = await ParentMessage.findAll({
      where: {
        franchiseId,
        studentId,
        isRead: false,
        senderRole: "parent",
        ...this.teacherRecipientFilter(instructorId),
      },
      attributes: ["id"],
    });
    const ids = messages.map((message) => message.id);
    if (ids.length > 0) {
      await ParentMessage.update({ isRead: true }, { where: { id: ids } });
    }
    return { updated: ids.length };
  }

  private async assertAssigned(
    franchiseId: string,
    instructorId: number,
    studentId: number,
  ): Promise<AssignedStudent> {
    const students = await this.assignedStudents(franchiseId, instructorId);
    const match = students.find((row) => row.studentId === Number(studentId));
    if (!match) {
      throw new NotFoundException("Student is not in your assigned batches");
    }
    return match;
  }
}
