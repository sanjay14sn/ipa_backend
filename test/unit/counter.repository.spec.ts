import { Counter } from '../../src/shared-kernel/ids/counter.model';
import { CounterRepository } from '../../src/shared-kernel/ids/counter.repository';
import { Transaction } from '@sequelize/core';

/**
 * `allocate` uses the INSTANCE form `counter.increment('value')` and then reads
 * `counter.value` back with no reload, because on Postgres the RETURNING values
 * are written onto the instance. This spec previously mocked the STATIC
 * `Counter.increment` and asserted its nested-tuple return, which the
 * implementation deliberately moved away from — the mock row had no
 * `.increment` method, so every case died on "counter.increment is not a
 * function".
 *
 * The write-back claim was verified empirically against @sequelize/core
 * 7.0.0-alpha.48 on Postgres 18 before rewriting these tests: two successive
 * increments inside one transaction left the in-memory value at 2, matching the
 * row. The mock below reproduces that contract.
 */
function mockRow(initialValue: number | null, opts: { refresh?: boolean } = {}) {
  const refresh = opts.refresh ?? true;
  const row: Record<string, unknown> = {
    scope: 'franchise:district',
    key: 'TN/CHE',
    value: initialValue,
  };
  row.increment = jest.fn(async (_field: string, options: { by?: number }) => {
    if (refresh) {
      row.value = ((row.value as number) ?? 0) + (options?.by ?? 1);
    }
    return row;
  });
  return row;
}

describe('CounterRepository.allocate', () => {
  let repo: CounterRepository;
  const mockTx = {} as Transaction;

  beforeEach(() => {
    repo = new CounterRepository({} as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns 1 when the row is newly created', async () => {
    const row = mockRow(0);
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([row as any, true]);

    const result = await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect(result).toBe(1);
    expect(Counter.findOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { scope: 'franchise:district', key: 'TN/CHE' },
        defaults: { value: 0 },
        transaction: mockTx,
      }),
    );
  });

  it('returns the incremented value when the row already exists', async () => {
    const row = mockRow(5);
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([row as any, false]);

    const result = await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect(result).toBe(6);
  });

  // The whole point of the counter: it must increment inside the caller's
  // transaction, or two concurrent franchise creations allocate the same roll.
  it('increments by one inside the caller transaction', async () => {
    const row = mockRow(5);
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([row as any, false]);

    await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect(row.increment).toHaveBeenCalledWith(
      'value',
      expect.objectContaining({ by: 1, transaction: mockTx }),
    );
  });

  it('allocates a strictly increasing sequence across successive calls', async () => {
    const row = mockRow(0);
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([row as any, false]);

    const first = await repo.allocate('franchise:district', 'TN/CHE', mockTx);
    const second = await repo.allocate('franchise:district', 'TN/CHE', mockTx);
    const third = await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect([first, second, third]).toEqual([1, 2, 3]);
  });

  it('throws if the row disappears after increment', async () => {
    // No write-back and a null value: the row the UPDATE targeted is gone.
    const row = mockRow(null, { refresh: false });
    row.scope = 'x';
    row.key = 'y';
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([row as any, false]);

    await expect(repo.allocate('x', 'y', mockTx)).rejects.toThrow(
      'Counter(x/y) disappeared after increment',
    );
  });
});
