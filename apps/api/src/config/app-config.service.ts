import { Injectable } from '@nestjs/common';
import { type Env, loadEnv } from './env.schema';

@Injectable()
export class AppConfigService {
  private readonly env: Env;

  constructor() {
    this.env = loadEnv();
  }

  get nodeEnv() {
    return this.env.NODE_ENV;
  }

  get isProduction() {
    return this.env.NODE_ENV === 'production';
  }

  get port() {
    return this.env.PORT;
  }

  get databaseUrl() {
    return this.env.DATABASE_URL;
  }

  get webOrigin() {
    return this.env.WEB_ORIGIN;
  }

  get storageRoot() {
    return this.env.STORAGE_ROOT;
  }

  get jwtAccessSecret() {
    return this.env.JWT_ACCESS_SECRET;
  }

  get jwtRefreshSecret() {
    return this.env.JWT_REFRESH_SECRET;
  }

  get throttleTtlMs() {
    return this.env.THROTTLE_TTL_MS;
  }

  get throttleLimit() {
    return this.env.THROTTLE_LIMIT;
  }

  get features() {
    return {
      email: this.env.FEATURE_EMAIL,
      push: this.env.FEATURE_PUSH,
      ocr: this.env.FEATURE_OCR,
    };
  }

  get smtp() {
    return {
      host: this.env.SMTP_HOST,
      port: this.env.SMTP_PORT,
      user: this.env.SMTP_USER,
      pass: this.env.SMTP_PASS,
      from: this.env.SMTP_FROM,
    };
  }

  get vapid() {
    return {
      publicKey: this.env.VAPID_PUBLIC_KEY ?? null,
      privateKey: this.env.VAPID_PRIVATE_KEY ?? null,
    };
  }
}
