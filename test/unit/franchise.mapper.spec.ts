import { FranchiseMapper } from '@franchise-network/infrastructure/mappers/franchise.mapper';
import { FranchiseStatus, FranchiseType } from '@shared/enums/domain.enums';

describe('FranchiseMapper', () => {
  it('maps joined program details into the franchise read dto', () => {
    const dto = FranchiseMapper.toReadDto({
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
    } as any);

    expect(dto.programId).toBe(7);
    expect(dto.program).toEqual({
      id: 7,
      name: 'Flagship Program',
      code: 'FP',
      description: 'Main offering',
      isActive: true,
    });
  });

  it('returns program as null when no joined program is present', () => {
    const dto = FranchiseMapper.toReadDto({
      id: 'fr-2',
      name: 'Franchise Two',
      programId: null,
      type: FranchiseType.Regular,
      status: FranchiseStatus.Pending,
      address: null,
      city: 'Kolkata',
      state: 'WB',
      pincode: null,
      franchiseeId: 12,
      approvedBy: null,
      approvedAt: null,
      rejectedBy: null,
      rejectedAt: null,
      rejectionReason: null,
      createdAt: undefined,
      updatedAt: undefined,
    } as any);

    expect(dto.programId).toBeNull();
    expect(dto.program).toBeNull();
  });
});
