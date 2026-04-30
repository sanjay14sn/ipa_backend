import { Injectable } from '@nestjs/common';
import { SendNotificationDto } from '../dto/send-notification.dto';
import { NotificationRepository } from '../../infrastructure/repositories/notification.repository';
import { Notification } from '../../infrastructure/persistence/notification.model';
import { NotificationRecipientType } from '@shared/enums/domain.enums';
import { NotificationMapper } from '../../infrastructure/mappers/notification.mapper';
import { NotificationNotFoundError } from '../../communications.errors';
import { PaginationService } from '@shared/pagination/pagination.service';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { NotificationStreamService } from './notification-stream.service';

@Injectable()
export class NotificationService {
  constructor(
    private readonly repo: NotificationRepository,
    private readonly stream: NotificationStreamService,
    private readonly pagination: PaginationService,
  ) {}

  async send(dto: SendNotificationDto) {
    const row = await this.repo.create({
      recipientId: dto.recipientId,
      recipientType: dto.recipientType,
      type: dto.type,
      title: dto.title,
      body: dto.body,
      metadata: dto.metadata ?? null,
    } as any);
    this.stream.emitToUser(dto.recipientId, dto.recipientType, {
      id: row.id,
      recipientId: dto.recipientId,
      recipientType: dto.recipientType,
      type: dto.type,
      title: dto.title,
      body: dto.body,
      metadata: dto.metadata ?? null,
      isRead: row.isRead ?? false,
      createdAt: row.createdAt,
    });
    return row;
  }

  async listForRecipient(
    recipientId: number,
    recipientType: NotificationRecipientType,
    query: ListQueryDto = {},
  ) {
    const staticWhere: Record<string, unknown> = {
      recipientId,
      recipientType,
    };
    if (query.unreadOnly) staticWhere.isRead = false;
    return this.pagination.paginateWithQuery<Notification>(
      Notification,
      query,
      {
        staticWhere,
        searchFields: ['title', 'body'],
        defaultSortField: 'id',
      },
    );
  }

  async unreadCount(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ) {
    return this.repo.countUnread(recipientId, recipientType);
  }

  async markRead(id: number, recipientId: number) {
    const row = await this.repo.findOne({ id, recipientId } as any);
    if (!row) throw new NotificationNotFoundError();
    const entity = NotificationMapper.toDomain(row);
    entity.assertOwnedBy(recipientId);
    const next = entity.markRead();
    await this.repo.update(
      { id, recipientId } as any,
      NotificationMapper.readPatch(next) as any,
    );
  }

  async markAllRead(
    recipientId: number,
    recipientType: NotificationRecipientType,
  ) {
    await this.repo.markAllReadForRecipient(recipientId, recipientType);
  }

  async deleteForRecipient(id: number, recipientId: number) {
    const n = await this.repo.findOne({ id, recipientId } as any);
    if (!n) throw new NotificationNotFoundError();
    NotificationMapper.toDomain(n).assertOwnedBy(recipientId);
    await this.repo.destroy({ id, recipientId } as any);
  }
}
