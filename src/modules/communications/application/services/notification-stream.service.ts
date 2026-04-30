import { Injectable, MessageEvent } from '@nestjs/common';
import { Request } from 'express';
import { Observable, Subject } from 'rxjs';
import { NotificationRecipientType } from '@shared/enums/domain.enums';

type StreamKey = `${NotificationRecipientType}:${number}`;
interface UserStream {
  subject: Subject<MessageEvent>;
  subscribers: number;
}

@Injectable()
export class NotificationStreamService {
  private readonly streams = new Map<StreamKey, UserStream>();

  private key(
    userId: number,
    userType: NotificationRecipientType,
  ): StreamKey {
    return `${userType}:${userId}`;
  }

  private ensureStream(
    userId: number,
    userType: NotificationRecipientType,
  ): UserStream {
    const key = this.key(userId, userType);
    let stream = this.streams.get(key);
    if (!stream) {
      stream = {
        subject: new Subject<MessageEvent>(),
        subscribers: 0,
      };
      this.streams.set(key, stream);
    }
    return stream;
  }

  streamForUser(
    userId: number,
    userType: NotificationRecipientType,
    req: Request,
  ): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      const stream = this.ensureStream(userId, userType);
      stream.subscribers += 1;
      const subscription = stream.subject.subscribe(subscriber);
      const key = this.key(userId, userType);
      let cleanedUp = false;

      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        subscription.unsubscribe();
        const current = this.streams.get(key);
        if (!current) return;
        current.subscribers = Math.max(0, current.subscribers - 1);
        if (current.subscribers === 0) {
          current.subject.complete();
          this.streams.delete(key);
        }
      };

      req.on('close', cleanup);
      req.on('end', cleanup);

      return () => {
        req.off('close', cleanup);
        req.off('end', cleanup);
        subscription.unsubscribe();
      };
    });
  }

  emitToUser(
    userId: number,
    userType: NotificationRecipientType,
    data: unknown,
  ) {
    const eventData =
      typeof data === 'string' || (typeof data === 'object' && data !== null)
        ? data
        : { value: data };

    this.ensureStream(userId, userType).subject.next({
      type: 'notification',
      data: eventData,
    });
  }
}
