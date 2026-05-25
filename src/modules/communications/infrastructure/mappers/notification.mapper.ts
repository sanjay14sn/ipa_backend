import { Notification } from "../persistence/notification.model";
import {
  NotificationEntity,
  NotificationProps,
} from "../../domain/entities/notification.entity";

export class NotificationMapper {
  static toDomain(model: Notification): NotificationEntity {
    const props: NotificationProps = {
      id: model.id,
      recipientId: model.recipientId,
      recipientType: model.recipientType,
      type: model.type,
      title: model.title,
      body: model.body,
      metadata: model.metadata ?? null,
      isRead: model.isRead,
      readAt: model.readAt ?? null,
    };
    return NotificationEntity.reconstitute(props);
  }

  static readPatch(entity: NotificationEntity): {
    isRead: boolean;
    readAt: Date | null;
  } {
    const p = entity.toProps();
    return { isRead: p.isRead, readAt: p.readAt };
  }
}
