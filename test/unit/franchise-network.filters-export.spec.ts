import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';
import { FranchiseStatus, FranchiseType } from '@shared/enums/domain.enums';

function makeFranchise(overrides: Record<string, unknown> = {}) {
  return {
    id: 'fr-1',
    name: 'Franchise One',
    type: FranchiseType.Regular,
    status: FranchiseStatus.Approved,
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

describe('FranchiseNetworkService program/active-agreement filters + export', () => {
  let service: FranchiseNetworkService;
  let franchiseRepo: {
    findAdminVisiblePaginated: jest.Mock;
    findAdminVisibleAll: jest.Mock;
  };
  let contractingReads: {
    listAgreementsByFranchiseIds: jest.Mock;
    listFranchiseIdsWithAgreements: jest.Mock;
  };
  let franchiseeRepo: { findByIds: jest.Mock };

  beforeEach(() => {
    franchiseRepo = {
      findAdminVisiblePaginated: jest.fn().mockResolvedValue({
        rows: [makeFranchise()],
        total: 1,
        page: 1,
        limit: 20,
      }),
      findAdminVisibleAll: jest.fn().mockResolvedValue([makeFranchise()]),
    };
    contractingReads = {
      listAgreementsByFranchiseIds: jest.fn().mockResolvedValue([]),
      listFranchiseIdsWithAgreements: jest.fn(),
    };
    franchiseeRepo = { findByIds: jest.fn().mockResolvedValue([]) };

    service = new FranchiseNetworkService(
      franchiseRepo as any,
      {} as any,
      contractingReads as any,
      franchiseeRepo as any,
      { findByIds: jest.fn().mockResolvedValue([]) } as any,
      {} as any,
      {} as any,
      {} as any,
      { getSummariesForAgreementIds: jest.fn().mockResolvedValue(new Map()) } as any,
    {} as any, // studentReads
    {} as any, // ciReads
    {} as any, // orderReads
    {} as any, // programRequests
    {} as any, // sessions
    {} as any, // photoStorage
    );
  });

  it('applies no id scope when neither filter is set', async () => {
    await service.listAllForAdmin({});
    expect(contractingReads.listFranchiseIdsWithAgreements).not.toHaveBeenCalled();
    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledWith(
      {},
      {},
      undefined,
    );
  });

  it('program filter alone matches any-status agreements for the program', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue(['fr-1']);
    await service.listAllForAdmin({ programId: 7 });
    expect(contractingReads.listFranchiseIdsWithAgreements).toHaveBeenCalledWith({
      programId: 7,
      activeOnly: false,
    });
    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledWith(
      { programId: 7 },
      {},
      { includeIds: ['fr-1'] },
    );
  });

  it('hasActiveAgreement=yes alone includes ids with any active agreement', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue(['fr-1']);
    await service.listAllForAdmin({ hasActiveAgreement: 'yes' });
    expect(contractingReads.listFranchiseIdsWithAgreements).toHaveBeenCalledWith({
      programId: undefined,
      activeOnly: true,
    });
    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledWith(
      { hasActiveAgreement: 'yes' },
      {},
      { includeIds: ['fr-1'] },
    );
  });

  it('program + yes resolves same-row: active agreement FOR that program', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue(['fr-1']);
    await service.listAllForAdmin({ programId: 7, hasActiveAgreement: 'yes' });
    expect(contractingReads.listFranchiseIdsWithAgreements).toHaveBeenCalledTimes(1);
    expect(contractingReads.listFranchiseIdsWithAgreements).toHaveBeenCalledWith({
      programId: 7,
      activeOnly: true,
    });
  });

  it('program + no = has some agreement for the program minus active ones', async () => {
    contractingReads.listFranchiseIdsWithAgreements
      .mockResolvedValueOnce(['fr-1']) // active for program
      .mockResolvedValueOnce(['fr-1', 'fr-2']); // any for program
    await service.listAllForAdmin({ programId: 7, hasActiveAgreement: 'no' });
    expect(contractingReads.listFranchiseIdsWithAgreements).toHaveBeenNthCalledWith(
      1,
      { programId: 7, activeOnly: true },
    );
    expect(contractingReads.listFranchiseIdsWithAgreements).toHaveBeenNthCalledWith(
      2,
      { programId: 7 },
    );
    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledWith(
      { programId: 7, hasActiveAgreement: 'no' },
      {},
      { includeIds: ['fr-2'] },
    );
  });

  it('hasActiveAgreement=no alone excludes ids with active agreements', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue(['fr-9']);
    await service.listAllForAdmin({ hasActiveAgreement: 'no' });
    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledWith(
      { hasActiveAgreement: 'no' },
      {},
      { excludeIds: ['fr-9'] },
    );
  });

  it('hasActiveAgreement=no with zero active franchises applies no scope', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue([]);
    await service.listAllForAdmin({ hasActiveAgreement: 'no' });
    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledWith(
      { hasActiveAgreement: 'no' },
      {},
      undefined,
    );
  });

  it('short-circuits to an empty page when the include set is empty', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue([]);
    const result = await service.listAllForAdmin({ programId: 7, page: 3, limit: 10 });
    expect(result).toEqual({ rows: [], total: 0, page: 3, limit: 10 });
    expect(franchiseRepo.findAdminVisiblePaginated).not.toHaveBeenCalled();
  });

  it('merges staff-admin scoping with the id scope', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue(['fr-1']);
    await service.listAllForAdmin(
      { programId: 7 },
      { sub: 5, adminRole: 'staff' } as any,
    );
    expect(franchiseRepo.findAdminVisiblePaginated).toHaveBeenCalledWith(
      { programId: 7 },
      { assignedAdminId: 5 },
      { includeIds: ['fr-1'] },
    );
  });

  it('export uses the unpaginated repo read with the same scoping', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue(['fr-1']);
    const csv = await service.exportAllForAdminCsv(
      { programId: 7, hasActiveAgreement: 'yes' },
      { sub: 5, adminRole: 'staff' } as any,
    );
    expect(franchiseRepo.findAdminVisibleAll).toHaveBeenCalledWith(
      { programId: 7, hasActiveAgreement: 'yes' },
      { assignedAdminId: 5 },
      { includeIds: ['fr-1'] },
    );
    expect(csv).toContain('Franchise Name,');
    expect(csv).toContain('Franchise One');
  });

  it('export returns header-only CSV when filters match nothing', async () => {
    contractingReads.listFranchiseIdsWithAgreements.mockResolvedValue([]);
    const csv = await service.exportAllForAdminCsv({ programId: 7 });
    expect(franchiseRepo.findAdminVisibleAll).not.toHaveBeenCalled();
    expect(csv.trim().split('\r\n')).toHaveLength(1);
  });
});
