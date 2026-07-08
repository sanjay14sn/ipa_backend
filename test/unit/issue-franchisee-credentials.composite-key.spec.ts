import { IssueFranchiseeCredentialsListener } from '@partner-identity/application/listeners/issue-franchisee-credentials.listener';
import { AgreementDraftReadyEvent } from '@shared/events/domain-events.classes';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeDeps() {
  const franchisees = {
    findById: jest.fn().mockResolvedValue({
      id: 42,
      name: 'Jane Doe',
      email: 'jane@example.com',
      credentialsIssuedAt: null,
    }),
    update: jest.fn().mockResolvedValue([1]),
  };
  const events = { publish: jest.fn().mockResolvedValue(undefined) };
  const idempotency = {
    recordOnce: jest.fn().mockResolvedValue(true),
  };
  return { franchisees, events, idempotency };
}

function makeListener(d: ReturnType<typeof makeDeps>) {
  return new IssueFranchiseeCredentialsListener(
    d.franchisees as any,
    d.events as any,
    d.idempotency as any,
  );
}

describe('IssueFranchiseeCredentialsListener composite tombstone key (F8)', () => {
  it('keys the tombstone on franchiseId:franchiseeId so a reactivated identity with a NEW franchise re-issues', async () => {
    const deps = makeDeps();
    const listener = makeListener(deps);

    await listener.handleAgreementDraftReady(
      new AgreementDraftReadyEvent('FR-2', 42, 7),
    );

    expect(deps.idempotency.recordOnce).toHaveBeenCalledWith(
      DomainEvent.AGREEMENT_DRAFT_READY,
      'FR-2:42',
    );
    // credentials issued + email event published
    expect(deps.franchisees.update).toHaveBeenCalledTimes(1);
    expect(deps.events.publish).toHaveBeenCalledTimes(1);
  });

  it('same franchise + franchisee pair replay is a no-op (tombstone hit)', async () => {
    const deps = makeDeps();
    deps.idempotency.recordOnce.mockResolvedValue(false);
    const listener = makeListener(deps);

    await listener.handleAgreementDraftReady(
      new AgreementDraftReadyEvent('FR-2', 42, 7),
    );

    expect(deps.franchisees.findById).not.toHaveBeenCalled();
    expect(deps.franchisees.update).not.toHaveBeenCalled();
    expect(deps.events.publish).not.toHaveBeenCalled();
  });

  it('still refuses to double-issue when credentialsIssuedAt is already set (second franchise, same account)', async () => {
    const deps = makeDeps();
    deps.franchisees.findById.mockResolvedValue({
      id: 42,
      name: 'Jane Doe',
      email: 'jane@example.com',
      credentialsIssuedAt: new Date(),
    });
    const listener = makeListener(deps);

    await listener.handleAgreementDraftReady(
      new AgreementDraftReadyEvent('FR-3', 42, 8),
    );

    expect(deps.franchisees.update).not.toHaveBeenCalled();
    expect(deps.events.publish).not.toHaveBeenCalled();
  });
});
