import { AdminAuthService } from '@platform-admin/application/services/admin-auth.service';

const NOW = new Date('2026-08-18T10:00:00.000Z');

function makeAdmin(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    name: 'Root',
    emailId: 'root@example.com',
    role: 'super',
    state: null,
    isActive: true,
    toursCompleted: {},
    ...overrides,
  } as any;
}

describe('AdminAuthService.markTourComplete', () => {
  let adminRepo: { findById: jest.Mock; updateToursCompleted: jest.Mock };
  let service: AdminAuthService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    adminRepo = {
      findById: jest.fn().mockResolvedValue(makeAdmin()),
      updateToursCompleted: jest.fn().mockResolvedValue(undefined),
    };
    service = new AdminAuthService(
      adminRepo as any,
      {} as any,
      {} as any,
      {} as any,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('records a first completion on an empty map', async () => {
    const result = await service.markTourComplete(1, {
      tourKey: 'dashboard-intro',
      version: 1,
    });

    const expected = {
      'dashboard-intro': { version: 1, completedAt: NOW.toISOString() },
    };
    expect(adminRepo.updateToursCompleted).toHaveBeenCalledWith(1, expected);
    expect(result).toEqual({ toursCompleted: expected });
  });

  it('adding a second tour key preserves the first', async () => {
    const existing = {
      'dashboard-intro': { version: 1, completedAt: '2026-08-01T00:00:00.000Z' },
    };
    adminRepo.findById.mockResolvedValue(makeAdmin({ toursCompleted: existing }));

    const result = await service.markTourComplete(1, {
      tourKey: 'orders-walkthrough',
      version: 2,
    });

    expect(result.toursCompleted).toEqual({
      ...existing,
      'orders-walkthrough': { version: 2, completedAt: NOW.toISOString() },
    });
    expect(adminRepo.updateToursCompleted).toHaveBeenCalledWith(
      1,
      result.toursCompleted,
    );
  });

  it('re-completing the same key overwrites its version and timestamp', async () => {
    adminRepo.findById.mockResolvedValue(
      makeAdmin({
        toursCompleted: {
          'dashboard-intro': {
            version: 1,
            completedAt: '2026-08-01T00:00:00.000Z',
          },
        },
      }),
    );

    const result = await service.markTourComplete(1, {
      tourKey: 'dashboard-intro',
      version: 3,
    });

    expect(result.toursCompleted).toEqual({
      'dashboard-intro': { version: 3, completedAt: NOW.toISOString() },
    });
  });

  it('tolerates a row whose column is still null/undefined', async () => {
    adminRepo.findById.mockResolvedValue(makeAdmin({ toursCompleted: null }));

    const result = await service.markTourComplete(1, {
      tourKey: 'dashboard-intro',
      version: 1,
    });

    expect(result.toursCompleted).toEqual({
      'dashboard-intro': { version: 1, completedAt: NOW.toISOString() },
    });
  });

  it('rejects an unknown admin without writing', async () => {
    adminRepo.findById.mockResolvedValue(null);

    await expect(
      service.markTourComplete(99, { tourKey: 'dashboard-intro', version: 1 }),
    ).rejects.toMatchObject({ code: 'ADMIN_NOT_FOUND' });
    expect(adminRepo.updateToursCompleted).not.toHaveBeenCalled();
  });
});
