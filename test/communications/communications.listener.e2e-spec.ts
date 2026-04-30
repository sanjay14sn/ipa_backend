import { ConfigService } from '@nestjs/config';
import { MailService } from '@infra/mail/mail.service';
import { FranchiseeRepository } from '@partner-identity/infrastructure/repositories/franchisee.repository';
import { CommunicationsEventListener } from '@communications/application/listeners/communications.listener';
import { ReceivablesInstallmentOverdueEvent } from '@shared/events/domain-events.classes';

describe('CommunicationsEventListener overdue installment mail', () => {
  it('sends an email when an installment goes past due date', async () => {
    const mail = {
      sendMail: jest.fn().mockResolvedValue(undefined),
    };
    const config = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'franchiseeLoginUrl') {
          return 'http://localhost:3000/login';
        }
        return undefined;
      }),
    };
    const franchisees = {
      findById: jest.fn().mockResolvedValue({
        get: () => ({ email: 'owner@example.com' }),
      }),
    };
    const listener = new CommunicationsEventListener(
      mail as unknown as MailService,
      config as unknown as ConfigService,
      franchisees as unknown as FranchiseeRepository,
    );

    await listener.onInstallmentOverdue(
      new ReceivablesInstallmentOverdueEvent(
        91,
        501,
        'FR-501',
        77,
        1001,
        'Installment 2',
        new Date('2026-04-15T00:00:00.000Z'),
        3,
      ),
    );

    expect(franchisees.findById).toHaveBeenCalledWith(77);
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(mail.sendMail).toHaveBeenCalledWith(
      'owner@example.com',
      'Installment overdue',
      expect.stringContaining('Installment 2'),
    );
    expect(mail.sendMail).toHaveBeenCalledWith(
      'owner@example.com',
      'Installment overdue',
      expect.stringContaining('Days past due:</strong> 3'),
    );
  });

  it('does not send an email when the franchisee has no email address', async () => {
    const mail = {
      sendMail: jest.fn().mockResolvedValue(undefined),
    };
    const config = {
      get: jest.fn(),
    };
    const franchisees = {
      findById: jest.fn().mockResolvedValue({
        get: () => ({ email: '   ' }),
      }),
    };
    const listener = new CommunicationsEventListener(
      mail as unknown as MailService,
      config as unknown as ConfigService,
      franchisees as unknown as FranchiseeRepository,
    );

    await listener.onInstallmentOverdue(
      new ReceivablesInstallmentOverdueEvent(
        91,
        501,
        'FR-501',
        77,
        1001,
        'Installment 2',
        new Date('2026-04-15T00:00:00.000Z'),
        3,
      ),
    );

    expect(mail.sendMail).not.toHaveBeenCalled();
  });
});
