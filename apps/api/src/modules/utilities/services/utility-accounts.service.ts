import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CreateUtilityAccountInput,
  ErrorCodes,
  type UpdateUtilityAccountInput,
  type UtilityAccountListQuery,
  type UtilityType,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { type DbClient, UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { addDays, fromDbDate, shiftMonths } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { MAX_ACTIVE_UTILITY_ACCOUNTS } from '../domain/bill-rules';
import { costPerUnitTrend, seasonalInsight } from '../domain/analysis-insights';
import { buildAnalysisSeries, READING_TOLERANCE_DAYS, seriesAverage } from '../domain/consumption';
import {
  formatUnits,
  toAccountDto,
  toAccountSnapshot,
  toReadingPoint,
} from '../mappers/utility.mapper';
import { MeterReadingsRepository } from '../repositories/meter-readings.repository';
import {
  type AccountWithRelations,
  type AccountWriteData,
  UtilityAccountsRepository,
} from '../repositories/utility-accounts.repository';
import { UtilityBillsRepository } from '../repositories/utility-bills.repository';
import { UtilityProvidersRepository } from '../repositories/utility-providers.repository';

/** Extra history loaded before the analysis window for year-ago and trailing comparisons. */
const ANALYSIS_LOOKBACK_MONTHS = 12;
const MAX_ANALYSIS_READINGS = 5000;

function invalidReference(field: string) {
  return new DomainError(ErrorCodes.INVALID_REFERENCE, 'Invalid reference', 422, { field });
}

function categoryInactive(reason: string) {
  return new DomainError(ErrorCodes.CATEGORY_INACTIVE, 'Category is inactive', 422, {
    field: 'expenseCategoryId',
    reason,
  });
}

function accountExists(existingAccountId?: string) {
  return DomainError.conflict(ErrorCodes.ACCOUNT_EXISTS, 'An account with this number already exists', {
    field: 'accountNumber',
    ...(existingAccountId ? { existingAccountId } : {}),
  });
}

function providerXorIssue() {
  return DomainError.validation('Provide exactly one of providerId or customProviderName', {
    field: 'providerId',
  });
}

@Injectable()
export class UtilityAccountsService {
  constructor(
    private readonly accounts: UtilityAccountsRepository,
    private readonly providers: UtilityProvidersRepository,
    private readonly categories: ExpenseCategoriesRepository,
    private readonly bills: UtilityBillsRepository,
    private readonly readings: MeterReadingsRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(ctx: HouseholdContext, query: UtilityAccountListQuery) {
    const rows = await this.accounts.list(ctx.householdId, query);
    return { data: rows.map(toAccountDto) };
  }

  async get(ctx: HouseholdContext, accountId: string) {
    return toAccountDto(await this.findOr404(ctx.householdId, accountId));
  }

  /** UTL-04, doc 06 section 4. */
  async create(ctx: HouseholdContext, body: CreateUtilityAccountInput) {
    if (body.providerId && body.customProviderName) throw providerXorIssue();

    try {
      return await this.uow.run(async (tx) => {
        if (body.providerId) {
          await this.assertProviderUsable(ctx.householdId, body.providerId, body.utilityType, tx);
        }
        const expenseCategoryId = body.expenseCategoryId
          ? await this.assertCategoryUsable(ctx.householdId, body.expenseCategoryId, tx)
          : await this.defaultCategoryId(ctx.householdId, body.utilityType, tx);

        const active = await this.accounts.countActive(ctx.householdId, tx);
        if (active >= MAX_ACTIVE_UTILITY_ACCOUNTS) {
          throw DomainError.conflict(ErrorCodes.ACCOUNT_LIMIT_REACHED, 'Utility account limit reached', {
            limit: MAX_ACTIVE_UTILITY_ACCOUNTS,
          });
        }
        if (body.providerId && body.accountNumber) {
          const dup = await this.accounts.findActiveByProviderNumber(
            ctx.householdId,
            body.providerId,
            body.accountNumber,
            undefined,
            tx,
          );
          if (dup) throw accountExists(dup.id);
        }

        const id = uuidv7();
        const created = await this.accounts.create(
          {
            id,
            householdId: ctx.householdId,
            utilityType: body.utilityType,
            providerId: body.providerId ?? null,
            customProviderName: body.customProviderName ?? null,
            nickname: body.nickname,
            accountNumber: body.accountNumber ?? null,
            meterNumber: body.meterNumber ?? null,
            unit: body.unit ?? null,
            expenseCategoryId,
            notes: body.notes ?? null,
          },
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'UTILITY_ACCOUNT_CREATED',
            entityType: 'utility_account',
            entityId: id,
            after: toAccountSnapshot(created),
          },
          tx,
        );
        return toAccountDto(created);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw accountExists();
      throw err;
    }
  }

  /** UTL-06 */
  async update(ctx: HouseholdContext, accountId: string, body: UpdateUtilityAccountInput) {
    try {
      return await this.uow.run(async (tx) => {
        if (!(await this.accounts.lockForUpdate(ctx.householdId, accountId, tx))) {
          throw DomainError.notFound();
        }
        const existing = await this.findOr404(ctx.householdId, accountId, tx);
        const before = toAccountSnapshot(existing);
        const next: AccountWriteData = { ...before };

        if (body.utilityType !== undefined) next.utilityType = body.utilityType;
        if (body.providerId !== undefined) next.providerId = body.providerId;
        if (body.customProviderName !== undefined) next.customProviderName = body.customProviderName;
        // Choosing one provider form clears the other unless the caller set both explicitly.
        if (body.providerId && body.customProviderName === undefined) next.customProviderName = null;
        if (body.customProviderName && body.providerId === undefined) next.providerId = null;
        if (body.nickname !== undefined) next.nickname = body.nickname;
        if (body.accountNumber !== undefined) next.accountNumber = body.accountNumber;
        if (body.meterNumber !== undefined) next.meterNumber = body.meterNumber;
        if (body.unit !== undefined) next.unit = body.unit;
        if (body.expenseCategoryId !== undefined) next.expenseCategoryId = body.expenseCategoryId;
        if (body.notes !== undefined) next.notes = body.notes;

        const changed = (Object.keys(next) as (keyof AccountWriteData)[]).filter(
          (k) => next[k] !== before[k],
        );
        if (changed.length === 0) throw new DomainError(ErrorCodes.NO_CHANGES, 'No changes', 422);

        if (Boolean(next.providerId) === Boolean(next.customProviderName)) throw providerXorIssue();

        if (changed.includes('utilityType')) {
          const bills = await this.accounts.countBills(ctx.householdId, accountId, tx);
          if (bills > 0) {
            throw new DomainError(
              ErrorCodes.TYPE_LOCKED,
              'Utility type cannot change once bills exist',
              422,
              { field: 'utilityType', bills },
            );
          }
        }
        if (next.providerId && (changed.includes('providerId') || changed.includes('utilityType'))) {
          await this.assertProviderUsable(ctx.householdId, next.providerId, next.utilityType, tx);
        }
        if (changed.includes('expenseCategoryId')) {
          await this.assertCategoryUsable(ctx.householdId, next.expenseCategoryId, tx);
        }
        if (
          !existing.archivedAt &&
          next.providerId &&
          next.accountNumber &&
          (changed.includes('providerId') || changed.includes('accountNumber'))
        ) {
          const dup = await this.accounts.findActiveByProviderNumber(
            ctx.householdId,
            next.providerId,
            next.accountNumber,
            accountId,
            tx,
          );
          if (dup) throw accountExists(dup.id);
        }

        const patch = Object.fromEntries(changed.map((k) => [k, next[k]])) as Partial<AccountWriteData>;
        const updated = await this.accounts.update(accountId, patch, tx);
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'UTILITY_ACCOUNT_UPDATED',
            entityType: 'utility_account',
            entityId: accountId,
            before: Object.fromEntries(changed.map((k) => [k, before[k]])),
            after: Object.fromEntries(changed.map((k) => [k, next[k]])),
          },
          tx,
        );
        return toAccountDto(updated);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw accountExists();
      throw err;
    }
  }

  /** UTL-07: archiving an already archived account is a no-op. */
  async archive(ctx: HouseholdContext, accountId: string) {
    return this.uow.run(async (tx) => {
      if (!(await this.accounts.lockForUpdate(ctx.householdId, accountId, tx))) {
        throw DomainError.notFound();
      }
      const existing = await this.findOr404(ctx.householdId, accountId, tx);
      if (existing.archivedAt) return toAccountDto(existing);

      const openBills = await this.accounts.countOpenBills(ctx.householdId, accountId, tx);
      if (openBills > 0) {
        throw DomainError.conflict(
          ErrorCodes.ACCOUNT_HAS_OPEN_BILLS,
          'Settle or void open bills before archiving',
          { openBills },
        );
      }
      const updated = await this.accounts.update(
        accountId,
        { archivedAt: this.clock.now(), isActive: false },
        tx,
      );
      await this.audit.record(
        {
          householdId: ctx.householdId,
          actorUserId: ctx.userId,
          action: 'UTILITY_ACCOUNT_ARCHIVED',
          entityType: 'utility_account',
          entityId: accountId,
          before: { archived: false },
          after: { archived: true },
        },
        tx,
      );
      return toAccountDto(updated);
    });
  }

  /** UTL-08, doc 06 section 9. Billed figures here are never spending (BR-RPT-3). */
  async analysis(ctx: HouseholdContext, accountId: string, months: number) {
    const account = await this.findOr404(ctx.householdId, accountId);
    const windowStart = shiftMonths(ctx.today, -months);
    const loadFrom = shiftMonths(windowStart, -ANALYSIS_LOOKBACK_MONTHS);

    const bills = await this.bills.listForAnalysis(ctx.householdId, accountId, loadFrom);
    const earliest = bills[0] ? fromDbDate(bills[0].billingPeriodStart) : loadFrom;
    const readings = await this.readings.list(
      ctx.householdId,
      accountId,
      { from: addDays(earliest, -READING_TOLERANCE_DAYS) },
      MAX_ANALYSIS_READINGS,
    );

    const series = buildAnalysisSeries(
      bills.map((b) => ({
        id: b.id,
        billingPeriodStart: fromDbDate(b.billingPeriodStart),
        billingPeriodEnd: fromDbDate(b.billingPeriodEnd),
        amountDue: formatMoney(b.amountDue),
        unitsConsumed: formatUnits(b.unitsConsumed),
        isUnusuallyHigh: b.isUnusuallyHigh,
      })),
      readings.map(toReadingPoint),
    ).filter((p) => p.periodEnd >= windowStart);

    return {
      accountId,
      unit: account.unit,
      months,
      from: windowStart,
      to: ctx.today,
      series,
      average: seriesAverage(series),
      insights: {
        costPerUnitTrend: costPerUnitTrend(series),
        seasonal: seasonalInsight(series),
        metrics: { billed: 'Billed', units: 'Units', costPerUnit: 'Billed' },
      },
    };
  }

  private async findOr404(
    householdId: string,
    accountId: string,
    db?: DbClient,
  ): Promise<AccountWithRelations> {
    const account = await this.accounts.findById(householdId, accountId, db);
    if (!account) throw DomainError.notFound();
    return account;
  }

  /** Provider must be global or this household's, active, and of the account's type. */
  private async assertProviderUsable(
    householdId: string,
    providerId: string,
    utilityType: UtilityType,
    db: DbClient,
  ) {
    const provider = await this.providers.findVisible(householdId, providerId, db);
    if (!provider || !provider.isActive || provider.utilityType !== utilityType) {
      throw invalidReference('providerId');
    }
  }

  private async assertCategoryUsable(householdId: string, categoryId: string, db: DbClient) {
    const category = await this.categories.findById(householdId, categoryId, db);
    if (!category) throw invalidReference('expenseCategoryId');
    if (!category.isActive || category.archivedAt) throw categoryInactive('ARCHIVED');
    return category.id;
  }

  /** Default category is the one whose `system_key` equals the utility type. */
  private async defaultCategoryId(householdId: string, utilityType: UtilityType, db: DbClient) {
    const category = await this.accounts.findDefaultCategory(householdId, utilityType, db);
    if (!category) throw categoryInactive('DEFAULT_MISSING');
    if (!category.isActive || category.archivedAt) throw categoryInactive('DEFAULT_ARCHIVED');
    return category.id;
  }
}
