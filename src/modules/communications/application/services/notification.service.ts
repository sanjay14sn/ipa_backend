import { Injectable, Logger } from "@nestjs/common";
import { SendNotificationDto } from "../dto/send-notification.dto";
import { NotificationRepository } from "../../infrastructure/repositories/notification.repository";
import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { NotificationMapper } from "../../infrastructure/mappers/notification.mapper";
import { NotificationNotFoundError } from "../../communications.errors";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { NotificationStreamService } from "./notification-stream.service";
import { assertPositiveNotificationId } from "../../domain/validators/notification.validator";
import { AdminRepository } from "../../../platform-admin/infrastructure/repositories/admin.repository";
import { sendPushNotification } from "../../../../infrastructure/push/firebase-push";
import { PushTokenService } from "./push-token.service";

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly repo: NotificationRepository,
    private readonly stream: NotificationStreamService,
    private readonly adminRepo: AdminRepository,
    private readonly pushTokens: PushTokenService,
  ) {}

  async send(dto: SendNotificationDto) {
    // Title/body and the recipient-aware action (audit F10) are built by
    // NotificationDispatchService from the domain notification catalog — the
    // action arrives pre-merged into dto.metadata. This is a plain persist +
    // stream write; the generic fallback covers callers outside the funnel.
    const metadata = dto.metadata ?? {};
    const title = dto.title ?? "Notification";
    const body = dto.body ?? "There is a new update in your account.";
    let row: Awaited<ReturnType<NotificationRepository["create"]>>;
    try {
      row = await this.repo.create({
        recipientId: dto.recipientId,
        recipientType: dto.recipientType,
        type: dto.type,
        title,
        body,
        metadata: Object.keys(metadata).length ? metadata : null,
      });
    } catch (err) {
      this.logger.error("Failed to persist notification", err);
      throw err;
    }
    try {
      this.stream.emitToUser(dto.recipientId, dto.recipientType, {
        id: row.id,
        recipientId: dto.recipientId,
        recipientType: dto.recipientType,
        type: dto.type,
        title,
        body,
        metadata: Object.keys(metadata).length ? metadata : null,
        isRead: row.isRead ?? false,
        createdAt: row.createdAt,
      });
    } catch (err) {
      // Stream errors must not undo a successfully persisted notification
      this.logger.error("Failed to emit notification to stream", err);
    }
    await this.pushToDevice(
      String(dto.recipientType),
      dto.recipientId,
      dto.metadata,
      title,
      body,
      String(dto.type),
    );
    return row;
  }

  async sendToAllAdmins(
    payload: Omit<SendNotificationDto, "recipientId" | "recipientType">,
  ): Promise<void> {
    const adminIds = await this.adminRepo.findActiveAdminIds();
    await Promise.all(
      adminIds.map((id) =>
        this.send({
          ...payload,
          recipientId: id,
          recipientType: NotificationRecipientType.admin,
        }).catch((err) =>
          this.logger.error(`Failed to notify admin ${id}`, err),
        ),
      ),
    );
  }

  private async pushToDevice(
    recipientType: string,
    recipientId: number,
    metadata: Record<string, unknown> | undefined,
    title: string,
    body: string,
    type = "notification",
  ) {
    const tokens = new Set<string>();
    const explicit = metadata?.fcmToken;
    if (typeof explicit === "string" && explicit.trim().length > 0) {
      tokens.add(explicit.trim());
    }
    try {
      for (const token of await this.pushTokens.tokensFor(
        recipientType,
        recipientId,
      )) {
        tokens.add(token);
      }
    } catch (err) {
      this.logger.error("Failed to load device push tokens", err);
    }
    await Promise.all(
      [...tokens].map((token) =>
        sendPushNotification({
          token,
          title,
          body,
          data: {
            type,
            route: String(metadata?.route ?? "notifications"),
          },
        }).catch((err) =>
          this.logger.error("Failed to send push notification", err),
        ),
      ),
    );
  }

  async listForRecipient(
    recipientId: number,
    recipientType: NotificationRecipientType,
    query: ListQueryDto = {},
  ) {
    return this.repo.listForRecipient(recipientId, recipientType, query);
  }

  async unreadCount(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ) {
    return this.repo.countUnread(recipientId, recipientType);
  }

  async markRead(id: number, recipientId: number) {
    assertPositiveNotificationId(id);
    try {
      // WhereOptions<Notification> is structurally compatible with this plain object
      const row = await this.repo.findOne({ id, recipientId } as any);
      if (!row) throw new NotificationNotFoundError();
      const entity = NotificationMapper.toDomain(row);
      entity.assertOwnedBy(recipientId);
      const next = entity.markRead();
      await this.repo.update(
        { id, recipientId } as any, // WhereOptions<Notification> is structurally compatible with this plain object
        NotificationMapper.readPatch(next),
      );
    } catch (err) {
      this.logger.error(`Failed to mark notification ${id} as read`, err);
      throw err;
    }
  }

  async markAllRead(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ) {
    await this.repo.markAllReadForRecipient(recipientId, recipientType);
  }

  async deleteForRecipient(id: number, recipientId: number) {
    assertPositiveNotificationId(id);
    try {
      const n = await this.repo.findOne({ id, recipientId } as any); // WhereOptions<Notification> is structurally compatible with this plain object
      if (!n) throw new NotificationNotFoundError();
      NotificationMapper.toDomain(n).assertOwnedBy(recipientId);
      await this.repo.destroy({ id, recipientId } as any); // WhereOptions<Notification> is structurally compatible with this plain object
    } catch (err) {
      this.logger.error(`Failed to delete notification ${id}`, err);
      throw err;
    }
  }
}
