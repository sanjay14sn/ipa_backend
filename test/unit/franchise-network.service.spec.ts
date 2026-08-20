import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';
import { FranchiseStatus, FranchiseType } from '@shared/enums/domain.enums';

function makeFranchise(overrides: Record<string, unknown> = {}) {
  return {
    id: 'fr-1',
    name: 'Franchise One',
    type: FranchiseType.Regular,
    status: FranchiseStatus.Pending,
    address: '123 Street',
    city: 'Kolkata',
    state: 'WB',
    pincode: '700001',
    franchiseeId: 11,
    approvedBy: null,
    approvedAt: null,
    rejectedBy: null,
    rejectedAt: null,
    rejectionReason: null,
    assignedAdminId: null,
    assignedAt: null,
    assignedByAdminId: null,
    createdAt: new Date('2026-01-10T00:00:00.000Z'),
    updatedAt: new Date('2026-01-11T00:00:00.000Z'),
    ...overrides,
  } as any;
}

function makeFranchisee(overrides: Record<string, unknown> = {}) {
  return {
    id: 11,
    name: 'Owner One',
    dob: '1990-01-01',
    bloodGroup: null,
    communicationAddress: '123 Street',
    phone: '9999999999',
    email: 'owner@example.com',
    education: null,
    occupation: null,
    reference: null,
    ...overrides,
  };
}

describe('FranchiseNetworkService admin program joins', () => {
  let service: FranchiseNetworkService;
  let franchiseRepo: {
    findApplicationsPaginated: jest.Mock;
    findAdminVisiblePaginated: jest.Mock;
    findById: jest.Mock;
  };
  let agreements: {
    listAgreementsByFranchiseIds?: jest.Mock;
  };
  let contractingReads: {
    listAgreementsByFranchiseIds: jest.Mock;
  };
  let franchiseeRepo: {
    findByIds: jest.Mock;
    findById: jest.Mock;
  };
  let receivables: {
    getSummariesForAgreementIds: jest.Mock;
  };

  beforeEach(() => {
    franchiseRepo = {
      findApplicationsPaginated: jest.fn(),
      findAdminVisiblePaginated: jest.fn(),
      findById: jest.fn(),
    };
    agreements = {};
    contractingReads = {
      listAgreementsByFranchiseIds: jest.fn(),
    };
    franchiseeRepo = {
      findByIds: jest.fn(),
      findById: jest.fn(),
    };
    receivables = {
      getSummariesForAgreementIds: jest.fn().mockResolvedValue(new Map()),
    };

    service = new FranchiseNetworkService(
      franchiseRepo as any,
      agreements as any,
      contractingReads as any,
      franchiseeRepo as any,
      { findByIds: jest.fn().mockResolvedValue([]) } as any,
      {} as any,
      {} as any,
      {} as any,
      receivables as any,
    {} as any, // studentReads
    {} as any, // ciReads
    {} as any, // orderReads
    {} as any, // programRequests
    {} as any, // sessions
    {} as any, // photoStorage
    );
  });

  it('enriches pending application rows with agreement data', async () => {
    franchiseRepo.findApplicationsPaginated.mockResolvedValue({
      rows: [makeFranchise()],
      total: 1,
      page: 1,
      limit: 20,
    });
    contractingReads.listAgreementsByFranchiseIds.mockResolvedValue([
      { franchiseId: 'fr-1', programId: 7, id: 501 },
    ]);
    franchiseeRepo.findByIds.mockResolvedValue([makeFranchisee()]);

    const result = await service.listApplicationsForAdmin({});

    expect(result.rows[0].franchise.agreements).toEqual([
      expect.objectContaining({ programName: 'Program' }),
    ]);
  });

  it('uses findAdminVisiblePaginated for all-admin and by-franchisee list calls', async () => {
    franchiseRepo.findAdminVisiblePaginated.mockResolvedValue({
      rows: [makeFranchise()],
      total: 1,
      page: 1,
      limit: 20,
    });
    contractingReads.listAgreementsByFranchiseIds.mockResolvedValue([]);
    franchiseeRepo.findByIds.mockResolvedValue([makeFranchisee()]);

    await service.listAllForAdmin({});
    await service.listFranchiseesWithFranchises({});

    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledTimes(2);
  });

  it('returns franchise detail for admin', async () => {
    franchiseRepo.findById.mockResolvedValue(makeFranchise());
    contractingReads.listAgreementsByFranchiseIds.mockResolvedValue([]);
    franchiseeRepo.findById.mockResolvedValue(makeFranchisee());

    const result = await service.getApplicationDetailForAdmin('fr-1');

    expect(result.franchise.id).toBe('fr-1');
    expect(result.franchise.name).toBe('Franchise One');
  });

  it('returns empty agreements array when franchise has no agreements', async () => {
    franchiseRepo.findApplicationsPaginated.mockResolvedValue({
      rows: [makeFranchise({ id: 'fr-2' })],
      total: 1,
      page: 1,
      limit: 20,
    });
    contractingReads.listAgreementsByFranchiseIds.mockResolvedValue([]);
    franchiseeRepo.findByIds.mockResolvedValue([makeFranchisee()]);

    const result = await service.listApplicationsForAdmin({});

    expect(result.rows[0].franchise.agreements).toEqual([]);
  });
});
