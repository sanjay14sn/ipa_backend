import { HttpException } from '@nestjs/common';
import {
  ErrorCode,
  ErrorDefinition,
  getErrorDefinition,
} from './error-catalog';

export interface ErrorExceptionOptions {
  message?: string;
  title?: string;
  status?: number;
  details?: Record<string, unknown>;
}

export class ErrorException extends HttpException {
  readonly code: ErrorCode | string;
  readonly title: string;
  readonly publicMessage: string;
  readonly details?: Record<string, unknown>;
  readonly definition: ErrorDefinition;

  constructor(
    code: ErrorCode | string,
    messageOrOptions?: string | ErrorExceptionOptions,
    overrideStatus?: number,
  ) {
    const def = getErrorDefinition(code);
    const options =
      typeof messageOrOptions === 'string'
        ? { message: messageOrOptions, status: overrideStatus }
        : (messageOrOptions ?? {});
    const title = options.title ?? def.title;
    const publicMessage = options.message ?? def.message;
    const status = options.status ?? overrideStatus ?? def.status;

    super(
      {
        code,
        title,
        message: publicMessage,
        details: options.details,
      },
      status,
    );

    this.code = code;
    this.title = title;
    this.publicMessage = publicMessage;
    this.details = options.details;
    this.definition = def;
  }
}
