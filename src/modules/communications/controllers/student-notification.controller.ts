import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  UseGuards,
} from "@nestjs/common";
import { StudentJwtGuard } from "@infra/auth/student-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { StudentJwtPayload } from "@infra/auth/auth.types";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { NotificationService } from "../application/services/notification.service";

@Controller("students/auth/notifications")
@UseGuards(StudentJwtGuard)
export class StudentNotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  list(
    @CurrentUser() user: StudentJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.notifications.listForRecipient(
      Number(user.sub),
      NotificationRecipientType.student,
      query,
    );
  }

  @Get("unread-count")
  unread(@CurrentUser() user: StudentJwtPayload) {
    return this.notifications.unreadCount(
      Number(user.sub),
      NotificationRecipientType.student,
    );
  }

  @Patch("read-all")
  readAll(@CurrentUser() user: StudentJwtPayload) {
    return this.notifications.markAllRead(
      Number(user.sub),
      NotificationRecipientType.student,
    );
  }

  @Patch(":id/read")
  read(
    @CurrentUser() user: StudentJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.markRead(id, Number(user.sub));
  }

  @Delete(":id")
  remove(
    @CurrentUser() user: StudentJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifications.deleteForRecipient(id, Number(user.sub));
  }
}
