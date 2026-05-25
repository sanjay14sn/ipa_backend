import { NotificationRecipientType } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";

export interface NotificationProps {
  id: number;
  recipientId: number;
  recipientType: NotificationRecipientType;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  readAt: Date | null;
}

export interface NotificationAction {
  label?: string;
  href?: string;
}

export class NotificationEntity {
  private constructor(private readonly props: NotificationProps) {}

  static create(input: {
    recipientId: number;
    recipientType: NotificationRecipientType;
    type: string;
    title: string;
    body: string;
    metadata: Record<string, unknown> | null;
  }): NotificationEntity {
    return new NotificationEntity({
      id: 0,
      ...input,
      isRead: false,
      readAt: null,
    });
  }

  static reconstitute(props: NotificationProps): NotificationEntity {
    return new NotificationEntity(props);
  }

  get id() {
    return this.props.id;
  }
  get recipientId() {
    return this.props.recipientId;
  }
  get action(): NotificationAction | undefined {
    const action = this.props.metadata?.action;
    if (!action || typeof action !== "object") return undefined;
    const record = action as Record<string, unknown>;
    return {
      label: record.label != null ? String(record.label) : undefined,
      href: record.href != null ? String(record.href) : undefined,
    };
  }

  /** Idempotent: already-read stays read. */
  markRead(): NotificationEntity {
    if (this.props.isRead) return this;
    return new NotificationEntity({
      ...this.props,
      isRead: true,
      readAt: new Date(),
    });
  }

  assertOwnedBy(recipientId: number): void {
    if (this.props.recipientId !== recipientId) {
      throw new ErrorException(
        "FORBIDDEN",
        "Notification does not belong to this recipient",
      );
    }
  }

  toProps(): NotificationProps {
    return { ...this.props };
  }
}
