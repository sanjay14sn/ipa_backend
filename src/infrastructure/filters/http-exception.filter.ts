import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { Response } from 'express';
import { ErrorException } from '@shared/errors/error-exception';
import { getErrorDefinition } from '@shared/errors/error-catalog';
import { RequestWithContext } from '../logging/request-context';
import { sanitizeLogMessage } from '../logging/log-redaction';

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

function readable(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequestWithContext>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const rawResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';
    const rawMessage = responseBodyMessage(
      typeof rawResponse === 'string' || typeof rawResponse === 'object'
        ? rawResponse
        : String(rawResponse),
    );
    const isValidationError =
      exception instanceof BadRequestException && Array.isArray(rawMessage);
    const rawObject =
      typeof rawResponse === 'object' && rawResponse !== null
        ? (rawResponse as { code?: unknown; title?: unknown })
        : undefined;
    const code =
      exception instanceof ErrorException
        ? exception.code
        : isValidationError
          ? 'VALIDATION_FAILED'
          : status >= HttpStatus.INTERNAL_SERVER_ERROR
            ? 'INTERNAL_SERVER_ERROR'
            : typeof rawObject?.code === 'string'
              ? rawObject.code
              : status === HttpStatus.UNAUTHORIZED
                ? 'UNAUTHORIZED'
                : status === HttpStatus.FORBIDDEN
                  ? 'FORBIDDEN'
                  : status === HttpStatus.NOT_FOUND
                    ? 'NOT_FOUND'
                    : 'BAD_REQUEST';
    const def = getErrorDefinition(code);
    const title =
      exception instanceof ErrorException
        ? exception.title
        : readable(rawObject?.title)
          ? rawObject.title
          : def.title;
    const message =
      exception instanceof ErrorException
        ? exception.publicMessage
        : status >= HttpStatus.INTERNAL_SERVER_ERROR
          ? def.message
          : isValidationError
            ? def.message
            : Array.isArray(rawMessage)
              ? rawMessage.join('; ')
              : readable(rawMessage)
                ? rawMessage
                : def.message;
    const details =
      exception instanceof ErrorException
        ? exception.details
        : isValidationError
          ? { fields: { form: rawMessage } }
          : undefined;
    const requestId = req.requestId;

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const detail = sanitizeLogMessage(serializeForLog(exception));
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(
        `${detail} - ${req.method} ${req.url} requestId=${requestId ?? 'none'} code=${code}`,
        stack,
      );
    } else if (status >= HttpStatus.BAD_REQUEST) {
      this.logger.warn(
        `${req.method} ${req.url} failed status=${status} code=${code} requestId=${requestId ?? 'none'}`,
      );
    }

    const body: {
      success: false;
      statusCode: number;
      code: string;
      title: string;
      message: string;
      requestId?: string;
      details?: Record<string, unknown>;
    } = {
      success: false,
      statusCode: status,
      code,
      title,
      message,
      requestId,
    };

    if (details && status < HttpStatus.INTERNAL_SERVER_ERROR) {
      body.details = details;
    }

    res.status(status).json(body);
  }
}
