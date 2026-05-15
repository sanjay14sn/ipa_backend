import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers?: Record<string, unknown>; requestId?: string }>();
    const accept = req?.headers?.accept;
    if (
      typeof accept === 'string' &&
      accept.toLowerCase().includes('text/event-stream')
    ) {
      return next.handle();
    }

    return next.handle().pipe(
      map((data) => ({
        success: true,
        data,
        requestId: req.requestId,
      })),
    );
  }
}
