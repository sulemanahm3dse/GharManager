import { Injectable } from '@nestjs/common';
import {
  type CalendarQuery,
  ErrorCodes,
  MAX_CALENDAR_RANGE_DAYS,
} from '@gharmanager/shared';
import { type HouseholdContext } from '../../../common/context/household-context';
import { PrismaService } from '../../../common/db/prisma.service';
import { DomainError } from '../../../common/errors/domain-error';
import { addDays, fromDbDate, toDbDate } from '../../expenses/domain/expense-date';
import { formatMoney } from '../../expenses/mappers/expense.mapper';
import { ReminderOccurrencesRepository } from '../repositories/reminder-occurrences.repository';

export type CalendarEventDto = {
  date: string;
  type: 'BILL_DUE' | 'RECURRING_PLANNED' | 'MAINTENANCE_DUE' | 'SHOPPING_PLANNED' | 'REMINDER';
  title: string;
  entityType: string;
  entityId: string;
  amount: string | null;
  status: string;
  isOverdue: boolean;
};

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly occurrences: ReminderOccurrencesRepository,
  ) {}

  async list(ctx: HouseholdContext, query: CalendarQuery) {
    const days =
      Math.round(
        (toDbDate(query.to).getTime() - toDbDate(query.from).getTime()) / (24 * 60 * 60 * 1000),
      ) + 1;
    if (days > MAX_CALENDAR_RANGE_DAYS) {
      throw new DomainError(
        ErrorCodes.RANGE_TOO_LARGE,
        `Calendar range may be at most ${MAX_CALENDAR_RANGE_DAYS} days`,
        422,
        { maxDays: MAX_CALENDAR_RANGE_DAYS },
      );
    }

    const events: CalendarEventDto[] = [];
    const today = ctx.today;
    const from = toDbDate(query.from);
    const to = toDbDate(query.to);

    const bills = await this.prisma.utilityBill.findMany({
      where: {
        householdId: ctx.householdId,
        status: { in: ['OPEN', 'PARTIALLY_PAID'] },
        dueDate: { gte: from, lte: to },
      },
      include: {
        account: { select: { nickname: true } },
      },
    });
    for (const bill of bills) {
      const due = fromDbDate(bill.dueDate);
      events.push({
        date: due,
        type: 'BILL_DUE',
        title: bill.account.nickname,
        entityType: 'UTILITY_BILL',
        entityId: bill.id,
        amount: formatMoney(bill.amountDue),
        status: bill.status,
        isOverdue: due < today,
      });
    }

    const planned = await this.prisma.recurringOccurrence.findMany({
      where: {
        householdId: ctx.householdId,
        status: 'PLANNED',
        scheduledDate: { gte: from, lte: to },
      },
      include: {
        recurringExpense: { select: { name: true, amount: true } },
      },
    });
    for (const occ of planned) {
      events.push({
        date: fromDbDate(occ.scheduledDate),
        type: 'RECURRING_PLANNED',
        title: occ.recurringExpense.name,
        entityType: 'RECURRING_OCCURRENCE',
        entityId: occ.id,
        amount: formatMoney(occ.plannedAmount),
        status: occ.status,
        isOverdue: false,
      });
    }

    const tasks = await this.prisma.maintenanceTask.findMany({
      where: {
        householdId: ctx.householdId,
        status: 'PENDING',
        dueDate: { gte: from, lte: to },
      },
    });
    for (const task of tasks) {
      const due = fromDbDate(task.dueDate);
      events.push({
        date: due,
        type: 'MAINTENANCE_DUE',
        title: task.title,
        entityType: 'MAINTENANCE_TASK',
        entityId: task.id,
        amount: task.estimatedCost != null ? formatMoney(task.estimatedCost) : null,
        status: task.status,
        isOverdue: due < today,
      });
    }

    const lists = await this.prisma.shoppingList.findMany({
      where: {
        householdId: ctx.householdId,
        status: 'OPEN',
        plannedFor: { gte: from, lte: to },
      },
    });
    for (const list of lists) {
      if (!list.plannedFor) continue;
      events.push({
        date: fromDbDate(list.plannedFor),
        type: 'SHOPPING_PLANNED',
        title: list.name,
        entityType: 'SHOPPING_LIST',
        entityId: list.id,
        amount: null,
        status: list.status,
        isOverdue: false,
      });
    }

    const fromTs = new Date(`${query.from}T00:00:00.000Z`);
    const toTs = new Date(`${query.to}T23:59:59.999Z`);
    const customOccs = await this.occurrences.listPendingInRange(
      ctx.householdId,
      fromTs,
      toTs,
    );
    for (const occ of customOccs) {
      events.push({
        date: occ.scheduledFor.toISOString().slice(0, 10),
        type: 'REMINDER',
        title: occ.reminder.title,
        entityType: 'REMINDER',
        entityId: occ.reminder.id,
        amount: null,
        status: occ.reminder.status,
        isOverdue: false,
      });
    }

    events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
    return { data: events };
  }

  /** Next 7 days (today..today+6) for dashboard widget. */
  upcomingWeek(ctx: HouseholdContext) {
    const to = addDays(ctx.today, 6);
    return this.list(ctx, { from: ctx.today as never, to: to as never });
  }
}
