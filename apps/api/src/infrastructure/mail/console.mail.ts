import { Injectable, Logger } from '@nestjs/common';
import { type MailMessage, type MailService } from './mail.port';

@Injectable()
export class ConsoleMailService implements MailService {
  private readonly logger = new Logger(ConsoleMailService.name);

  isConfigured(): boolean {
    return true;
  }

  async send(message: MailMessage): Promise<void> {
    this.logger.log(
      JSON.stringify({
        type: 'mail.dev',
        to: message.to,
        subject: message.subject,
        text: message.text,
      }),
    );
  }
}
