import { HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from '../../src/infrastructure/filters/http-exception.filter';
import { ErrorException } from '../../src/shared-kernel/errors/error-exception';

function createHost() {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const req: any = {
    method: 'GET',
    originalUrl: '/admin/students/999',
    url: '/admin/students/999',
    requestId: 'req_test',
    user: { id: 1, role: 'admin' },
  };
  const res: any = { status };
  return {
    json,
    status,
    host: {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as any,
  };
}

describe('HttpExceptionFilter', () => {
  it('returns stable friendly error envelope for ErrorException', () => {
    const filter = new HttpExceptionFilter();
    const ctx = createHost();

    filter.catch(new ErrorException('STUDENT_NOT_FOUND'), ctx.host);

    expect(ctx.status).toHaveBeenCalledWith(404);
    expect(ctx.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 404,
      code: 'STUDENT_NOT_FOUND',
      title: 'Student not found',
      message: 'We could not find that student.',
      requestId: 'req_test',
    });
  });

  it('redacts internal errors from response', () => {
    const filter = new HttpExceptionFilter();
    const ctx = createHost();

    filter.catch(new Error('database password leaked'), ctx.host);

    expect(ctx.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(ctx.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      title: 'Something went wrong',
      message:
        'Something went wrong on our side. Please try again or contact support.',
      requestId: 'req_test',
    });
  });
});
