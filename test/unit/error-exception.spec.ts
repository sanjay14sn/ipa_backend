import { ErrorException } from '../../src/shared-kernel/errors/error-exception';

describe('ErrorException', () => {
  it('preserves code, title, public message, and status', () => {
    const err = new ErrorException('STUDENT_NOT_FOUND');
    expect(err.getStatus()).toBe(404);
    expect(err.code).toBe('STUDENT_NOT_FOUND');
    expect(err.title).toBe('Student not found');
    expect(err.publicMessage).toBe('We could not find that student.');
  });

  it('allows safe details without exposing private data', () => {
    const err = new ErrorException('VALIDATION_FAILED', {
      details: { fields: { email: ['Enter a valid email address.'] } },
    });
    expect(err.details).toEqual({
      fields: { email: ['Enter a valid email address.'] },
    });
  });
});
