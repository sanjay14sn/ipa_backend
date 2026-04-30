import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

function serializeForLog(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message || value.name || 'Error';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return Object.prototype.toString.call(value);
    }
  }
  return String(value);
}

function responseBodyMessage(response: string | object): string | string[] {
  if (typeof response === 'string') return response;
  const o = response as { message?: unknown; error?: unknown };
  if (Array.isArray(o.message)) return o.message.map(String);
  if (typeof o.message === 'string') return o.message;
  if (typeof o.error === 'string') return o.error;
  return serializeForLog(response);
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const rawResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';
    const message = responseBodyMessage(
      typeof rawResponse === 'string' || typeof rawResponse === 'object'
        ? rawResponse
        : String(rawResponse),
    );

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const req = ctx.getRequest<Request>();
      const detail = serializeForLog(exception);
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(
        `${detail} — ${req.method} ${req.url}`,
        stack,
      );
    }

    res.status(status).json({
      success: false,
      statusCode: status,
      message:
        typeof message === 'string'
          ? message
          : Array.isArray(message)
            ? message.join('; ')
            : message,
    });
  }
}
