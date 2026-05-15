import { RequestContextMiddleware } from '../../src/infrastructure/logging/request-context.middleware';

describe('RequestContextMiddleware', () => {
  it('uses incoming x-request-id and mirrors it to the response', () => {
    const middleware = new RequestContextMiddleware();
    const req: any = {
      headers: { 'x-request-id': 'req_existing' },
      method: 'GET',
      originalUrl: '/admin/orders',
    };
    const res: any = { setHeader: jest.fn() };
    const next = jest.fn();

    middleware.use(req, res, next);

    expect(req.requestId).toBe('req_existing');
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', 'req_existing');
    expect(next).toHaveBeenCalled();
  });

  it('generates request id when the client does not send one', () => {
    const middleware = new RequestContextMiddleware();
    const req: any = { headers: {}, method: 'POST', originalUrl: '/login' };
    const res: any = { setHeader: jest.fn() };

    middleware.use(req, res, jest.fn());

    expect(req.requestId).toMatch(/^req_/);
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', req.requestId);
  });
});
