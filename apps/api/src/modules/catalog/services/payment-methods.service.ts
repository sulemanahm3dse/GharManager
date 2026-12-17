import { Injectable } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { ErrorCodes, type PaymentMethodType } from '@gharmanager/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { ClockService } from '../../../common/clock/clock.service';
import { type HouseholdContext } from '../../../common/context/household-context';
import { isUniqueViolation } from '../../../common/db/prisma-errors';
import { DomainError } from '../../../common/errors/domain-error';
import { toPaymentMethodDto } from '../mappers/catalog.mapper';
import { PaymentMethodsRepository } from '../repositories/payment-methods.repository';

function nameTaken() {
  return DomainError.conflict(
    ErrorCodes.NAME_TAKEN,
    'A payment method with this name already exists',
  );
}

@Injectable()
export class PaymentMethodsService {
  constructor(
    private readonly methods: PaymentMethodsRepository,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(ctx: HouseholdContext, includeArchived = false) {
    const rows = await this.methods.list(ctx.householdId, includeArchived);
    return { data: rows.map(toPaymentMethodDto) };
  }

  async create(ctx: HouseholdContext, body: { name: string; type: PaymentMethodType }) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    if (await this.methods.findActiveByName(ctx.householdId, body.name)) {
      throw nameTaken();
    }

    const id = uuidv7();
    try {
      const created = await this.methods.create({
        id,
        householdId: ctx.householdId,
        name: body.name,
        type: body.type,
      });
      await this.audit.record({
        householdId: ctx.householdId,
        actorUserId: ctx.userId,
        action: 'PAYMENT_METHOD_CREATED',
        entityType: 'payment_method',
        entityId: id,
        after: body,
      });
      return toPaymentMethodDto(created);
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }

  async update(
    ctx: HouseholdContext,
    methodId: string,
    body: { name?: string; type?: PaymentMethodType; isActive?: boolean },
  ) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    const existing = await this.methods.findById(ctx.householdId, methodId);
    if (!existing) throw DomainError.notFound();
    if (existing.archivedAt) {
      throw DomainError.conflict(ErrorCodes.INVALID_STATE, 'Payment method is archived');
    }

    if (
      body.name !== undefined &&
      body.name.toLowerCase() !== existing.name.toLowerCase() &&
      (await this.methods.findActiveByName(ctx.householdId, body.name, methodId))
    ) {
      throw nameTaken();
    }

    try {
      const updated = await this.methods.update(methodId, {
        name: body.name,
        type: body.type,
        isActive: body.isActive,
      });
      await this.audit.record({
        householdId: ctx.householdId,
        actorUserId: ctx.userId,
        action: 'PAYMENT_METHOD_UPDATED',
        entityType: 'payment_method',
        entityId: methodId,
        before: { name: existing.name, type: existing.type, isActive: existing.isActive },
        after: body,
      });
      return toPaymentMethodDto(updated);
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken();
      throw err;
    }
  }

  async archive(ctx: HouseholdContext, methodId: string) {
    if (ctx.role === 'MEMBER') throw DomainError.forbidden();

    const existing = await this.methods.findById(ctx.householdId, methodId);
    if (!existing) throw DomainError.notFound();
    if (existing.archivedAt) return toPaymentMethodDto(existing);

    const recurringRules = await this.methods.countLiveRecurringRules(ctx.householdId, methodId);
    if (recurringRules > 0) {
      throw DomainError.conflict(
        ErrorCodes.PAYMENT_METHOD_IN_USE,
        'Payment method is used by recurring expenses',
        { recurringRules },
      );
    }

    const updated = await this.methods.update(methodId, {
      archivedAt: this.clock.now(),
      isActive: false,
    });
    await this.audit.record({
      householdId: ctx.householdId,
      actorUserId: ctx.userId,
      action: 'PAYMENT_METHOD_ARCHIVED',
      entityType: 'payment_method',
      entityId: methodId,
    });
    return toPaymentMethodDto(updated);
  }
}
