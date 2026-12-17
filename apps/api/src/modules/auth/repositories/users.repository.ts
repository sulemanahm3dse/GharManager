import { Injectable } from '@nestjs/common';
import { type User, type UserStatus } from '@prisma/client';
import { type DbClient } from '../../../common/db/unit-of-work';
import { PrismaService } from '../../../common/db/prisma.service';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: {
      id: string;
      email: string;
      passwordHash: string;
      fullName: string;
      termsAcceptedAt: Date;
    },
    db: DbClient = this.prisma,
  ): Promise<User> {
    return db.user.create({ data });
  }

  findByEmail(email: string, db: DbClient = this.prisma): Promise<User | null> {
    return db.user.findUnique({ where: { email } });
  }

  findById(id: string, db: DbClient = this.prisma): Promise<User | null> {
    return db.user.findUnique({ where: { id } });
  }

  updateProfile(
    id: string,
    data: { fullName?: string; phone?: string | null; locale?: string },
    db: DbClient = this.prisma,
  ): Promise<User> {
    return db.user.update({ where: { id }, data });
  }

  updatePassword(id: string, passwordHash: string, db: DbClient = this.prisma): Promise<User> {
    return db.user.update({ where: { id }, data: { passwordHash } });
  }

  markEmailVerified(id: string, db: DbClient = this.prisma): Promise<User> {
    return db.user.update({
      where: { id },
      data: { emailVerifiedAt: new Date() },
    });
  }

  setStatus(id: string, status: UserStatus, db: DbClient = this.prisma): Promise<User> {
    return db.user.update({ where: { id }, data: { status } });
  }

  scheduleDeletion(id: string, scheduledFor: Date, db: DbClient = this.prisma): Promise<User> {
    return db.user.update({
      where: { id },
      data: {
        status: 'PENDING_DELETION',
        deletionScheduledAt: scheduledFor,
      },
    });
  }

  cancelDeletion(id: string, db: DbClient = this.prisma): Promise<User> {
    return db.user.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        deletionScheduledAt: null,
      },
    });
  }
}
