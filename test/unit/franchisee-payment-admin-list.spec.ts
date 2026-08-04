import { Op } from '@sequelize/core';
import { FranchiseePaymentRepository } from '../../src/modules/billing/infrastructure/repositories/franchisee-payment.repository';
import { FranchiseePayment } from '../../src/modules/billing/infrastructure/persistence/franchisee-payment.model';
import { PaymentRecordStatus } from '../../src/shared-kernel/enums/domain.enums';

describe('FranchiseePaymentRepository.findAdminPaymentsPaginated', () => {
  let repo: FranchiseePaymentRepository;
  let findAndCountAll: jest.SpyInstance;

  beforeEach(() => {
    repo = new FranchiseePaymentRepository({} as any);
    findAndCountAll = jest
      .spyOn(FranchiseePayment, 'findAndCountAll')
      .mockResolvedValue({ count: 0, rows: [] } as any);
  });

  afterEach(() => jest.restoreAllMocks());

  function calledOptions(): Record<string | symbol, any> {
    return findAndCountAll.mock.calls[0][0];
  }

  it('composes search as an Op.or over ids, franchise name and order ref, ANDed with status', async () => {
    await repo.findAdminPaymentsPaginated({ search: 'acme', status: 'completed' } as any);

    const where = calledOptions().where;
    expect(where.status).toBe(PaymentRecordStatus.Completed);
    const or = where[Op.or];
    expect(or).toEqual([
      { razorpayOrderId: { [Op.iLike]: '%acme%' } },
      { razorpayPaymentId: { [Op.iLike]: '%acme%' } },
      { '$franchise.name$': { [Op.iLike]: '%acme%' } },
      { '$order.referenceId$': { [Op.iLike]: '%acme%' } },
    ]);
  });

  it('adds numeric orderId equality only for digits-only search terms', async () => {
    await repo.findAdminPaymentsPaginated({ search: '482' } as any);

    const or = calledOptions().where[Op.or];
    expect(or).toHaveLength(5);
    expect(or[4]).toEqual({ orderId: 482 });
  });

  it('passes the where clause even when search is the only filter', async () => {
    await repo.findAdminPaymentsPaginated({ search: 'acme' } as any);

    // Op.or is a symbol key — a truthiness guard on Object.keys would drop it
    const where = calledOptions().where;
    expect(where).toBeDefined();
    expect(where[Op.or]).toBeDefined();
  });

  it('ignores legacy dateFrom/dateTo params entirely', async () => {
    await repo.findAdminPaymentsPaginated({
      dateFrom: '2026-01-01',
      dateTo: '2026-02-01',
    } as any);

    expect(calledOptions().where.createdAt).toBeUndefined();
  });

  it('joins the order for its reference and keeps pagination-safe options', async () => {
    await repo.findAdminPaymentsPaginated({ search: 'ORD-1' } as any);

    const options = calledOptions();
    expect(options.subQuery).toBe(false);
    expect(options.distinct).toBe(true);
    expect(options.include).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          as: 'order',
          attributes: ['id', 'referenceId'],
          required: false,
        }),
      ]),
    );
  });
});
