import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';
import { FranchiseeService } from '@partner-identity/application/services/franchisee.service';
import { FranchiseStatus, FranchiseType } from '@shared/enums/domain.enums';

const superAdmin = { sub: 1, adminRole: 'super' } as any;
const staffAdmin = { sub: 2, adminRole: 'staff' } as any;

function makeFranchise(overrides: Record<string, unknown> = {}) {
  return {
    id: 'fr-1',
    name: 'Franchise One',
    type: FranchiseType.Regular,
    status: FranchiseStatus.Approved,
    address: '123 Street',
    city: 'Kolkata',
    state: 'West Bengal',
    pincode: '700001',
    code: 'IPA/WB/KOL/001/001',
    franchiseeId: 11,
    approvedBy: null,
    approvedAt: null,
    rejectedBy: null,
    rejectedAt: null,
    rejectionReason: null,
    assignedAdminId: null,
    assignedAt: null,
    assignedByAdminId: null,
    ...overrides,
  } as any;
}

describe('FranchiseNetworkService.updateFranchiseDetails', () => {
  let franchiseRepo: {
    findById: jest.Mock;
    findByNameExcludingRejected: jest.Mock;
    update: jest.Mock;
  };
  let service: FranchiseNetworkService;

  beforeEach(() => {
    franchiseRepo = {
      findById: jest.fn().mockResolvedValue(makeFranchise()),
      findByNameExcludingRejected: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue([1]),
    };
    service = new FranchiseNetworkService(
      franchiseRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    {} as any, // studentReads
    {} as any, // ciReads
    {} as any, // orderReads
    {} as any, // programRequests
    {} as any, // sessions
    {} as any, // photoStorage
    );
  });

  it('patches only the provided fields, trimming and nulling empties', async () => {
    await service.updateFranchiseDetails(
      'fr-1',
      { name: '  New Name  ', address: '  ', pincode: '700002' },
      superAdmin,
    );

    expect(franchiseRepo.update).toHaveBeenCalledTimes(1);
    const [where, patch] = franchiseRepo.update.mock.calls[0];
    expect(where).toEqual({ id: 'fr-1' });
    expect(patch).toEqual({
      name: 'New Name',
      address: null,
      pincode: '700002',
    });
  });

  it('rejects a name already held by another non-rejected franchise', async () => {
    franchiseRepo.findByNameExcludingRejected.mockResolvedValue(
      makeFranchise({ id: 'fr-other' }),
    );

    await expect(
      service.updateFranchiseDetails('fr-1', { name: 'Taken' }, superAdmin),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(franchiseRepo.update).not.toHaveBeenCalled();
  });

  it('skips the name-clash lookup when the name is unchanged', async () => {
    await service.updateFranchiseDetails(
      'fr-1',
      { name: 'Franchise One', city: 'Howrah' },
      superAdmin,
    );

    expect(franchiseRepo.findByNameExcludingRejected).not.toHaveBeenCalled();
    expect(franchiseRepo.update).toHaveBeenCalledTimes(1);
  });

  it('never touches issued identity (code/status) even on full payload', async () => {
    await service.updateFranchiseDetails(
      'fr-1',
      {
        name: 'Renamed',
        type: FranchiseType.Master,
        address: 'New Addr',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600001',
      },
      superAdmin,
    );

    const [, patch] = franchiseRepo.update.mock.calls[0];
    expect(Object.keys(patch).sort()).toEqual([
      'address',
      'city',
      'name',
      'pincode',
      'state',
      'type',
    ]);
  });

  it('404s when the franchise does not exist', async () => {
    franchiseRepo.findById.mockResolvedValue(null);

    await expect(
      service.updateFranchiseDetails('fr-404', { name: 'X' }, superAdmin),
    ).rejects.toMatchObject({ code: 'FRANCHISE_NOT_FOUND' });
  });

  it('forbids a staff admin not assigned to the franchise, allows the assigned one', async () => {
    franchiseRepo.findById.mockResolvedValue(
      makeFranchise({ assignedAdminId: 99 }),
    );
    await expect(
      service.updateFranchiseDetails('fr-1', { city: 'Pune' }, staffAdmin),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    franchiseRepo.findById.mockResolvedValue(
      makeFranchise({ assignedAdminId: staffAdmin.sub }),
    );
    await expect(
      service.updateFranchiseDetails('fr-1', { city: 'Pune' }, staffAdmin),
    ).resolves.toBeDefined();
  });
});

describe('FranchiseeService.adminUpdateDetails', () => {
  function makeDeps(overrides: Record<string, unknown> = {}) {
    const franchisee = {
      id: 42,
      name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '9999999999',
      ...overrides,
    };
    const repo = {
      findById: jest.fn().mockResolvedValue(franchisee),
      findOneByEmail: jest.fn().mockResolvedValue(null),
      findOneByPhone: jest.fn().mockResolvedValue(null),
      findByIdAsProfile: jest.fn().mockResolvedValue({ id: 42 }),
      update: jest.fn().mockResolvedValue([1]),
    };
    const franchiseRepo = {
      findAllForFranchisee: jest.fn().mockResolvedValue([]),
    };
    const events = { publish: jest.fn() };
    const sessions = { revokeAllFor: jest.fn().mockResolvedValue(undefined) };
    return { repo, franchiseRepo, events, sessions };
  }

  function makeService(d: ReturnType<typeof makeDeps>) {
    const photoStorage = { savePhoto: jest.fn(), deletePhoto: jest.fn() };
    return new FranchiseeService(
      d.repo as any,
      d.franchiseRepo as any,
      d.events as any,
      d.sessions as any,
      photoStorage as any,
    );
  }

  it('normalizes email to lowercase and trims phone, nulling blank optionals', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.adminUpdateDetails(
      42,
      {
        email: '  Jane.New@Example.COM ',
        phone: ' 8888888888 ',
        bloodGroup: '',
        education: ' MBA ',
      },
      superAdmin,
    );

    const [where, patch] = deps.repo.update.mock.calls[0];
    expect(where).toEqual({ id: 42 });
    expect(patch).toEqual({
      email: 'jane.new@example.com',
      phone: '8888888888',
      bloodGroup: null,
      education: 'MBA',
    });
  });

  it('rejects an email or phone already used by another franchisee', async () => {
    const deps = makeDeps();
    deps.repo.findOneByEmail.mockResolvedValue({ id: 7 });
    const service = makeService(deps);

    await expect(
      service.adminUpdateDetails(42, { email: 'other@example.com' }, superAdmin),
    ).rejects.toMatchObject({
      code: 'DUPLICATE_VALUE',
      details: {
        fields: { email: 'An account with this email already exists' },
      },
    });

    deps.repo.findOneByEmail.mockResolvedValue(null);
    deps.repo.findOneByPhone.mockResolvedValue({ id: 7 });
    await expect(
      service.adminUpdateDetails(42, { phone: '7777777777' }, superAdmin),
    ).rejects.toMatchObject({
      code: 'DUPLICATE_VALUE',
      details: {
        fields: { phone: 'An account with this phone already exists' },
      },
    });
    expect(deps.repo.update).not.toHaveBeenCalled();
  });

  it('allows re-submitting the franchisee’s own email unchanged', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.adminUpdateDetails(
      42,
      { email: 'jane@example.com' },
      superAdmin,
    );

    expect(deps.repo.findOneByEmail).not.toHaveBeenCalled();
    expect(deps.repo.update).toHaveBeenCalledTimes(1);
  });

  it('404s when the franchisee does not exist', async () => {
    const deps = makeDeps();
    deps.repo.findById.mockResolvedValue(null);
    const service = makeService(deps);

    await expect(
      service.adminUpdateDetails(404, { name: 'X' }, superAdmin),
    ).rejects.toMatchObject({ code: 'FRANCHISEE_NOT_FOUND' });
  });

  it('scopes staff admins to franchisees owning a franchise assigned to them', async () => {
    const deps = makeDeps();
    deps.franchiseRepo.findAllForFranchisee.mockResolvedValue([
      { assignedAdminId: 99 },
    ]);
    const service = makeService(deps);

    await expect(
      service.adminUpdateDetails(42, { name: 'X' }, staffAdmin),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    deps.franchiseRepo.findAllForFranchisee.mockResolvedValue([
      { assignedAdminId: 99 },
      { assignedAdminId: staffAdmin.sub },
    ]);
    await expect(
      service.adminUpdateDetails(42, { name: 'X' }, staffAdmin),
    ).resolves.toBeDefined();
  });
});
