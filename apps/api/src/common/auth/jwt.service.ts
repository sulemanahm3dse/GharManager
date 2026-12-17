import { Injectable } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { AppConfigService } from '../../config/app-config.service';

export type AccessPayload = {
  sub: string;
  sid: string;
  typ: 'access';
};

@Injectable()
export class JwtTokenService {
  constructor(private readonly config: AppConfigService) {}

  signAccess(userId: string, sessionId: string): string {
    const payload: AccessPayload = { sub: userId, sid: sessionId, typ: 'access' };
    return jwt.sign(payload, this.config.jwtAccessSecret, { expiresIn: '15m' });
  }

  verifyAccess(token: string): AccessPayload {
    const decoded = jwt.verify(token, this.config.jwtAccessSecret) as AccessPayload;
    if (decoded.typ !== 'access') {
      throw new Error('Invalid token type');
    }
    return decoded;
  }
}
