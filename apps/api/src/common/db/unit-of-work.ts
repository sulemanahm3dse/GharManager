import { Injectable } from '@nestjs/common';
import { type Prisma, type PrismaClient } from '@prisma/client';
import { PrismaService } from './prisma.service';

export type DbClient = PrismaClient | Prisma.TransactionClient;
export type TxClient = Prisma.TransactionClient;

@Injectable()
export class UnitOfWork {
  constructor(private readonly prisma: PrismaService) {}

  run<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(fn);
  }
}
