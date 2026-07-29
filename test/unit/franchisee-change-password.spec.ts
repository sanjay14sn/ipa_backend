import * as bcrypt from 'bcrypt';
import { FranchiseeAuthService } from '@partner-identity/application/services/franchisee-auth.service';

const CURRENT_HASH = bcrypt.hashSync('current-secret', 4);

function makeDeps(franchisee: Record<string, unknown> | null) {
  const franchiseeRepo = {
    findById: jest.fn().mockResolvedValue(franchisee),
    findOne: jest.fn().mockResolvedValue(franchisee),
    update: jest.fn().mockResolvedValue([1]),
  };
  const franchiseRepo = {
    findFirstApprovedForFranchisee: jest
      .fn()
      .mockResolvedValue({ id: 'FR-1', status: 'Approved' }),
  };
  const jwt = { sign: jest.fn(() => 'token'), verify: jest.fn(), decode: jest.fn() };
  const config = {
    get: jest.fn((key: string) =>
      key === 'session.secret' ? 'secret' : undefined,
    ),
  };
  const sessions = {
    create: jest.fn().mockResolvedValue(undefined),
    touch: jest.fn().mockResolvedValue(true),
    revoke: jest.fn().mockResolvedValue(undefined),
    revokeAllFor: jest.fn().mockResolvedValue(undefined),
  };
  return { franchiseeRepo, franchiseRepo, jwt, config, sessions };
}

function makeRes() {
  return { cookie: jest.fn(), clearCookie: jest.fn() };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new FranchiseeAuthService(
    d.franchiseeRepo as any,
    d.franchiseRepo as any,
    d.jwt as any,
    d.config as any,
    d.sessions as any,
  );
}

describe('FranchiseeAuthService.changePassword', () => {
  it('rejects a wrong current password with the invalid-credentials error and writes nothing', async () => {
    const deps = makeDeps({ id: 42, password: CURRENT_HASH });
    const service = makeService(deps);

    await expect(
      service.changePassword(
        { sub: 42, franchiseId: 'FR-1', role: 'franchisee' } as any,
        {
          currentPassword: 'wrong-guess',
          newPassword: 'brand-new-password',
        },
        makeRes() as any,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

    expect(deps.franchiseeRepo.update).not.toHaveBeenCalled();
    expect(deps.sessions.revokeAllFor).not.toHaveBeenCalled();
  });

  it('hashes the new password and clears mustChangePassword on success', async () => {
    const deps = makeDeps({ id: 42, password: CURRENT_HASH, mustChangePassword: true });
    const service = makeService(deps);
    const res = makeRes();

    const result = await service.changePassword(
      { sub: 42, franchiseId: 'FR-1', role: 'franchisee' } as any,
      { currentPassword: 'current-secret', newPassword: 'brand-new-password' },
      res as any,
    );

    expect(result).toEqual({ ok: true });
    expect(deps.franchiseeRepo.update).toHaveBeenCalledTimes(1);
    const [where, patch] = deps.franchiseeRepo.update.mock.calls[0];
    expect(where).toEqual({ id: 42 });
    expect(patch.mustChangePassword).toBe(false);
    // never stores the plaintext; stored value verifies against the new password
    expect(patch.password).not.toBe('brand-new-password');
    expect(bcrypt.compareSync('brand-new-password', patch.password)).toBe(true);
    // sessions opened with the old password die; the caller gets a fresh one
    expect(deps.sessions.revokeAllFor).toHaveBeenCalledWith('franchisee:42');
    expect(deps.sessions.create).toHaveBeenCalledTimes(1);
    expect(res.cookie).toHaveBeenCalled();
  });

  it('404s for an unknown franchisee', async () => {
    const deps = makeDeps(null);
    const service = makeService(deps);

    await expect(
      service.changePassword(
        { sub: 7, franchiseId: 'FR-1', role: 'franchisee' } as any,
        {
          currentPassword: 'x',
          newPassword: 'brand-new-password',
        },
        makeRes() as any,
      ),
    ).rejects.toMatchObject({ code: 'FRANCHISEE_NOT_FOUND' });
  });
});

describe('FranchiseeAuthService.ensureCredentialsIssued (legacy stamp only)', () => {
  it('stamps credentialsIssuedAt but NO LONGER clears mustChangePassword', async () => {
    const deps = makeDeps({
      id: 42,
      password: CURRENT_HASH,
      credentialsIssuedAt: null,
      mustChangePassword: true,
    });
    const service = makeService(deps);

    await (service as any).ensureCredentialsIssued(42);

    expect(deps.franchiseeRepo.update).toHaveBeenCalledTimes(1);
    const [, patch] = deps.franchiseeRepo.update.mock.calls[0];
    expect(patch.credentialsIssuedAt).toBeInstanceOf(Date);
    // The flag is cleared exclusively by an actual password change.
    expect('mustChangePassword' in patch).toBe(false);
  });
});

describe('FranchiseeAuthService.login response', () => {
  it('exposes mustChangePassword for the FE change-password gate', async () => {
    const deps = makeDeps({
      id: 42,
      password: CURRENT_HASH,
      credentialsIssuedAt: new Date(),
      mustChangePassword: true,
    });
    const service = makeService(deps);
    const res = makeRes();

    const result = await service.login(
      { email: 'jane@example.com', password: 'current-secret' } as any,
      res as any,
    );

    expect(result).toMatchObject({
      franchiseeId: 42,
      franchiseId: 'FR-1',
      role: 'franchisee',
      mustChangePassword: true,
    });
  });
});
