import { Injectable } from '@nestjs/common';
import { type Reminder } from '@prisma/client';
import { PrismaService } from '../../../common/db/prisma.service';
import { RecurringOccurrencesRepository } from '../../recurring/repositories/recurring-occurrences.repository';
import { UtilityBillsRepository } from '../../utilities/repositories/utility-bills.repository';
import {
  isOpenBillStatus,
  isOpenPlannedList,
  isPendingTaskStatus,
  isPlannedOccurrenceStatus,
} from '../domain/source-actionable';

@Injectable()
export class ReminderSourceService {
  constructor(
    private readonly bills: UtilityBillsRepository,
    private readonly recurring: RecurringOccurrencesRepository,
    private readonly prisma: PrismaService,
  ) {}

  /** Source still unpaid / planned / pending / open — missing entity is not actionable. */
  async isActionable(reminder: Reminder): Promise<boolean> {
    switch (reminder.type) {
      case 'CUSTOM':
        return reminder.status === 'ACTIVE';
      case 'UTILITY_BILL_DUE': {
        if (!reminder.entityId) return false;
        const bill = await this.bills.findById(reminder.householdId, reminder.entityId);
        return bill != null && isOpenBillStatus(bill.status);
      }
      case 'RECURRING_EXPENSE':
      case 'RENT':
      case 'STAFF_SALARY': {
        if (!reminder.entityId) return false;
        const occ = await this.recurring.findById(reminder.householdId, reminder.entityId);
        return occ != null && isPlannedOccurrenceStatus(occ.status);
      }
      case 'MAINTENANCE': {
        if (!reminder.entityId) return false;
        const task = await this.prisma.maintenanceTask.findFirst({
          where: { id: reminder.entityId, householdId: reminder.householdId },
          select: { status: true },
        });
        return task != null && isPendingTaskStatus(task.status);
      }
      case 'GROCERY': {
        if (!reminder.entityId) return false;
        const list = await this.prisma.shoppingList.findFirst({
          where: { id: reminder.entityId, householdId: reminder.householdId },
          select: { status: true, plannedFor: true },
        });
        return list != null && isOpenPlannedList(list.status, list.plannedFor);
      }
      default:
        return false;
    }
  }
}
