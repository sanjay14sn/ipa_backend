import { AdminService } from '@platform-admin/application/services/admin.service';

const STAFF = {
  id: 5,
  name: 'Staff Admin',
  emailId: 'staff@ipa.local',
  phone: '9990001111',
  role: 'staff',
  state: 'MH',
  isActive: true,
};

function makeDeps(admin: Record<string, unknown> | null = STAFF) {
  const adminRepo = {
    findById: jest.fn().mockResolvedValue(admin),
    findOne: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue([1]),
  };
  const transactions = { run: jest.fn() };
  const warehouses = {};
  const sessions = { revokeAllFor: jest.fn().mockResolvedValue(undefined) };
  return { adminRepo, transactions, warehouses, sessions };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new AdminService(
    d.adminRepo as any,
    d.transactions as any,
    d.warehouses as any,
    d.sessions as any,
  );
}

/**
 * S1/S2. Login refuses an inactive admin, but SessionGuardBase never re-reads
 * the admin row — it validates the JWT and re-arms the sliding idle window. So
 * a deactivated admin kept full access, renewed on every request, bounded only
 * by SESSION_TTL_HOURS. Same for a password rotated to lock someone out.
 */
describe('AdminService.update — session revocation', () => {
  it('revokes every live session when isActive flips to false', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.update(5, { isActive: false } as any);

    expect(deps.sessions.revokeAllFor).toHaveBeenCalledWith('admin:5');
  });

  it('revokes when an admin-initiated password reset lands', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.update(5, { password: 'BrandNewPass1' } as any);

    expect(deps.sessions.revokeAllFor).toHaveBeenCalledWith('admin:5');
    const [, patch] = deps.adminRepo.update.mock.calls[0];
    expect(patch.password).toEqual(expect.any(String));
    expect(patch.password).not.toBe('BrandNewPass1');
  });

  it('does not revoke on an unrelated edit', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.update(5, { phone: '9998887777' } as any);

    expect(deps.sessions.revokeAllFor).not.toHaveBeenCalled();
  });

  it('does not revoke when the admin is re-activated', async () => {
    const deps = makeDeps({ ...STAFF, isActive: false });
    const service = makeService(deps);

    await service.update(5, { isActive: true } as any);

    expect(deps.sessions.revokeAllFor).not.toHaveBeenCalled();
  });

  it('ignores a blank password rather than revoking for a no-op', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    await service.update(5, { password: '   ' } as any);

    expect(deps.sessions.revokeAllFor).not.toHaveBeenCalled();
    const [, patch] = deps.adminRepo.update.mock.calls[0];
    expect(patch.password).toBeUndefined();
  });

  it('still completes the update when the session store is down', async () => {
    const deps = makeDeps();
    deps.sessions.revokeAllFor.mockRejectedValue(new Error('redis down'));
    const service = makeService(deps);

    await expect(
      service.update(5, { isActive: false } as any),
    ).resolves.toMatchObject({ id: 5 });
    expect(deps.adminRepo.update).toHaveBeenCalledTimes(1);
  });

  it('leaves sessions alone when the update is rejected outright', async () => {
    const deps = makeDeps({ ...STAFF, role: 'super' });
    const service = makeService(deps);

    // A super admin's status cannot be changed — rejected before any write.
    await expect(
      service.update(5, { isActive: false } as any),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(deps.adminRepo.update).not.toHaveBeenCalled();
    expect(deps.sessions.revokeAllFor).not.toHaveBeenCalled();
  });
});
