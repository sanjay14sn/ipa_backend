import { FranchiseApplicationService } from '@franchise-network/application/services/franchise-application.service';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeDeps() {
  const txn = { id: 'txn-1' };
  const franchiseRepo = {
    findByNameExcludingRejected: jest.fn().mockResolvedValue(null),
    countNonRejectedForFranchisee: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue({}),
    findById: jest.fn().mockResolvedValue({ status: 'Pending' }),
  };
  const franchiseeRepo = {
    findOneByEmail: jest.fn().mockResolvedValue(null),
    findOneByPhone: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue([1]),
    create: jest.fn().mockResolvedValue({
      id: 42,
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '9999999999',
      dob: '1990-01-01',
    }),
  };
  const transactionService = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(txn)),
  };
  const adminRepo = {
    findActiveStaffByState: jest.fn().mockResolvedValue(null),
    findActiveSuperAdmin: jest.fn().mockResolvedValue({ id: 1 }),
  };
  const agreements = {
    createDraftAgreementApplication: jest.fn().mockResolvedValue({ id: 7 }),
  };
  const outbox = { publish: jest.fn().mockResolvedValue({ id: 1 }) };
  const sessions = {
    create: jest.fn().mockResolvedValue(undefined),
    touch: jest.fn().mockResolvedValue(true),
    revoke: jest.fn().mockResolvedValue(undefined),
    revokeAllFor: jest.fn().mockResolvedValue(undefined),
  };
  return {
    txn,
    franchiseRepo,
    franchiseeRepo,
    transactionService,
    adminRepo,
    agreements,
    outbox,
    sessions,
  };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new FranchiseApplicationService(
    d.franchiseRepo as any,
    d.franchiseeRepo as any,
    d.transactionService as any,
    d.adminRepo as any,
    d.agreements as any,
    d.outbox as any,
    d.sessions as any,
  );
}

function makeDto(programIds: number[] = [3]) {
  return {
    franchisee: {
      name: 'Jane Doe',
      dob: '1990-01-01T00:00:00.000Z',
      phone: '9999999999',
      mail: 'jane@example.com',
    },
    franchise: {
      name: 'Chess Kings',
      type: 'Regular',
      state: 'Karnataka',
      city: 'Bengaluru',
      pincode: '560001',
      programIds,
    },
  } as any;
}

describe('FranchiseApplicationService.submitPublicApplication (draft in transaction)', () => {
  it('creates the draft agreement inside the submit transaction, passing the same txn handle', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.submitPublicApplication(makeDto());

    expect(deps.transactionService.run).toHaveBeenCalledTimes(1);
    expect(deps.agreements.createDraftAgreementApplication).toHaveBeenCalledTimes(1);
    const [input, t] = deps.agreements.createDraftAgreementApplication.mock.calls[0];
    expect(t).toBe(deps.txn);

    const franchiseId = deps.franchiseRepo.create.mock.calls[0][0].id as string;
    expect(input).toEqual({
      franchiseId,
      franchiseeId: 42,
      programId: 3,
      title: `Franchise Agreement ${franchiseId}`,
    });
    // franchise row created in the same transaction as the draft
    expect(deps.franchiseRepo.create.mock.calls[0][1]).toEqual({
      transaction: deps.txn,
    });
  });

  it('aborts the whole submission (no event published) when draft creation fails', async () => {
    const deps = makeDeps();
    deps.agreements.createDraftAgreementApplication.mockRejectedValue(
      new Error('insert failed'),
    );
    const service = makeService(deps);

    await expect(service.submitPublicApplication(makeDto())).rejects.toThrow(
      'insert failed',
    );
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });

  it('still publishes FRANCHISE_APPLICATION_SUBMITTED (durably, via the outbox) after the transaction commits', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.submitPublicApplication(makeDto());

    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    const [input] = deps.outbox.publish.mock.calls[0];
    expect(input.eventName).toBe(DomainEvent.FRANCHISE_APPLICATION_SUBMITTED);
    expect(input.aggregateName).toBe('franchise');
    expect(input.aggregateId).toBe(
      deps.franchiseRepo.create.mock.calls[0][0].id as string,
    );
    expect(input.payload).toMatchObject({
      franchiseeId: 42,
      franchiseeEmail: 'jane@example.com',
    });
  });

  it('rejects multi-program applications before creating anything', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await expect(
      service.submitPublicApplication(makeDto([1, 2])),
    ).rejects.toThrow(/exactly one program/i);
    expect(deps.agreements.createDraftAgreementApplication).not.toHaveBeenCalled();
    expect(deps.franchiseRepo.create).not.toHaveBeenCalled();
  });
});
