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
    const mockRow = { scope: 'franchise:district', key: 'TN/CHE', value: 1, save: jest.fn() };
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([mockRow as any, true]);

    const result = await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect(result).toBe(1);
    expect(Counter.findOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { scope: 'franchise:district', key: 'TN/CHE' },
        defaults: { scope: 'franchise:district', key: 'TN/CHE', value: 1 },
        transaction: mockTx,
      }),
    );
    // save should NOT be called for a newly created row
    expect(mockRow.save).not.toHaveBeenCalled();
  });

  it('returns incremented value when row already exists', async () => {
    const existingRow = { scope: 'franchise:district', key: 'TN/CHE', value: 5, save: jest.fn() };
    const lockedRow = { scope: 'franchise:district', key: 'TN/CHE', value: 5, save: jest.fn() };

    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([existingRow as any, false]);
    jest.spyOn(Counter, 'findOne').mockResolvedValue(lockedRow as any);

    const result = await repo.allocate('franchise:district', 'TN/CHE', mockTx);

    expect(result).toBe(6);
    expect(lockedRow.value).toBe(6);
    expect(Counter.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { scope: 'franchise:district', key: 'TN/CHE' },
        lock: true,
        transaction: mockTx,
      }),
    );
    expect(lockedRow.save).toHaveBeenCalledWith({ transaction: mockTx });
  });

  it('throws if locked row disappears after findOrCreate', async () => {
    const existingRow = { scope: 'x', key: 'y', value: 1, save: jest.fn() };
    jest.spyOn(Counter, 'findOrCreate').mockResolvedValue([existingRow as any, false]);
    jest.spyOn(Counter, 'findOne').mockResolvedValue(null);

    await expect(repo.allocate('x', 'y', mockTx)).rejects.toThrow('Counter(x/y) disappeared');
  });
});
