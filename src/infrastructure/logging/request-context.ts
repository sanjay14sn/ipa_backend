import type { Request } from 'express';

export interface RequestWithContext extends Request {
  requestId?: string;
}

export function getRequestId(req: Request | RequestWithContext): string | undefined {
  return (req as RequestWithContext).requestId;
}
