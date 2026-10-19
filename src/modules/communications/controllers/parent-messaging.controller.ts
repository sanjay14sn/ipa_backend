import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  ParseIntPipe,
  Query,
} from "@nestjs/common";
import { ParentMessage } from "../infrastructure/persistence/parent-message.model";
import { NotificationType } from "../domain/notification-types";
import { StudentAlertService } from "../application/services/student-alert.service";

@Controller("communications/messages")
export class ParentMessagingController {
  constructor(private readonly alerts: StudentAlertService) {}

  @Get("parent/:studentId")
  async getParentMessages(
    @Param("studentId", ParseIntPipe) studentId: number,
    @Query("recipientType") recipientType?: string,
  ) {
    const where: any = { studentId };
    if (recipientType) {
      where.recipientType = recipientType;
    }
    const messages = await ParentMessage.findAll({
      where,
      order: [["createdAt", "ASC"]],
    });
    return messages;
  }

  @Get("franchise/:franchiseId")
  async getFranchiseMessages(
    @Param("franchiseId") franchiseId: string,
  ) {
    const messages = await ParentMessage.findAll({
      where: { franchiseId },
      order: [["createdAt", "ASC"]],
    });

    // Group into parent/student threads
    const threadsMap = new Map<number, any>();
    for (const m of messages) {
      const sId = m.studentId;
      if (!threadsMap.has(sId)) {
        threadsMap.set(sId, {
          studentId: sId,
          parentName: m.parentName,
          studentName: m.studentName,
          parentRollNo: m.parentRollNo,
          franchiseId: m.franchiseId,
          lastMessage: m.content,
          lastMessageAt: m.createdAt,
          unreadCount: 0,
          messages: [],
        });
      }
      const thread = threadsMap.get(sId)!;
      thread.lastMessage = m.content;
      thread.lastMessageAt = m.createdAt;
      if (!m.isRead && m.senderRole === "parent") {
        thread.unreadCount++;
      }
      thread.messages.push(m);
    }

    const threads = Array.from(threadsMap.values());
    return threads;
  }

  @Post()
  async sendMessage(
    @Body()
    body: {
      studentId: number;
      parentName: string;
      studentName: string;
      parentRollNo: string;
      franchiseId: string;
      recipientType?: string;
      senderRole: string;
      content: string;
    },
  ) {
    const msg = await ParentMessage.create({
      studentId: Number(body.studentId || 1),
      parentName: body.parentName || "Parent",
      studentName: body.studentName || "Student",
      parentRollNo: body.parentRollNo || "",
      franchiseId: String(body.franchiseId || ""),
      recipientType: body.recipientType || "franchise",
      senderRole: body.senderRole || "parent",
      content: body.content,
      isRead: false,
    });
    const sender = String(body.senderRole || "parent");
    if (sender !== "parent" && msg.studentId) {
      void this.alerts.notifyStudent({
        studentId: msg.studentId,
        type: NotificationType.STUDENT_CHAT,
        title: "New message from your centre",
        body:
          String(body.content || "").length > 80
            ? `${String(body.content).slice(0, 77)}...`
            : String(body.content || ""),
        metadata: { route: "messages" },
      });
    }
    return msg;
  }

  @Delete(":id")
  async deleteMessage(@Param("id", ParseIntPipe) id: number) {
    await ParentMessage.destroy({ where: { id } });
    return { id, deleted: true };
  }

  @Delete("student/:studentId")
  async clearStudentChat(@Param("studentId", ParseIntPipe) studentId: number) {
    await ParentMessage.destroy({ where: { studentId } });
    return { studentId, cleared: true };
  }
}
