import { Module, forwardRef } from '@nestjs/common';
import { JwtTokenService } from '../../common/auth/jwt.service';
import { CsrfGuard } from '../../common/auth/csrf.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthController } from './controllers/auth.controller';
import { AuthTokensRepository } from './repositories/auth-tokens.repository';
import { SessionsRepository } from './repositories/sessions.repository';
import { UsersRepository } from './repositories/users.repository';
import { AuthService } from './services/auth.service';
import { SessionService } from './services/session.service';
import { UsersModule } from '../users/users.module';
import { HouseholdsRepository } from '../households/repositories/households.repository';

@Module({
  imports: [forwardRef(() => UsersModule)],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionService,
    UsersRepository,
    SessionsRepository,
    AuthTokensRepository,
    HouseholdsRepository,
    JwtTokenService,
    JwtAuthGuard,
    CsrfGuard,
  ],
  exports: [
    AuthService,
    SessionService,
    UsersRepository,
    SessionsRepository,
    JwtTokenService,
    JwtAuthGuard,
    CsrfGuard,
  ],
})
export class AuthModule {}
