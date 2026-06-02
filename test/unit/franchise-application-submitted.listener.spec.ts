import { Logger } from '@nestjs/common';
import { FranchiseApplicationSubmittedListener } from '../../src/modules/contracting/application/listeners/franchise-application-submitted.listener';
import { FranchiseApplicationSubmittedEvent } from '../../src/shared-kernel/events/domain-events.classes';

function makeDeps() {
  const TX = Symbol('tx');
  const agreements = {
    bulkCreateDraftAgreements: jest.fn().mockResolvedValue(undefined),
  };
  const transactionService = {
    run: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(TX)),
  };
  const listener = new FranchiseApplicationSubmittedListener(
    agreements as any,
    transactionService as any,
  );
  return { listener, agreements, transactionService, TX };
}

function makeEvent(programIds: number[] = [7]) {
  return new FranchiseApplicationSubmittedEvent(
    'FR-TN-001',
    42,
    'Jane Doe',
    'jane@example.com',
    programIds,
  );
}

describe('FranchiseApplicationSubmittedListener', () => {
  it('creates a draft agreement row for each requested program, inside one transaction', async () => {
    const { listener, agreements, transactionService, TX } = makeDeps();

    await listener.handle(makeEvent([7, 9]));

    expect(transactionService.run).toHaveBeenCalledTimes(1);
    expect(agreements.bulkCreateDraftAgreements).toHaveBeenCalledTimes(1);
    const [rows, tx] = agreements.bulkCreateDraftAgreements.mock.calls[0];
    expect(tx).toBe(TX);
    expect(rows).toEqual([
      {
        franchiseId: 'FR-TN-001',
        franchiseeId: 42,
        programId: 7,
        title: 'Franchise Agreement FR-TN-001',
      },
      {
        franchiseId: 'FR-TN-001',
        franchiseeId: 42,
        programId: 9,
        title: 'Franchise Agreement FR-TN-001',
      },
    ]);
  });

  it('no-ops when the application carries no programs', async () => {
    const { listener, agreements, transactionService } = makeDeps();

    await listener.handle(makeEvent([]));

    expect(transactionService.run).not.toHaveBeenCalled();
    expect(agreements.bulkCreateDraftAgreements).not.toHaveBeenCalled();
  });

  it('swallows errors so a draft-creation failure does not break the application flow', async () => {
    const { listener, agreements } = makeDeps();
    agreements.bulkCreateDraftAgreements.mockRejectedValue(new Error('db down'));
    const logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(listener.handle(makeEvent([7]))).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledTimes(1);

    logError.mockRestore();
  });
});
