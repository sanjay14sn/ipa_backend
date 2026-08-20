import * as bcrypt from 'bcrypt';
import { FranchiseeService } from '@partner-identity/application/services/franchisee.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { FranchiseStatus } from '@shared/enums/domain.enums';

function makeDeps(
  franchise: Record<string, unknown> | null,
  franchisee: Record<string, unknown> | null = {
    id: 42,
    name: 'Jane Doe',
    email: 'jane@example.com',
  },
) {
  const repo = {
    findById: jest.fn().mockResolvedValue(franchisee),
    update: jest.fn().mockResolvedValue([1]),
  };
  const franchiseRepo = { findById: jest.fn().mockResolvedValue(franchise) };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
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

const superAdmin = { sub: 1, adminRole: 'super' } as any;

describe('FranchiseeService.adminResendCredentials', () => {
  it('sets the admin-typed password and publishes FRANCHISEE_CREDENTIALS_ISSUED bare', async () => {
    const deps = makeDeps({
      id: 'FR-1',
      status: FranchiseStatus.Approved,
      franchiseeId: 42,
      assignedAdminId: null,
    });
    const service = makeService(deps);

    const result = await service.adminResendCredentials('FR-1', 'ReplacementPass123', superAdmin);

    expect(result).toEqual({ ok: true });

    // admin-typed password stored as a bcrypt hash + issued stamp. The
    // reissued password is final — there is no self-service rotation to force.
    expect(deps.repo.update).toHaveBeenCalledTimes(1);
    const [where, patch] = deps.repo.update.mock.calls[0];
    expect(where).toEqual({ id: 42 });
    expect(patch.credentialsIssuedAt).toBeInstanceOf(Date);
    expect(patch.mustChangePassword).toBe(false);
    expect(bcrypt.compareSync('ReplacementPass123', patch.password)).toBe(true);

    // published via the bare EventPublisher (plaintext never rides the outbox)
    expect(deps.events.publish).toHaveBeenCalledTimes(1);
    const [eventName, payload] = deps.events.publish.mock.calls[0];
    expect(eventName).toBe(DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED);
    expect(payload).toMatchObject({
      franchiseId: 'FR-1',
      franchiseeId: 42,
      franchiseeName: 'Jane Doe',
      franchiseeEmail: 'jane@example.com',
    });
    // the emailed plaintext matches the stored hash
    expect(bcrypt.compareSync(payload.plainPassword, patch.password)).toBe(
      true,
    );
  });

  // S2. This route is the documented recovery valve for a lost or compromised
  // login, so rotating the hash without revoking left the attacker's existing
  // session alive until the absolute JWT cap.
  it('revokes every live session of the franchisee', async () => {
    const deps = makeDeps({
      id: 'FR-1',
      status: FranchiseStatus.Approved,
      franchiseeId: 42,
      assignedAdminId: null,
    });
    const service = makeService(deps);

    await service.adminResendCredentials('FR-1', 'ReplacementPass123', superAdmin);

    expect(deps.sessions.revokeAllFor).toHaveBeenCalledWith('franchisee:42');
  });

  it('still issues credentials when the session store is down', async () => {
    const deps = makeDeps({
      id: 'FR-1',
      status: FranchiseStatus.Approved,
      franchiseeId: 42,
      assignedAdminId: null,
    });
    deps.sessions.revokeAllFor.mockRejectedValue(new Error('redis down'));
    const service = makeService(deps);

    await expect(
      service.adminResendCredentials('FR-1', 'ReplacementPass123', superAdmin),
    ).resolves.toEqual({ ok: true });
    // The password is already committed and the mail must still go out —
    // rolling back on a store blip would strand the franchisee instead.
    expect(deps.events.publish).toHaveBeenCalledTimes(1);
  });

  it('does not revoke when the request is rejected', async () => {
    const deps = makeDeps({
      id: 'FR-1',
      status: FranchiseStatus.Pending,
      franchiseeId: 42,
      assignedAdminId: null,
    });
    const service = makeService(deps);

    await expect(
      service.adminResendCredentials('FR-1', 'ReplacementPass123', superAdmin),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(deps.sessions.revokeAllFor).not.toHaveBeenCalled();
  });

  it('throws INVALID_STATE for a non-Approved franchise and touches nothing', async () => {
    const deps = makeDeps({
      id: 'FR-1',
      status: FranchiseStatus.Pending,
      franchiseeId: 42,
      assignedAdminId: null,
    });
    const service = makeService(deps);

    await expect(
      service.adminResendCredentials('FR-1', 'ReplacementPass123', superAdmin),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(deps.repo.update).not.toHaveBeenCalled();
    expect(deps.events.publish).not.toHaveBeenCalled();
  });

  it('404s when the franchise does not exist', async () => {
    const deps = makeDeps(null);
    const service = makeService(deps);

    await expect(
      service.adminResendCredentials('FR-404', 'ReplacementPass123', superAdmin),
    ).rejects.toMatchObject({ code: 'FRANCHISE_NOT_FOUND' });
  });

  it('forbids a staff admin not assigned to the franchise', async () => {
    const deps = makeDeps({
      id: 'FR-1',
      status: FranchiseStatus.Approved,
      franchiseeId: 42,
      assignedAdminId: 99,
    });
    const service = makeService(deps);

    await expect(
      service.adminResendCredentials('FR-1', 'ReplacementPass123', {
        sub: 2,
        adminRole: 'staff',
      } as any),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(deps.repo.update).not.toHaveBeenCalled();
  });

  it('has no idempotency tombstone: a second resend regenerates again (manual recovery valve)', async () => {
    const deps = makeDeps({
      id: 'FR-1',
      status: FranchiseStatus.Approved,
      franchiseeId: 42,
      assignedAdminId: null,
    });
    const service = makeService(deps);

    await service.adminResendCredentials('FR-1', 'ReplacementPass123', superAdmin);
    await service.adminResendCredentials('FR-1', 'ReplacementPass123', superAdmin);

    expect(deps.repo.update).toHaveBeenCalledTimes(2);
    expect(deps.events.publish).toHaveBeenCalledTimes(2);
  });
});
