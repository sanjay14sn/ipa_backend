import { FranchiseApplicationService } from '@franchise-network/application/services/franchise-application.service';

const GENERIC = 'An application with these details already exists';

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
    findById: jest.fn(),
    update: jest.fn().mockResolvedValue([1]),
    create: jest.fn().mockResolvedValue({
      id: 42,
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '9999999999',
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

function makeDto() {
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
      programIds: [3],
    },
  } as any;
}

describe('FranchiseApplicationService reactivation + generic duplicate errors (F8/F16)', () => {
  it('reactivates an all-Rejected identity: refreshes the row in-txn and attaches the new franchise to it', async () => {
    const deps = makeDeps();
    const existing = { id: 77, email: 'jane@example.com', phone: '9999999999' };
    deps.franchiseeRepo.findOneByEmail.mockResolvedValue(existing);
    deps.franchiseeRepo.findOneByPhone.mockResolvedValue(existing);
    deps.franchiseRepo.countNonRejectedForFranchisee.mockResolvedValue(0);
    deps.franchiseeRepo.findById.mockResolvedValue({
      id: 77,
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '9999999999',
    });
    const service = makeService(deps);

    await service.submitPublicApplication(makeDto());

    // no new franchisee row — the burned identity is refreshed in place
    expect(deps.franchiseeRepo.create).not.toHaveBeenCalled();
    expect(deps.franchiseeRepo.update).toHaveBeenCalledTimes(1);
    const [where, patch, options] = deps.franchiseeRepo.update.mock.calls[0];
    expect(where).toEqual({ id: 77 });
    expect(options).toEqual({ transaction: deps.txn });
    // fresh hash + re-armed credential issuance
    expect(typeof patch.password).toBe('string');
    expect(patch.credentialsIssuedAt).toBeNull();
    expect(patch.mustChangePassword).toBe(false);
    // no lingering session: the burned identity's live sessions are revoked
    expect(deps.sessions.revokeAllFor).toHaveBeenCalledWith('franchisee:77');
    // profile refreshed from the dto
    expect(patch.email).toBe('jane@example.com');
    expect(patch.phone).toBe('9999999999');

    // the new franchise attaches to the EXISTING franchisee row
    expect(deps.franchiseRepo.create).toHaveBeenCalledTimes(1);
    expect(deps.franchiseRepo.create.mock.calls[0][0].franchiseeId).toBe(77);

    // draft agreement still created inside the same transaction
    expect(deps.agreements.createDraftAgreementApplication).toHaveBeenCalledTimes(1);
    expect(
      deps.agreements.createDraftAgreementApplication.mock.calls[0][1],
    ).toBe(deps.txn);
  });

  it('rejects with the generic message when the identity still has a non-Rejected franchise (mixed)', async () => {
    const deps = makeDeps();
    const existing = { id: 77 };
    deps.franchiseeRepo.findOneByEmail.mockResolvedValue(existing);
    deps.franchiseRepo.countNonRejectedForFranchisee.mockResolvedValue(1);
    const service = makeService(deps);

    await expect(service.submitPublicApplication(makeDto())).rejects.toThrow(
      GENERIC,
    );
    expect(deps.franchiseeRepo.create).not.toHaveBeenCalled();
    expect(deps.franchiseeRepo.update).not.toHaveBeenCalled();
    expect(deps.franchiseRepo.create).not.toHaveBeenCalled();
  });

  it('rejects with the generic message when email and phone resolve to DIFFERENT franchisee rows', async () => {
    const deps = makeDeps();
    deps.franchiseeRepo.findOneByEmail.mockResolvedValue({ id: 77 });
    deps.franchiseeRepo.findOneByPhone.mockResolvedValue({ id: 78 });
    const service = makeService(deps);

    await expect(service.submitPublicApplication(makeDto())).rejects.toThrow(
      GENERIC,
    );
    // never even consults the reactivation eligibility for a cross-row match
    expect(deps.franchiseRepo.countNonRejectedForFranchisee).not.toHaveBeenCalled();
  });

  it.each([
    [
      'name',
      (d: ReturnType<typeof makeDeps>) =>
        d.franchiseRepo.findByNameExcludingRejected.mockResolvedValue({
          id: 'FR-X',
        }),
    ],
    [
      'email',
      (d: ReturnType<typeof makeDeps>) => {
        d.franchiseeRepo.findOneByEmail.mockResolvedValue({ id: 77 });
        d.franchiseRepo.countNonRejectedForFranchisee.mockResolvedValue(2);
      },
    ],
    [
      'phone',
      (d: ReturnType<typeof makeDeps>) => {
        d.franchiseeRepo.findOneByPhone.mockResolvedValue({ id: 78 });
        d.franchiseRepo.countNonRejectedForFranchisee.mockResolvedValue(2);
      },
    ],
  ])(
    'returns the SAME generic message for a %s duplicate (no enumeration oracle)',
    async (_kind, arrange) => {
      const deps = makeDeps();
      arrange(deps);
      const service = makeService(deps);

      await expect(service.submitPublicApplication(makeDto())).rejects.toThrow(
        GENERIC,
      );
    },
  );

  it('scopes the name check to non-Rejected franchises (rejected name is reusable)', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.submitPublicApplication(makeDto());

    expect(deps.franchiseRepo.findByNameExcludingRejected).toHaveBeenCalledWith(
      'Chess Kings',
    );
  });
});
