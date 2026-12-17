import { Injectable } from '@nestjs/common';
import { ErrorCodes } from '@gharmanager/shared';
import { type DbClient } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { ExpenseCategoriesRepository } from '../../catalog/repositories/expense-categories.repository';
import { PaymentMethodsRepository } from '../../catalog/repositories/payment-methods.repository';
import { HouseholdsRepository } from '../../households/repositories/households.repository';

function invalidReference(field: string) {
  return new DomainError(ErrorCodes.INVALID_REFERENCE, 'Invalid reference', 422, { field });
}

/** Same reference rules as EXP-02, shared by rules and confirmations. */
@Injectable()
export class ReferenceChecksService {
  constructor(
    private readonly categories: ExpenseCategoriesRepository,
    private readonly paymentMethods: PaymentMethodsRepository,
    private readonly households: HouseholdsRepository,
  ) {}

  async assertCategoryUsable(householdId: string, categoryId: string, db: DbClient) {
    const category = await this.categories.findById(householdId, categoryId, db);
    if (!category) throw invalidReference('categoryId');
    if (!category.isActive || category.archivedAt) {
      throw new DomainError(ErrorCodes.CATEGORY_INACTIVE, 'Category is inactive', 422, {
        field: 'categoryId',
      });
    }
  }

  async assertPaymentMethodUsable(householdId: string, methodId: string, db: DbClient) {
    if (!(await this.isPaymentMethodUsable(householdId, methodId, db))) {
      throw invalidReference('paymentMethodId');
    }
  }

  async assertActiveMember(householdId: string, memberId: string, db: DbClient) {
    if (!(await this.isActiveMember(householdId, memberId, db))) {
      throw invalidReference('paidByMemberId');
    }
  }

  async isPaymentMethodUsable(householdId: string, methodId: string, db: DbClient) {
    const method = await this.paymentMethods.findById(householdId, methodId, db);
    return !!method && method.isActive && !method.archivedAt;
  }

  async isActiveMember(householdId: string, memberId: string, db: DbClient) {
    const member = await this.households.findMember(householdId, memberId, db);
    return !!member && member.status === 'ACTIVE';
  }
}
