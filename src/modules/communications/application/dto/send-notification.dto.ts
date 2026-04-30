import { NotificationRecipientType } from '@shared/enums/domain.enums';

export interface SendNotificationDto {
  recipientId: number;
  recipientType: NotificationRecipientType;
  type: string;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}
