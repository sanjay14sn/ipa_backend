import { Counter } from '../../src/shared-kernel/ids/counter.model';
import { CounterRepository } from '../../src/shared-kernel/ids/counter.repository';
import { Transaction } from '@sequelize/core';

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
    const mockRow = { scope: 'franchise:district', key: 'TN/CHE', value: 1 };
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([mockRow as any, true]);
    jest.spyOn(Counter, 'increment').mockResolvedValue([1, [{ value: 1 }]] as any);

    const result = await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect(result).toBe(1);
    expect(Counter.findOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { scope: 'franchise:district', key: 'TN/CHE' },
        defaults: { value: 0 },
        transaction: mockTx,
      }),
    );
    expect(Counter.increment).toHaveBeenCalledWith(
      'value',
      expect.objectContaining({
        by: 1,
        where: { scope: 'franchise:district', key: 'TN/CHE' },
        transaction: mockTx,
        returning: true,
      }),
    );
  });

  it('returns incremented value when row already exists', async () => {
    const existingRow = { scope: 'franchise:district', key: 'TN/CHE', value: 5 };

    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([existingRow as any, false]);
    jest.spyOn(Counter, 'increment').mockResolvedValue([1, [{ value: 6 }]] as any);

    const result = await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect(result).toBe(6);
    expect(Counter.increment).toHaveBeenCalledWith(
      'value',
      expect.objectContaining({
        by: 1,
        where: { scope: 'franchise:district', key: 'TN/CHE' },
        transaction: mockTx,
        returning: true,
      }),
    );
  });

  it('throws if row disappears after increment', async () => {
    const existingRow = { scope: 'x', key: 'y', value: 1 };
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([existingRow as any, false]);
    jest.spyOn(Counter, 'increment').mockResolvedValue([1, []] as any);

    await expect(repo.allocate('x', 'y', mockTx)).rejects.toThrow('Counter(x/y) disappeared after increment');
  });
});
