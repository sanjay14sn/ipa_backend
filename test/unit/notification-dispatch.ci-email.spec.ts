import { Logger } from '@nestjs/common';
import { NotificationDispatchService } from '@communications/application/services/notification-dispatch.service';
import { NotificationType } from '@communications/domain/notification-types';

/**
 * Covers the recipient-resolution branch added for course-instructor mail: the
 * catalog can now address `{courseInstructorId}` and the dispatcher resolves it
 * through the COURSE_INSTRUCTOR_READER port.
 */
function makeService(input: {
  instructorEmail?: string | null;
  franchiseeEmail?: string | null;
} = {}) {
  const notifications = {
    send: jest.fn().mockResolvedValue(undefined),
    sendToAllAdmins: jest.fn().mockResolvedValue(undefined),
  };
  const mail = { sendMail: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn(() => 'http://portal') };
  const franchisees = {
    findById: jest.fn(async () => ({
      get: () => ({ email: input.franchiseeEmail ?? 'owner@example.com' }),
    })),
  };
  const courseInstructors = {
    findById: jest.fn(async (id: number) =>
      input.instructorEmail === undefined
        ? { id, email: 'ci@example.com' }
        : input.instructorEmail === null
          ? null
          : { id, email: input.instructorEmail },
    ),
  };
  const service = new NotificationDispatchService(
    notifications as any,
    mail as any,
    config as any,
    franchisees as any,
    courseInstructors as any,
  );
  return { service, notifications, mail, franchisees, courseInstructors };
}

const CI_EXPIRED_EVENT = {
  agreementId: 21,
  kind: 'CI',
  franchiseId: 'FR-1',
  franchiseeId: 9,
  programId: null,
  courseInstructorId: 42,
};

describe('NotificationDispatchService — course-instructor email resolution', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('resolves the instructor address through the reader port', async () => {
    const { service, mail, courseInstructors } = makeService();

    await service.dispatch(
      NotificationType.CI_AGREEMENT_EXPIRED,
      CI_EXPIRED_EVENT,
    );

    expect(courseInstructors.findById).toHaveBeenCalledWith(42);
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(mail.sendMail.mock.calls[0][0]).toBe('ci@example.com');
    expect(mail.sendMail.mock.calls[0][1]).toBe(
      'Your Ideal Play Abacus agreement has expired',
    );
  });

  it('sends nothing when the instructor has no address', async () => {
    const { service, mail } = makeService({ instructorEmail: '  ' });

    await service.dispatch(
      NotificationType.CI_AGREEMENT_EXPIRED,
      CI_EXPIRED_EVENT,
    );

    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('sends nothing when the instructor row is gone', async () => {
    const { service, mail } = makeService({ instructorEmail: null });

    await service.dispatch(
      NotificationType.CI_AGREEMENT_EXPIRED,
      CI_EXPIRED_EVENT,
    );

    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('still routes franchisee-addressed mail through the franchisee repository', async () => {
    const { service, mail, franchisees, courseInstructors } = makeService();

    await service.dispatch(NotificationType.AGREEMENT_EXPIRED, {
      agreementId: 11,
      franchiseId: 'FR-1',
      franchiseeId: 9,
      programId: null,
      courseInstructorId: null,
    });

    expect(franchisees.findById).toHaveBeenCalledWith(9);
    expect(courseInstructors.findById).not.toHaveBeenCalled();
    expect(mail.sendMail.mock.calls[0][0]).toBe('owner@example.com');
  });

  it('delivers the CI in-app row alongside the admin fanout', async () => {
    const { service, notifications } = makeService();

    await service.dispatch(
      NotificationType.CI_AGREEMENT_EXPIRED,
      CI_EXPIRED_EVENT,
    );

    expect(notifications.send).toHaveBeenCalledTimes(1);
    expect(notifications.send.mock.calls[0][0]).toMatchObject({
      recipientId: 42,
      recipientType: 'course-instructor',
      type: NotificationType.CI_AGREEMENT_EXPIRED,
    });
    expect(notifications.sendToAllAdmins).toHaveBeenCalledTimes(1);
  });

  it('mails the instructor for the advance warning too', async () => {
    const { service, mail } = makeService();

    await service.dispatch(NotificationType.CI_AGREEMENT_EXPIRING_SOON, {
      ...CI_EXPIRED_EVENT,
      expiresAt: '2026-09-30T00:00:00.000Z',
      daysRemaining: 7,
      thresholdDays: 7,
    });

    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(mail.sendMail.mock.calls[0][0]).toBe('ci@example.com');
    expect(mail.sendMail.mock.calls[0][1]).toContain('expires in 7 days');
  });
});
