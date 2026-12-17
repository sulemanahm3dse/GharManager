import { Injectable } from '@nestjs/common';
import { type UpdateNotificationPreferenceInput } from '@gharmanager/shared';
import { DomainError } from '../../../common/errors/domain-error';
import { HouseholdsRepository } from '../../households/repositories/households.repository';
import { NotificationPreferencesRepository } from '../repositories/notification-preferences.repository';

@Injectable()
export class NotificationPreferencesService {
  constructor(
    private readonly prefs: NotificationPreferencesRepository,
    private readonly households: HouseholdsRepository,
  ) {}

  async get(userId: string, householdId: string) {
    await this.assertMember(userId, householdId);
    const row = await this.prefs.getOrCreate(userId, householdId);
    return this.prefs.toDto(row);
  }

  async update(userId: string, householdId: string, body: UpdateNotificationPreferenceInput) {
    await this.assertMember(userId, householdId);
    const row = await this.prefs.update(userId, householdId, body);
    return this.prefs.toDto(row);
  }

  private async assertMember(userId: string, householdId: string) {
    const membership = await this.households.findMembership(householdId, userId);
    if (!membership || membership.status !== 'ACTIVE') {
      throw DomainError.notFound();
    }
  }
}
