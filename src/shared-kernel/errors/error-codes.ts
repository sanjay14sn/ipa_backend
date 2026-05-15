import { ERROR_CATALOG } from './error-catalog';

export const ERROR_CODES: Record<string, { status: number; message: string }> =
  Object.fromEntries(
    Object.entries(ERROR_CATALOG).map(([code, def]) => [
      code,
      { status: def.status, message: def.message },
    ]),
  );
