import { AgreementExpiryService } from '@contracting/application/services/agreement-expiry.service';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeDeps() {
  const callOrder: string[] = [];
  const agreementRepo = {
    findExpiryCandidates: jest.fn().mockResolvedValue([]),
    bulkExpire: jest.fn(async () => {
      callOrder.push('bulkExpire:agreement');
    }),
  };
  const ciAgreementRepo = {
    findExpiryCandidates: jest.fn().mockResolvedValue([]),
    bulkExpire: jest.fn(async () => {
      callOrder.push('bulkExpire:ci');
    }),
  };
  const outbox = {
    publish: jest.fn(
      async (input: {
        eventName: string;
        aggregateName: string;
        aggregateId: number;
        payload: Record<string, unknown>;
      }) => {
        callOrder.push(`publish:${input.eventName}`);
        return { id: 1 };
      },
    ),
  };
  return { agreementRepo, ciAgreementRepo, outbox, callOrder };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new AgreementExpiryService(
    d.agreementRepo as any,
    d.ciAgreementRepo as any,
    d.outbox as any,
  );
}

describe('AgreementExpiryService — expiry publishes durable events (F31)', () => {
  it('publishes one AGREEMENT_EXPIRED and one CI_AGREEMENT_EXPIRED per candidate, after bulkExpire', async () => {
    const deps = makeDeps();
    deps.agreementRepo.findExpiryCandidates.mockResolvedValue([
      { id: 11, franchiseId: 'FR-1', franchiseeId: 42, programId: 3 },
      { id: 12, franchiseId: 'FR-2', franchiseeId: 43, programId: null },
    ]);
    deps.ciAgreementRepo.findExpiryCandidates.mockResolvedValue([
      { id: 21, courseInstructorId: 9, franchiseId: 'FR-1' },
    ]);
    const service = makeService(deps);

    const result = await service.runDailyExpiry(new Date('2026-07-08'));

    expect(result.agreementsExpired).toBe(2);
    expect(result.ciAgreementsExpired).toBe(1);

    // bulkExpire still receives plain id lists
    expect(deps.agreementRepo.bulkExpire).toHaveBeenCalledWith([11, 12]);
    expect(deps.ciAgreementRepo.bulkExpire).toHaveBeenCalledWith([21]);

    // one durable event per expired row
    expect(deps.outbox.publish).toHaveBeenCalledTimes(3);
    const byName = (name: string) =>
      deps.outbox.publish.mock.calls
        .map((c) => c[0])
        .filter((input) => input.eventName === name);

    const agreementEvents = byName(DomainEvent.AGREEMENT_EXPIRED);
    expect(agreementEvents).toHaveLength(2);
    expect(agreementEvents[0]).toMatchObject({
      aggregateName: 'agreement',
      aggregateId: 11,
      payload: {
        agreementId: 11,
        franchiseId: 'FR-1',
        franchiseeId: 42,
        programId: 3,
      },
    });
    expect(agreementEvents[1].payload).toMatchObject({
      agreementId: 12,
      programId: null,
    });

    const ciEvents = byName(DomainEvent.CI_AGREEMENT_EXPIRED);
    expect(ciEvents).toHaveLength(1);
    expect(ciEvents[0]).toMatchObject({
      aggregateName: 'ci-agreement',
      aggregateId: 21,
      payload: {
        ciAgreementId: 21,
        courseInstructorId: 9,
        franchiseId: 'FR-1',
      },
    });

    // events publish only AFTER both bulkExpire writes
    const firstPublish = deps.callOrder.findIndex((c) => c.startsWith('publish:'));
    expect(deps.callOrder.indexOf('bulkExpire:agreement')).toBeLessThan(firstPublish);
    expect(deps.callOrder.indexOf('bulkExpire:ci')).toBeLessThan(firstPublish);
  });

  it('publishes nothing when there are no candidates', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    const result = await service.runDailyExpiry();

    expect(result.agreementsExpired).toBe(0);
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });
});
