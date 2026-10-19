import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { Injectable, Logger } from "@nestjs/common";
import { ParentMessage } from "./persistence/parent-message.model";
import { StudentAlertService } from "../application/services/student-alert.service";
import { NotificationType } from "../domain/notification-types";

@WebSocketGateway({
  cors: {
    origin: "*",
  },
  namespace: "/messaging",
})
@Injectable()
export class MessagingGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(MessagingGateway.name);

  constructor(private readonly alerts: StudentAlertService) {}

  publish(message: { toJSON: () => object }) {
    if (!this.server) return;
    const messageJson = message.toJSON() as Record<string, unknown>;
    const franchiseId = String(messageJson.franchiseId ?? "");
    const studentId = Number(messageJson.studentId);
    const recipientType = String(messageJson.recipientType ?? "franchise");
    const senderRole = String(messageJson.senderRole ?? "");
    const franchiseRoom = `franchise:${franchiseId}`;
    const parentRoom = `parent:${studentId}`;
    const teacherRoom = `teacher-franchise:${franchiseId}`;

    if (senderRole === "parent") {
      this.server.to(franchiseRoom).emit("new_parent_message", messageJson);
      if (recipientType !== "franchise") {
        this.server.to(teacherRoom).emit("new_parent_message", messageJson);
      }
      return;
    }

    this.server.to(parentRoom).emit("new_franchise_reply", messageJson);
    if (senderRole === "teacher" || recipientType === "teacher") {
      this.server.to(teacherRoom).emit("new_teacher_reply", messageJson);
    } else {
      this.server.to(franchiseRoom).emit("new_franchise_reply", messageJson);
    }
  }

  private notifyParentOfReply(studentId: number, title: string, content: string) {
    const text = content.trim();
    void this.alerts.notifyStudent({
      studentId: Number(studentId),
      type: NotificationType.STUDENT_CHAT,
      title,
      body: text.length > 80 ? `${text.slice(0, 77)}...` : text,
      metadata: { route: "messages" },
    });
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage("join_franchise_room")
  handleJoinFranchise(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { franchiseId: string },
  ) {
    const room = `franchise:${data?.franchiseId ?? "default"}`;
    client.join(room);
    this.logger.log(`Socket ${client.id} joined ${room}`);
    return { event: "joined", room };
  }

  @SubscribeMessage("join_parent_room")
  handleJoinParent(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { studentId: number },
  ) {
    const room = `parent:${data?.studentId ?? 1}`;
    client.join(room);
    this.logger.log(`Socket ${client.id} joined ${room}`);
    return { event: "joined", room };
  }

  @SubscribeMessage("join_teacher_room")
  handleJoinTeacher(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { franchiseId: string },
  ) {
    const room = `teacher-franchise:${data?.franchiseId ?? "default"}`;
    client.join(room);
    this.logger.log(`Socket ${client.id} joined ${room}`);
    return { event: "joined", room };
  }

  @SubscribeMessage("parent_message")
  async handleParentMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      studentId: number;
      parentName: string;
      studentName: string;
      parentRollNo: string;
      franchiseId: string;
      recipientType?: string;
      content: string;
    },
  ) {
    try {
      const recipientType = payload.recipientType || "franchise";
      const message = await ParentMessage.create({
        studentId: Number(payload.studentId || 1),
        parentName: payload.parentName || "Parent",
        studentName: payload.studentName || "Student",
        parentRollNo: payload.parentRollNo || "",
        franchiseId: String(payload.franchiseId || ""),
        recipientType,
        senderRole: "parent",
        content: payload.content,
        isRead: false,
      });

      this.publish(message);

      return { status: "ok", message: message.toJSON() };
    } catch (err: any) {
      this.logger.error("Error saving parent message", err);
      return { status: "error", message: err.message };
    }
  }

  @SubscribeMessage("franchise_reply")
  async handleFranchiseReply(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      studentId: number;
      parentName: string;
      studentName: string;
      parentRollNo: string;
      franchiseId: string;
      content: string;
    },
  ) {
    try {
      const message = await ParentMessage.create({
        studentId: Number(payload.studentId || 1),
        parentName: payload.parentName || "Parent",
        studentName: payload.studentName || "Student",
        parentRollNo: payload.parentRollNo || "",
        franchiseId: String(payload.franchiseId || ""),
        recipientType: "franchise",
        senderRole: "franchisee",
        content: payload.content,
        isRead: false,
      });

      this.notifyParentOfReply(
        message.studentId,
        "New message from your centre",
        payload.content || "",
      );
      this.publish(message);

      return { status: "ok", message: message.toJSON() };
    } catch (err: any) {
      this.logger.error("Error saving franchise reply", err);
      return { status: "error", message: err.message };
    }
  }

  @SubscribeMessage("teacher_reply")
  async handleTeacherReply(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      studentId: number;
      parentName: string;
      studentName: string;
      parentRollNo: string;
      franchiseId: string;
      content: string;
    },
  ) {
    try {
      const message = await ParentMessage.create({
        studentId: Number(payload.studentId || 1),
        parentName: payload.parentName || "Parent",
        studentName: payload.studentName || "Student",
        parentRollNo: payload.parentRollNo || "",
        franchiseId: String(payload.franchiseId || ""),
        recipientType: "teacher",
        senderRole: "teacher",
        content: payload.content,
        isRead: false,
      });

      this.notifyParentOfReply(
        message.studentId,
        "New message from your teacher",
        payload.content || "",
      );
      this.publish(message);

      return { status: "ok", message: message.toJSON() };
    } catch (err: any) {
      this.logger.error("Error saving teacher reply", err);
      return { status: "error", message: err.message };
    }
  }
}
