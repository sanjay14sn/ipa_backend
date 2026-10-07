import { Body, Controller, Get, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { StudentJwtGuard } from "@infra/auth/student-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { StudentJwtPayload } from "@infra/auth/auth.types";
import { StudentMessagingService } from "../application/services/student-messaging.service";

@Controller("communications/messages/student")
@UseGuards(StudentJwtGuard)
export class StudentMessagingController {
  constructor(private readonly chats: StudentMessagingService) {}

  @Get("threads")
  listThreads(@CurrentUser() user: StudentJwtPayload) {
    return this.chats.listThreads(Number(user.sub), String(user.franchiseId));
  }

  @Get("unread-count")
  unreadCount(@CurrentUser() user: StudentJwtPayload) {
    return this.chats.unreadCount(Number(user.sub), String(user.franchiseId));
  }

  @Get()
  listMessages(
    @CurrentUser() user: StudentJwtPayload,
    @Query("recipientType") recipientType?: string,
  ) {
    return this.chats.listMessages(
      Number(user.sub),
      String(user.franchiseId),
      recipientType || "franchise",
    );
  }

  @Post()
  sendMessage(
    @CurrentUser() user: StudentJwtPayload,
    @Body() body: { recipientType?: string; content: string },
  ) {
    return this.chats.sendMessage(
      Number(user.sub),
      String(user.franchiseId),
      body,
    );
  }

  @Patch("read")
  markRead(
    @CurrentUser() user: StudentJwtPayload,
    @Body() body: { recipientType?: string },
  ) {
    return this.chats.markRead(
      Number(user.sub),
      String(user.franchiseId),
      body.recipientType || "franchise",
    );
  }
}
