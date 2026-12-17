import { Prisma, type PrismaClient } from '@prisma/client';

export type TxOrClient = PrismaClient | Prisma.TransactionClient;

/**
 * Claim pending spike jobs with FOR UPDATE SKIP LOCKED.
 * Real Phase 3 runners copy this pattern with a tagged `$queryRaw` and a fixed table name.
 */
export async function claimSpikeJobs(
  tx: TxOrClient,
  limit: number,
): Promise<{ id: string }[]> {
  return tx.$queryRaw<{ id: string }[]>(
    Prisma.sql`
      SELECT id FROM "_spike_jobs"
      WHERE status = 'PENDING'
      ORDER BY id
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    `,
  );
}
