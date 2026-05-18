import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';
import { FranchiseStatus, FranchiseType } from '@shared/enums/domain.enums';

function makeFranchise(overrides: Record<string, unknown> = {}) {
  return {
    id: 'fr-1',
    name: 'Franchise One',
    programId: 7,
    program: {
      id: 7,
      name: 'Flagship Program',
      code: 'FP',
      description: 'Main offering',
      isActive: true,
    },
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
    findApplicationsPaginatedWithProgram: jest.Mock;
    findAdminVisiblePaginatedWithProgram: jest.Mock;
    findByIdWithProgram: jest.Mock;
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
      findApplicationsPaginatedWithProgram: jest.fn(),
      findAdminVisiblePaginatedWithProgram: jest.fn(),
      findByIdWithProgram: jest.fn(),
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
      {} as any,
      receivables as any,
      {} as any,
    );
  });

  it('returns joined program data in pending applications rows', async () => {
    franchiseRepo.findApplicationsPaginatedWithProgram.mockResolvedValue({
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

    expect(result.rows[0].franchise.program).toEqual({
      id: 7,
      name: 'Flagship Program',
      code: 'FP',
      description: 'Main offering',
      isActive: true,
    });
    expect(result.rows[0].franchise.agreements).toEqual([
      expect.objectContaining({ programName: 'Program #7' }),
    ]);
  });

  it('returns joined program data in all-admin rows and by-franchisee rows', async () => {
    franchiseRepo.findAdminVisiblePaginatedWithProgram.mockResolvedValue({
      rows: [makeFranchise()],
      total: 1,
      page: 1,
      limit: 20,
    });
    contractingReads.listAgreementsByFranchiseIds.mockResolvedValue([]);
    franchiseeRepo.findByIds.mockResolvedValue([makeFranchisee()]);

    const allRows = await service.listAllForAdmin({});
    const byFranchiseeRows = await service.listFranchiseesWithFranchises({});
    const allProgram = allRows.rows[0].franchise.program as { name: string } | null;
    const byFranchiseeProgram = byFranchiseeRows.rows[0].franchise.program as {
      name: string;
    } | null;

    expect(allProgram?.name).toBe('Flagship Program');
    expect(byFranchiseeProgram?.name).toBe('Flagship Program');
    expect(franchiseRepo.findAdminVisiblePaginatedWithProgram).toHaveBeenCalledTimes(2);
  });

  it('returns joined program data in application detail', async () => {
    franchiseRepo.findByIdWithProgram.mockResolvedValue(makeFranchise());
    contractingReads.listAgreementsByFranchiseIds.mockResolvedValue([]);
    franchiseeRepo.findById.mockResolvedValue(makeFranchisee());

    const result = await service.getApplicationDetailForAdmin('fr-1');
    const program = result.franchise.program as { name: string } | null;

    expect(program?.name).toBe('Flagship Program');
  });

  it('returns null program when the franchise has no program relation', async () => {
    franchiseRepo.findApplicationsPaginatedWithProgram.mockResolvedValue({
      rows: [makeFranchise({ id: 'fr-2', programId: null, program: null })],
      total: 1,
      page: 1,
      limit: 20,
    });
    contractingReads.listAgreementsByFranchiseIds.mockResolvedValue([]);
    franchiseeRepo.findByIds.mockResolvedValue([makeFranchisee()]);

    const result = await service.listApplicationsForAdmin({});

    expect(result.rows[0].franchise.programId).toBeNull();
    expect(result.rows[0].franchise.program).toBeNull();
  });
});
