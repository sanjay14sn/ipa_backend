import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

type Attachment = {
  filename: string;
  content: Buffer | string;
};

type SendMailOptions = {
  attachments?: Attachment[];
};

@Injectable()
export class MailService {
  private resend: Resend;
  private readonly apiKey: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey =
      this.config.get<string>('RESEND_API_KEY') ||
      'REDACTED';
    this.resend = new Resend(this.apiKey);
  }

  async sendMail(
    to: string,
    subject: string,
    html: string,
    options?: SendMailOptions,
  ): Promise<void> {
    const from =
      this.config.get<string>('MAIL_FROM') || 'onboarding@resend.dev';

    const attachments = options?.attachments?.map((a) => ({
      filename: a.filename,
      content: Buffer.isBuffer(a.content)
        ? a.content.toString('base64')
        : Buffer.from(a.content).toString('base64'),
    }));

    const { error } = await this.resend.emails.send({
      from,
      to,
      subject,
      html,
      ...(attachments?.length ? { attachments } : {}),
    });

    if (error) {
      throw new Error(`[MailService] Resend error: ${error.message}`);
    }
  }
}
