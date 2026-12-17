import { Injectable, Logger } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { PrismaService } from '../../../common/db/prisma.service';
import { fromDbDate } from '../../expenses/domain/expense-date';
import { HouseholdsRepository } from '../../households/repositories/households.repository';
import { NotificationPreferencesRepository } from '../../notifications/repositories/notification-preferences.repository';
import { RecurringOccurrencesRepository } from '../../recurring/repositories/recurring-occurrences.repository';
import { UtilityBillsRepository } from '../../utilities/repositories/utility-bills.repository';
import { customOccurrenceTimes } from '../domain/custom-occurrences';
import { ReminderOccurrencesRepository } from '../repositories/reminder-occurrences.repository';
import { RemindersRepository } from '../repositories/reminders.repository';
import { addDaysToDateOnly } from './reminder-time';

@Injectable()
export class ReminderSyncService {
  private readonly logger = new Logger(ReminderSyncService.name);

  constructor(
    private readonly reminders: RemindersRepository,
    private readonly occurrences: ReminderOccurrencesRepository,
    private readonly bills: UtilityBillsRepository,
    private readonly recurring: RecurringOccurrencesRepository,
    private readonly prefs: NotificationPreferencesRepository,
    private readonly households: HouseholdsRepository,
    private readonly prisma: PrismaService,
  ) {}

  async syncHousehold(householdId: string, today: string): Promise<void> {
    const members = await this.households.listMembers(householdId, 'ACTIVE');
    const ownerOrAdmin = members.find((m) => m.role === 'OWNER' || m.role === 'ADMIN');
    if (!ownerOrAdmin) return;

    const leadDays = await this.prefs.leadDaysForHousehold(householdId);
    const billIds = await this.syncBills(householdId, today, leadDays, ownerOrAdmin.id);
    const recurringIds = await this.syncRecurring(householdId, today, ownerOrAdmin.id);
    const maintenanceIds = await this.syncMaintenance(
      householdId,
      today,
      ownerOrAdmin.id,
    );
    const groceryIds = await this.syncGrocery(householdId, today, ownerOrAdmin.id);
    await this.syncCustomRecurring(householdId, today);
    await this.completeOrphans(householdId, {
      bills: billIds,
      recurring: recurringIds,
      maintenance: maintenanceIds,
      grocery: groceryIds,
    });
  }

  async syncAllActive(today: string): Promise<void> {
    const open = await this.bills.listHouseholdIdsWithOpenBills();
    const planned = await this.recurring.listHouseholdIdsWithPlanned();
    const maint = await this.prisma.maintenanceTask.findMany({
      where: { status: 'PENDING' },
      select: { householdId: true },
      distinct: ['householdId'],
    });
    const grocery = await this.prisma.shoppingList.findMany({
      where: { status: 'OPEN', plannedFor: { not: null } },
      select: { householdId: true },
      distinct: ['householdId'],
    });
    const custom = await this.prisma.reminder.findMany({
      where: { type: 'CUSTOM', status: 'ACTIVE', recurrenceUnit: { not: null } },
      select: { householdId: true },
      distinct: ['householdId'],
    });
    const system = await this.prisma.reminder.findMany({
      where: {
        status: 'ACTIVE',
        type: { not: 'CUSTOM' },
        household: { deletedAt: null },
      },
      select: { householdId: true },
      distinct: ['householdId'],
    });
    const ids = [
      ...new Set([
        ...open.map((r) => r.householdId),
        ...planned.map((r) => r.householdId),
        ...maint.map((r) => r.householdId),
        ...grocery.map((r) => r.householdId),
        ...custom.map((r) => r.householdId),
        ...system.map((r) => r.householdId),
      ]),
    ];
    for (const id of ids) {
      try {
        await this.syncHousehold(id, today);
      } catch (err) {
        this.logger.warn(`Sync failed for ${id}: ${(err as Error).message}`);
      }
    }
  }

