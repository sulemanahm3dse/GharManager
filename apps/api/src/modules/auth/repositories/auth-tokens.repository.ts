import { Injectable } from '@nestjs/common';
import { type AuthToken, type AuthTokenType } from '@prisma/client';
import { type DbClient } from '../../../common/db/unit-of-work';
import { PrismaService } from '../../../common/db/prisma.service';

@Injectable()
export class AuthTokensRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: {
      id: string;
      userId: string;
      type: AuthTokenType;
      tokenHash: string;
      expiresAt: Date;
    },
    db: DbClient = this.prisma,
  ): Promise<AuthToken> {
    return db.authToken.create({ data });
  }

  findByHash(tokenHash: string, db: DbClient = this.prisma): Promise<AuthToken | null> {
    return db.authToken.findUnique({ where: { tokenHash } });
  }

  markUsed(id: string, db: DbClient = this.prisma): Promise<AuthToken> {
    return db.authToken.update({
      where: { id },
      data: { usedAt: new Date() },
    });
  }

  invalidateOpenTokens(
    userId: string,
    type: AuthTokenType,
    db: DbClient = this.prisma,
  ) {
    return db.authToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: new Date() },
    });
  }
}
