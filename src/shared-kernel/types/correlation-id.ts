import { randomUUID } from 'crypto';

export type CorrelationId = string;

export function generateCorrelationId(): CorrelationId {
  return randomUUID();
}