  private async syncBills(
    householdId: string,
    today: string,
    leadDays: number,
    createdByMemberId: string,
  ): Promise<Set<string>> {
    const bills = await this.bills.listOpenBills(householdId);
    const ids = new Set<string>();
    for (const bill of bills) {
      const due = fromDbDate(bill.dueDate);
      const fireDate = addDaysToDateOnly(due, -leadDays);
      const fireAt = fireAtKarachi(fireDate < today ? today : fireDate);

      let reminder = await this.reminders.findByEntity(
        householdId,
        'UTILITY_BILL',
        bill.id,
        'UTILITY_BILL_DUE',
      );
      const title = `Bill due: ${bill.account.nickname}`;
      const body = `Due ${due}`;

      if (!reminder) {
        reminder = await this.reminders.create({
          id: uuidv7(),
          householdId,
          type: 'UTILITY_BILL_DUE',
          title,
          body,
          entityType: 'UTILITY_BILL',
          entityId: bill.id,
          fireAt,
          leadDays,
          nextFireAt: fireAt,
          createdByMemberId,
        });
      } else {
        await this.reminders.updateFire(reminder.id, {
          fireAt,
          nextFireAt: fireAt,
          leadDays,
          title,
          body,
        });
      }

      await this.occurrences.upsert({
        id: uuidv7(),
        householdId,
        reminderId: reminder.id,
        scheduledFor: fireAt,
      });
      ids.add(bill.id);
    }
    return ids;
  }

  private async syncRecurring(
    householdId: string,
    today: string,
    createdByMemberId: string,
  ): Promise<Set<string>> {
    const until = addDaysToDateOnly(today, 14);
    const planned = await this.recurring.listPlannedUntil(householdId, until, 100);
    const ids = new Set<string>();
    for (const occ of planned) {
      const scheduled = fromDbDate(occ.scheduledDate);
      const fireAt = fireAtKarachi(scheduled < today ? today : scheduled);
      let reminder = await this.reminders.findByEntity(
        householdId,
        'RECURRING_OCCURRENCE',
        occ.id,
        'RECURRING_EXPENSE',
      );
      const title = `Confirm: ${occ.recurringExpense.name}`;
      const body = `Scheduled ${scheduled}`;

      if (!reminder) {
        reminder = await this.reminders.create({
          id: uuidv7(),
          householdId,
          type: 'RECURRING_EXPENSE',
          title,
          body,
          entityType: 'RECURRING_OCCURRENCE',
          entityId: occ.id,
          fireAt,
          leadDays: 0,
          nextFireAt: fireAt,
          createdByMemberId,
        });
      } else {
        await this.reminders.updateFire(reminder.id, { fireAt, nextFireAt: fireAt, title, body });
      }

      await this.occurrences.upsert({
        id: uuidv7(),
        householdId,
        reminderId: reminder.id,
        scheduledFor: fireAt,
      });
      ids.add(occ.id);
    }
    return ids;
  }

  /** A39: 7 days before + on due date for PENDING maintenance tasks. */
  private async syncMaintenance(
    householdId: string,
    today: string,
    createdByMemberId: string,
  ): Promise<Set<string>> {
    const tasks = await this.prisma.maintenanceTask.findMany({
      where: { householdId, status: 'PENDING' },
    });
    const ids = new Set<string>();
    for (const task of tasks) {
      const due = fromDbDate(task.dueDate);
      for (const lead of [7, 0]) {
        const fireDate = addDaysToDateOnly(due, -lead);
        if (fireDate < today && lead === 7) continue;
        const fireAt = fireAtKarachi(fireDate < today ? today : fireDate);
        const entityKey = lead === 7 ? 'MAINTENANCE_LEAD' : 'MAINTENANCE_DUE';
        let reminder = await this.reminders.findByEntity(
          householdId,
          entityKey,
          task.id,
          'MAINTENANCE',
        );
        const title =
          lead === 7
            ? `Maintenance in 7 days: ${task.title}`
            : `Maintenance due: ${task.title}`;
        const body = `Due ${due}`;

        if (!reminder) {
          reminder = await this.reminders.create({
            id: uuidv7(),
            householdId,
            type: 'MAINTENANCE',
            title,
            body,
            entityType: entityKey,
            entityId: task.id,
            audience: 'HOUSEHOLD',
            fireAt,
            leadDays: lead,
            nextFireAt: fireAt,
            createdByMemberId,
          });
        } else {
          await this.reminders.updateFire(reminder.id, {
            fireAt,
            nextFireAt: fireAt,
            leadDays: lead,
            title,
            body,
          });
        }

        await this.occurrences.upsert({
          id: uuidv7(),
          householdId,
          reminderId: reminder.id,
          scheduledFor: fireAt,
        });
      }
      ids.add(task.id);
    }
    return ids;
  }

