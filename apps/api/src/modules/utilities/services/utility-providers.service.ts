import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import {
  type CreateUtilityProviderInput,
  ErrorCodes,
  type UtilityProviderListQuery,
} from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { UnitOfWork } from '../../../common/db/unit-of-work';
import { DomainError } from '../../../common/errors/domain-error';
import { toProviderDto } from '../mappers/utility.mapper';
import { UtilityProvidersRepository } from '../repositories/utility-providers.repository';

function nameTaken() {
  return DomainError.conflict(ErrorCodes.NAME_TAKEN, 'A provider with this name already exists', {
    field: 'name',
  });
}

@Injectable()
export class UtilityProvidersService {
  constructor(
    private readonly providers: UtilityProvidersRepository,
    private readonly uow: UnitOfWork,
    private readonly audit: AuditService,
  ) {}

  /** UTL-01: the seeded "Other" entry sorts last within each type. */
  async list(ctx: HouseholdContext, query: UtilityProviderListQuery) {
    const rows = await this.providers.list(ctx.householdId, query.utilityType);
    const sorted = [...rows].sort((a, b) => {
      if (a.utilityType !== b.utilityType) return a.utilityType < b.utilityType ? -1 : 1;
      const aOther = a.householdId === null && a.name === 'Other';
      const bOther = b.householdId === null && b.name === 'Other';
      if (aOther !== bOther) return aOther ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
    return { data: sorted.map(toProviderDto) };
  }

  /** UTL-02: names are unique per type across global and this household's providers. */
  async create(ctx: HouseholdContext, body: CreateUtilityProviderInput) {
    try {
      return await this.uow.run(async (tx) => {
        const existing = await this.providers.findVisibleByName(
          ctx.householdId,
          body.utilityType,
          body.name,
          tx,
        );
        if (existing) throw nameTaken();

        const id = uuidv7();
        const created = await this.providers.create(
          { id, householdId: ctx.householdId, name: body.name, utilityType: body.utilityType },
          tx,
        );
        await this.audit.record(
          {
            householdId: ctx.householdId,
            actorUserId: ctx.userId,
            action: 'UTILITY_PROVIDER_CREATED',
            entityType: 'utility_provider',
            entityId: id,
            after: { name: created.name, utilityType: created.utilityType },
          },
          tx,
        );
        return toProviderDto(created);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }
}
