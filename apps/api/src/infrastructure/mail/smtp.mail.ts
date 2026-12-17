import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { type MailMessage, type MailService } from './mail.port';

/**
 * SMTP adapter skeleton. Wire nodemailer (or similar) when FEATURE_EMAIL=true
 * and SMTP_* env vars are set. Until then ConsoleMailService is used.
 */
@Injectable()
export class SmtpMailService implements MailService {
  private readonly logger = new Logger(SmtpMailService.name);

  constructor(private readonly config: AppConfigService) {}

  isConfigured(): boolean {
    const { host, from } = this.config.smtp;
    return Boolean(host && from);
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.isConfigured()) {
      throw new Error('SMTP is not configured');
    }
    // Phase 1+: send via SMTP transport. For Phase 0 we log intent only.
    this.logger.log(
      JSON.stringify({
        type: 'mail.smtp.queued',
        to: message.to,
        subject: message.subject,
        host: this.config.smtp.host,
      }),
    );
  }
}
