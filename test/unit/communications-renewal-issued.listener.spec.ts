import { Logger } from '@nestjs/common';
import { CommunicationsEventListener } from '@communications/application/listeners/communications.listener';
import { NotificationType } from '@communications/domain/notification-types';
import { AgreementKind, AgreementOrigin } from '@shared/enums/domain.enums';

/**
 * AGREEMENT_ISSUED serves three different facts, and the branch matters:
 * CI issuance, initial franchise issuance (already announced via DRAFT_READY),
 * and renewal issuance — which had NO franchisee-facing notification at all, so
 * a renewal could sit unsigned with the franchisee never told.
 */
function makeListener() {
  const dispatcher = { dispatch: jest.fn().mockResolvedValue(undefined) };
  const listener = new CommunicationsEventListener(dispatcher as any);
  return { listener, dispatcher };
}

const event = (overrides: Record<string, unknown> = {}) =>
  ({
    agreementId: 30,
    kind: AgreementKind.FRANCHISE,
    origin: AgreementOrigin.RENEWAL,
    franchiseId: 'FR-1',
    franchiseeId: 9,
    programId: 4,
    courseInstructorId: null,
    supersedesId: 21,
    franchiseName: 'Alpha Centre',
    programName: 'Junior Abacus',
    ...overrides,
  }) as any;

describe('CommunicationsEventListener — agreement issued', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'error').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it('notifies the franchisee when a RENEWAL is issued', async () => {
    const { listener, dispatcher } = makeListener();

    await listener.onAgreementIssued(event());

    expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);
    expect(dispatcher.dispatch).toHaveBeenCalledWith(
      NotificationType.AGREEMENT_RENEWAL_ISSUED,
      expect.objectContaining({ agreementId: 30, supersedesId: 21 }),
    );
  });

  it('stays silent on INITIAL franchise issuance — DRAFT_READY already covers it', async () => {
    const { listener, dispatcher } = makeListener();

    await listener.onAgreementIssued(event({ origin: AgreementOrigin.NEW }));

    expect(dispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('still routes CI issuance to the CI type', async () => {
    const { listener, dispatcher } = makeListener();

    await listener.onAgreementIssued(
      event({ kind: AgreementKind.CI, courseInstructorId: 7 }),
    );

    expect(dispatcher.dispatch).toHaveBeenCalledWith(
      NotificationType.CI_AGREEMENT_ISSUED,
      expect.objectContaining({ courseInstructorId: 7 }),
    );
  });

  it('swallows a dispatch failure so the outbox row is not retried forever', async () => {
    const { listener, dispatcher } = makeListener();
    dispatcher.dispatch.mockRejectedValue(new Error('mail down'));

    await expect(listener.onAgreementIssued(event())).resolves.toBeUndefined();
  });
});
