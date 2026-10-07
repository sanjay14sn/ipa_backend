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
import { UniqueConstraintError } from '@sequelize/core';
import { ErrorException } from '@shared/errors/error-exception';
import { getErrorDefinition } from '@shared/errors/error-catalog';
import { uniqueViolationToErrorException } from '@shared/errors/unique-violation.mapper';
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

const HTTP_STATUS_CODE: Record<number, string> = {
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
};

function resolveCode(
  exception: unknown,
  status: number,
  isValidationError: boolean,
  rawObject: { code?: unknown } | undefined,
): string {
  if (exception instanceof ErrorException) return exception.code;
  if (isValidationError) return 'VALIDATION_FAILED';
  if (status >= HttpStatus.INTERNAL_SERVER_ERROR) return 'INTERNAL_SERVER_ERROR';
  if (typeof rawObject?.code === 'string') return rawObject.code;
  return HTTP_STATUS_CODE[status] ?? 'BAD_REQUEST';
}

function resolveMessage(
  exception: unknown,
  status: number,
  isValidationError: boolean,
  rawMessage: string | string[],
  defMessage: string,
): string {
  if (exception instanceof ErrorException) return exception.publicMessage;
  if (status >= HttpStatus.INTERNAL_SERVER_ERROR) return defMessage;
  if (isValidationError) return defMessage;
  if (Array.isArray(rawMessage)) return rawMessage.join('; ');
  return readable(rawMessage) ? rawMessage : defMessage;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequestWithContext>();
    if (exception instanceof UniqueConstraintError) {
      // Race-window / unguarded unique violations become attributable 409s
      // instead of opaque 500s. Log the constraint before it is lost.
      this.logger.warn(
        `Unique violation constraint=${(exception.cause as any)?.constraint ?? 'unknown'} - ${req.method} ${req.url} requestId=${req.requestId ?? 'none'}`,
      );
      try {
        require('fs').appendFileSync('/tmp/backend_errors.log', JSON.stringify({
          time: new Date(),
          url: req.url,
          constraint: (exception.cause as any)?.constraint,
          fields: exception.fields,
          sqlMessage: (exception.parent as any)?.message,
          errorName: exception.name
        }) + '\n');
      } catch(e) {}
      exception = uniqueViolationToErrorException(exception);
    }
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
    const code = resolveCode(exception, status, isValidationError, rawObject);
    const def = getErrorDefinition(code);
    const title =
      exception instanceof ErrorException
        ? exception.title
        : readable(rawObject?.title)
          ? rawObject.title
          : def.title;
    const message = (status >= HttpStatus.INTERNAL_SERVER_ERROR && exception instanceof Error && process.env.NODE_ENV !== 'production') 
      ? exception.message 
      : resolveMessage(exception, status, isValidationError, rawMessage, def.message);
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
    
    if (code === 'DUPLICATE_VALUE') {
      try {
        require('fs').appendFileSync('/tmp/backend_errors_duplicate.log', JSON.stringify({
          time: new Date(),
          url: req.url,
          exceptionDetails: exception instanceof ErrorException ? exception.details : null,
          exceptionStack: exception instanceof Error ? exception.stack : null,
          message: message,
          code: code
        }) + '\n');
      } catch(e) {}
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