  /** A39: morning-of for OPEN shopping lists with plannedFor. */
  private async syncGrocery(
    householdId: string,
    today: string,
    createdByMemberId: string,
  ): Promise<Set<string>> {
    const lists = await this.prisma.shoppingList.findMany({
      where: { householdId, status: 'OPEN', plannedFor: { not: null } },
    });
    const ids = new Set<string>();
    for (const list of lists) {
      if (!list.plannedFor) continue;
      const planned = fromDbDate(list.plannedFor);
      const fireAt = fireAtKarachi(planned < today ? today : planned);
      let reminder = await this.reminders.findByEntity(
        householdId,
        'SHOPPING_LIST',
        list.id,
        'GROCERY',
      );
      const title = `Shopping: ${list.name}`;
      const body = `Planned for ${planned}`;

      if (!reminder) {
        reminder = await this.reminders.create({
          id: uuidv7(),
          householdId,
          type: 'GROCERY',
          title,
          body,
          entityType: 'SHOPPING_LIST',
          entityId: list.id,
          audience: 'HOUSEHOLD',
          fireAt,
          leadDays: 0,
          nextFireAt: fireAt,
          createdByMemberId,
        });
      } else {
        await this.reminders.updateFire(reminder.id, { fireAt, nextFireAt: fireAt, title, body });
      }

      await this.occurrences.upsert({
        id: uuidv7(),
        householdId,
        reminderId: reminder.id,
        scheduledFor: fireAt,
      });
      ids.add(list.id);
    }
    return ids;
  }

  private async completeOrphans(
    householdId: string,
    actionable: {
      bills: Set<string>;
      recurring: Set<string>;
      maintenance: Set<string>;
      grocery: Set<string>;
    },
  ) {
    const active = await this.reminders.listActiveSystem(householdId);
    for (const r of active) {
      const keep = this.isStillExpected(r.type, r.entityId, actionable);
      if (keep) continue;
      await this.occurrences.cancelPendingForReminder(r.id);
      await this.reminders.complete(r.id);
    }
  }

  private isStillExpected(
    type: string,
    entityId: string | null,
    actionable: {
      bills: Set<string>;
      recurring: Set<string>;
      maintenance: Set<string>;
      grocery: Set<string>;
    },
  ): boolean {
    if (!entityId) return false;
    if (type === 'UTILITY_BILL_DUE') return actionable.bills.has(entityId);
    if (type === 'RECURRING_EXPENSE' || type === 'RENT' || type === 'STAFF_SALARY') {
      return actionable.recurring.has(entityId);
    }
    if (type === 'MAINTENANCE') return actionable.maintenance.has(entityId);
    if (type === 'GROCERY') return actionable.grocery.has(entityId);
    return true;
  }

  /** Extend recurring custom reminders within the 35-day horizon. */
  private async syncCustomRecurring(householdId: string, today: string) {
    const customs = await this.reminders.listActiveCustom(householdId);
    for (const r of customs) {
      if (!r.recurrenceUnit || r.recurrenceEvery == null) continue;
      const times = customOccurrenceTimes(
        r.fireAt,
        { unit: r.recurrenceUnit, every: r.recurrenceEvery },
        today,
      );
      for (const scheduledFor of times) {
        await this.occurrences.upsert({
          id: uuidv7(),
          householdId,
          reminderId: r.id,
          scheduledFor,
        });
      }
      const next = times.find((t) => t >= new Date()) ?? times[times.length - 1];
      if (next) {
        await this.reminders.updateFire(r.id, {
          fireAt: r.fireAt,
          nextFireAt: next,
        });
      }
    }
  }
}

function fireAtKarachi(dateOnly: string): Date {
  return new Date(`${dateOnly}T04:00:00.000Z`);
}
