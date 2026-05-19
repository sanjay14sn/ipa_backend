import { FranchiseMapper } from '@franchise-network/infrastructure/mappers/franchise.mapper';
import { FranchiseStatus, FranchiseType } from '@shared/enums/domain.enums';

describe('FranchiseMapper', () => {
  it('maps a franchise model to a read dto', () => {
    const dto = FranchiseMapper.toReadDto({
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
    } as any);

    expect(dto.id).toBe('fr-1');
    expect(dto.name).toBe('Franchise One');
    expect(dto.type).toBe(FranchiseType.Regular);
    expect(dto.status).toBe(FranchiseStatus.Pending);
    expect(dto.city).toBe('Kolkata');
    expect(dto.state).toBe('WB');
    expect(dto.franchiseeId).toBe(11);
  });

  it('maps nullable fields correctly', () => {
    const dto = FranchiseMapper.toReadDto({
      id: 'fr-2',
      name: 'Franchise Two',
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
      assignedAdminId: null,
      assignedAt: null,
      assignedByAdminId: null,
      createdAt: undefined,
      updatedAt: undefined,
    } as any);

    expect(dto.address).toBeNull();
    expect(dto.pincode).toBeNull();
    expect(dto.approvedBy).toBeNull();
    expect(dto.rejectionReason).toBeNull();
    expect(dto.assignedAdminId).toBeNull();
  });
});
