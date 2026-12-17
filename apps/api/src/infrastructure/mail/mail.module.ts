import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { ConsoleMailService } from './console.mail';
import { MAIL_SERVICE } from './mail.port';
import { SmtpMailService } from './smtp.mail';

@Global()
@Module({
  providers: [
    ConsoleMailService,
    SmtpMailService,
    {
      provide: MAIL_SERVICE,
      inject: [AppConfigService, ConsoleMailService, SmtpMailService],
      useFactory: (
        config: AppConfigService,
        consoleMail: ConsoleMailService,
        smtpMail: SmtpMailService,
      ) => {
        if (config.features.email && smtpMail.isConfigured()) {
          return smtpMail;
        }
        return consoleMail;
      },
    },
  ],
  exports: [MAIL_SERVICE, ConsoleMailService, SmtpMailService],
})
export class MailModule {}
