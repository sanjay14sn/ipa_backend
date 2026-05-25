import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { NotificationType } from "../../domain/notification-types";

export interface SendNotificationDto {
  recipientId: number;
  recipientType: NotificationRecipientType;
  type: NotificationType | string;
  title?: string;
  body?: string;
  metadata?: Record<string, unknown>;
}
