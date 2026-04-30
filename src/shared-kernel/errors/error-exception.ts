import { HttpException } from '@nestjs/common';
import { ERROR_CODES } from './error-codes';

export class ErrorException extends HttpException {
  constructor(
    code: keyof typeof ERROR_CODES,
    overrideMessage?: string,
    overrideStatus?: number,
  ) {
    const def = ERROR_CODES[code] || ERROR_CODES.BAD_REQUEST;
    super(
      overrideMessage ?? def.message,
      overrideStatus ?? def.status,
    );
  }
}
