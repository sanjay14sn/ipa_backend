import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

type Attachment = {
  filename: string;
  content: Buffer | string;
};

type SendMailOptions = {
  attachments?: Attachment[];
  /**
   * Internal-team copies for this mail (category routing lives in the
   * dispatcher). When omitted, the legacy archive copy applies instead.
   */
  bcc?: string[];
};

/**
 * Every outbound mail is copied here so the team has a real inbox archive —
 * the Resend dashboard is not somewhere you can search or reply from.
 * Override with MAIL_ARCHIVE_BCC; set it empty to switch the copy off.
 */
const DEFAULT_ARCHIVE_BCC = 'contact@playabacusindia.com';

@Injectable()
export class MailService {
  private resend: Resend;
  private readonly apiKey: string;
  private readonly archiveBcc: string;
  private readonly log = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('RESEND_API_KEY') ?? '';
    this.resend = new Resend(this.apiKey);
    this.archiveBcc = (
      this.config.get<string>('MAIL_ARCHIVE_BCC') ?? DEFAULT_ARCHIVE_BCC
    ).trim();
    this.log.log(
      `MailService initialized with ${
        this.apiKey ? 'configured' : 'missing'
      } Resend credentials${
        this.archiveBcc ? ` | archive copy: ${this.archiveBcc}` : ''
      }`,
    );
  }

  async sendMail(
    to: string,
    subject: string,
    html: string,
    options?: SendMailOptions,
  ): Promise<void> {
    const from =
      this.config.get<string>('MAIL_FROM') || 'onboarding@resend.dev';

    if (!this.apiKey) {
      throw new Error('[MailService] RESEND_API_KEY is not configured');
    }

    this.log.log(
      `Sending mail via Resend | toDomain: ${this.emailDomain(
        to,
      )} | from: ${from} | subject: "${subject}"`,
    );

    const attachments = options?.attachments?.map((a) => ({
      filename: a.filename,
      content: Buffer.isBuffer(a.content)
        ? a.content.toString('base64')
        : Buffer.from(a.content).toString('base64'),
    }));

    // BCC rather than a second send: the copy lands in the internal inbox in one
    // API call, and the recipient never sees the internal address in their
    // headers. A caller-supplied list wins over the archive fallback — an empty
    // list (category disabled via env) means no copy, not the archive. Any
    // address equal to the recipient is skipped, so it never duplicates.
    let bcc: string | string[] | undefined;
    const toNorm = to.trim().toLowerCase();
    if (options?.bcc) {
      const seen = new Set<string>();
      const list = options.bcc
        .map((a) => a.trim())
        .filter((a) => {
          const key = a.toLowerCase();
          if (!a || key === toNorm || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      bcc = list.length ? list : undefined;
    } else {
      bcc =
        this.archiveBcc && this.archiveBcc.toLowerCase() !== toNorm
          ? this.archiveBcc
          : undefined;
    }

    const { data, error } = await this.resend.emails.send({
      from,
      to,
      subject,
      html,
      ...(bcc ? { bcc } : {}),
      ...(attachments?.length ? { attachments } : {}),
    });

    if (error) {
      this.log.error(`Resend rejected the email: ${JSON.stringify(error)}`);
      throw new Error(`[MailService] Resend error: ${error.message}`);
    }

    this.log.log(`Mail sent successfully | Resend id: ${data?.id ?? 'unknown'}`);
  }

  private emailDomain(to: string): string {
    return to.split('@')[1] ?? 'unknown';
  }
}
