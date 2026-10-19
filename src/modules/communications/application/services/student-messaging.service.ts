import { BadRequestException, Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { ParentMessage } from "../../infrastructure/persistence/parent-message.model";
import { LearningStudentBatch } from "../../../learning-management/infrastructure/persistence/learning-student-batch.model";
import { LearningBatchStudent } from "../../../learning-management/infrastructure/persistence/learning-batch-student.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import { Student } from "@students/infrastructure/persistence/student.model";
import { NotificationType } from "../../domain/notification-types";
import { StudentAlertService } from "./student-alert.service";
import { MessagingGateway } from "../../infrastructure/messaging.gateway";

type AssignedTeacher = {
  id: number;
  name: string;
  batchName: string;
};

@Injectable()
export class StudentMessagingService {
  constructor(
    private readonly alerts: StudentAlertService,
    private readonly messaging: MessagingGateway,
  ) {}

  isTeacherRecipient(type: string) {
    return (
      type === "teacher" ||
      type.startsWith("teacher_") ||
      type.startsWith("ci:")
    );
  }

  threadKey(recipientType: string) {
    return this.isTeacherRecipient(recipientType) ? "teacher" : "franchise";
  }

  async assignedTeacher(studentId: number): Promise<AssignedTeacher | null> {
    const membership = await LearningBatchStudent.findOne({
      where: { studentId },
      attributes: ["batchId"],
      order: [["id", "DESC"]],
    });
    if (!membership) return null;
    const batch = await LearningStudentBatch.findByPk(membership.batchId, {
      attributes: ["id", "name", "coordinatorInstructorId", "isActive"],
    });
    if (!batch?.coordinatorInstructorId || batch.isActive === false) return null;
    const instructor = await CourseInstructor.findByPk(
      batch.coordinatorInstructorId,
      { attributes: ["id", "name"] },
    );
    if (!instructor) return null;
    return {
      id: Number(instructor.id),
      name: instructor.name?.toString() || "Course Instructor",
      batchName: batch.name?.toString() || "",
    };
  }

  async listThreads(studentId: number, franchiseId: string) {
    const [messages, teacher, student] = await Promise.all([
      ParentMessage.findAll({
        where: { studentId, franchiseId },
        order: [["createdAt", "ASC"]],
      }),
      this.assignedTeacher(studentId),
      Student.findByPk(studentId, {
        attributes: ["id", "name", "rollNo", "fatherName", "motherName"],
      }),
    ]);

    const buckets = new Map<
      string,
      { lastMessage: string; lastMessageAt: Date | null; unreadCount: number }
    >();
    buckets.set("franchise", {
      lastMessage: "",
      lastMessageAt: null,
      unreadCount: 0,
    });
    if (teacher) {
      buckets.set("teacher", {
        lastMessage: "",
        lastMessageAt: null,
        unreadCount: 0,
      });
    }

    for (const message of messages) {
      const key = this.threadKey(message.recipientType);
      if (!buckets.has(key)) continue;
      const bucket = buckets.get(key)!;
      bucket.lastMessage = message.content;
      bucket.lastMessageAt = message.createdAt;
      if (!message.isRead && message.senderRole !== "parent") {
        bucket.unreadCount += 1;
      }
    }

    const studentName = student?.name?.toString() || "Student";
    const parentName =
      student?.fatherName?.trim() ||
      student?.motherName?.trim() ||
      `Parent of ${studentName}`;

    const threads = [
      {
        id: "franchise",
        recipientType: "franchise",
        name: "Franchise Support",
        role: "Centre administration",
        subtitle: "Fees, schedule and centre help",
        lastMessage: buckets.get("franchise")?.lastMessage ?? "",
        lastMessageAt: buckets.get("franchise")?.lastMessageAt ?? null,
        unreadCount: buckets.get("franchise")?.unreadCount ?? 0,
        studentId,
        studentName,
        parentName,
        parentRollNo: student?.rollNo?.toString() || "",
        franchiseId,
      },
    ];
    if (teacher) {
      threads.push({
        id: "teacher",
        recipientType: "teacher",
        name: teacher.name,
        role: "Course Instructor",
        subtitle: teacher.batchName
          ? `${teacher.batchName} · ${studentName}`
          : studentName,
        lastMessage: buckets.get("teacher")?.lastMessage ?? "",
        lastMessageAt: buckets.get("teacher")?.lastMessageAt ?? null,
        unreadCount: buckets.get("teacher")?.unreadCount ?? 0,
        studentId,
        studentName,
        parentName,
        parentRollNo: student?.rollNo?.toString() || "",
        franchiseId,
      });
    }

    return threads.sort((a, b) => {
      const aTime = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const bTime = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.name.localeCompare(b.name);
    });
  }

  async unreadCount(studentId: number, franchiseId: string) {
    const threads = await this.listThreads(studentId, franchiseId);
    return {
      unreadCount: threads.reduce((sum, thread) => sum + thread.unreadCount, 0),
    };
  }

  async listMessages(
    studentId: number,
    franchiseId: string,
    recipientType: string,
  ) {
    const key = this.threadKey(recipientType || "franchise");
    const messages = await ParentMessage.findAll({
      where: { studentId, franchiseId },
      order: [["createdAt", "ASC"]],
    });
    return messages.filter((message) => this.threadKey(message.recipientType) === key);
  }

  async sendMessage(
    studentId: number,
    franchiseId: string,
    body: { recipientType?: string; content: string },
  ) {
    const content = body.content?.trim();
    if (!content) throw new BadRequestException("Message cannot be empty");
    const recipientType = this.threadKey(body.recipientType || "franchise");
    if (recipientType === "teacher") {
      const teacher = await this.assignedTeacher(studentId);
      if (!teacher) {
        throw new BadRequestException("No course instructor is assigned yet");
      }
    }
    const student = await Student.findByPk(studentId, {
      attributes: ["id", "name", "rollNo", "fatherName", "motherName"],
    });
    const studentName = student?.name?.toString() || "Student";
    const message = await ParentMessage.create({
      studentId,
      parentName:
        student?.fatherName?.trim() ||
        student?.motherName?.trim() ||
        `Parent of ${studentName}`,
      studentName,
      parentRollNo: student?.rollNo?.toString() || "",
      franchiseId,
      recipientType,
      senderRole: "parent",
      content,
      isRead: false,
    });
    this.messaging.publish(message);
    if (recipientType === "teacher") {
      const teacher = await this.assignedTeacher(studentId);
      if (teacher) {
        void this.alerts.notifyInstructor({
          instructorId: teacher.id,
          type: NotificationType.STUDENT_CHAT,
          title: `Message from ${studentName}'s parent`,
          body: content.length > 80 ? `${content.slice(0, 77)}...` : content,
          metadata: { route: "chat", studentId },
        });
      }
    }
    return message;
  }

  async markRead(
    studentId: number,
    franchiseId: string,
    recipientType: string,
  ) {
    const key = this.threadKey(recipientType || "franchise");
    const messages = await ParentMessage.findAll({
      where: {
        studentId,
        franchiseId,
        isRead: false,
        senderRole: { [Op.ne]: "parent" },
      },
    });
    const ids = messages
      .filter((message) => this.threadKey(message.recipientType) === key)
      .map((message) => message.id);
    if (ids.length > 0) {
      await ParentMessage.update({ isRead: true }, { where: { id: ids } });
    }
    return { updated: ids.length };
  }
}
