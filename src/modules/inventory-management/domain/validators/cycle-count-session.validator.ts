import { ErrorException } from '@shared/errors/error-exception';

export class CycleCountSessionValidator {
  static assertReference(reference: string) {
    if (!reference?.trim()) {
      throw new ErrorException('BAD_REQUEST', 'Cycle count reference is required');
    }
  }
}
