import {
  ERROR_CODES,
  buildIncreaseForecast,
  compareCalendarDates,
  generateRentPeriods,
  todayInTimeZone,
  type ApproveIncreaseForecastInput,
  type ListInAppNotificationsQuery,
  type ListRentPeriodsQuery,
  type ReminderPreferencesInput,
  type UpdateRentPeriodPaymentInput,
  type UpsertIncreaseRuleInput,
} from '@kiracim/shared';
import { AppError } from '../../lib/app-error.js';
import type { LeaseContractRepository } from '../lease-contracts/lease-contract.repository.js';
import { LeaseRuleError } from '../lease-contracts/lease-contract.repository.js';
import {
  RENT_SCHEDULE_MESSAGES,
  RentScheduleRuleError,
  type RentScheduleRepository,
} from './rent-schedule.repository.js';
import { planRemindersForContract } from './reminder-planner.js';
import type { Actor } from './rent-schedule.types.js';

export class RentScheduleService {
  constructor(
    private readonly rentRepo: RentScheduleRepository,
    private readonly leaseRepo: LeaseContractRepository,
  ) {}

  private mapError(err: unknown): never {
    if (err instanceof RentScheduleRuleError) {
      const code =
        err.kind === 'not_found'
          ? ERROR_CODES.NOT_FOUND
          : err.kind === 'conflict'
            ? ERROR_CODES.CONFLICT
            : ERROR_CODES.VALIDATION_ERROR;
      throw new AppError(code, err.kind === 'not_found' ? 404 : err.kind === 'conflict' ? 409 : 400, err.message);
    }
    if (err instanceof LeaseRuleError && err.kind === 'not_found') {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, err.message);
    }
    throw err;
  }

  private async getActiveContract(actor: Actor, contractId: string) {
    const contract = await this.leaseRepo.get(actor, contractId);
    if (contract.lifecycleStatus !== 'active') {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, RENT_SCHEDULE_MESSAGES.contractInactive);
    }
    return contract;
  }

  async syncRentPeriods(actor: Actor, contractId: string) {
    try {
      const contract = await this.getActiveContract(actor, contractId);
      const generated = generateRentPeriods({
        contractId,
        startDate: contract.startDate,
        endDate: contract.endDate,
        paymentDay: contract.paymentDay,
        monthlyRentMinor: contract.monthlyRentMinor,
        currency: contract.currency,
      });
      return this.rentRepo.syncRentPeriods(actor, contractId, generated);
    } catch (err) {
      this.mapError(err);
    }
  }

  listRentPeriods(actor: Actor, query: ListRentPeriodsQuery) {
    return this.run(() => this.rentRepo.listRentPeriods(actor, query));
  }

  updateRentPeriodPayment(
    actor: Actor,
    contractId: string,
    periodId: string,
    input: UpdateRentPeriodPaymentInput,
  ) {
    return this.run(() => this.rentRepo.updateRentPeriodPayment(actor, contractId, periodId, input));
  }

  upsertIncreaseRule(actor: Actor, contractId: string, input: UpsertIncreaseRuleInput) {
    return this.run(async () => {
      await this.getActiveContract(actor, contractId);
      return this.rentRepo.upsertIncreaseRule(actor, contractId, input);
    });
  }

  async getIncreaseForecast(actor: Actor, contractId: string) {
    try {
      const contract = await this.getActiveContract(actor, contractId);
      const rule = await this.rentRepo.getIncreaseRule(actor, contractId);
      if (!rule) {
        return { rule: null, forecasts: [] };
      }
      const { items: periods } = await this.rentRepo.listRentPeriods(actor, {
        contractId,
        limit: 200,
        includeCancelled: false,
      });
      const today = todayInTimeZone();
      const base =
        periods
          .filter((p) => compareCalendarDates(p.dueDate, today) <= 0)
          .sort((a, b) => compareCalendarDates(b.dueDate, a.dueDate))[0]?.amountMinor ??
        contract.monthlyRentMinor;

      const valueMinorOrBps =
        rule.ruleType === 'fixed_amount'
          ? (rule.fixedAmountMinor ?? 0)
          : (rule.percentTimes100 ?? 0);

      const ruleParams = {
        type: rule.ruleType,
        intervalMonths: rule.intervalMonths,
        firstEffectiveDate: rule.firstEffectiveDate,
        valueMinorOrBps,
        ...(rule.tieredSteps ? { tieredSteps: rule.tieredSteps } : {}),
      };
      const forecasts = buildIncreaseForecast({
        rule: ruleParams,
        baseAmountMinor: base,
        currency: contract.currency,
      });

      return { rule, forecasts };
    } catch (err) {
      this.mapError(err);
    }
  }

  listIncreaseHistory(actor: Actor, contractId: string) {
    return this.run(() => this.rentRepo.listIncreaseHistory(actor, contractId));
  }

  async approveIncreaseForecast(
    actor: Actor,
    contractId: string,
    input: ApproveIncreaseForecastInput,
  ) {
    try {
      const contract = await this.getActiveContract(actor, contractId);
      const rule = await this.rentRepo.getIncreaseRule(actor, contractId);
      if (!rule) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, RENT_SCHEDULE_MESSAGES.noRule);
      }

      const { forecasts } = await this.getIncreaseForecast(actor, contractId);
      const match = forecasts.find((f) => f.effectiveDate === input.effectiveDate);
      if (!match || match.forecastAmountMinor !== input.approvedAmountMinor) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, RENT_SCHEDULE_MESSAGES.amountMismatch);
      }

      await this.syncRentPeriods(actor, contractId);

      return this.rentRepo.approveIncreaseForecast(
        actor,
        contractId,
        input,
        input.approvedAmountMinor,
        match.previousAmountMinor,
        contract.currency,
        rule.sourceType,
        rule.clauseRef,
        rule.id,
      );
    } catch (err) {
      if (err instanceof AppError) throw err;
      this.mapError(err);
    }
  }

  getReminderPreferences(actor: Actor) {
    return this.run(() => this.rentRepo.getReminderPreferences(actor));
  }

  updateReminderPreferences(actor: Actor, input: ReminderPreferencesInput) {
    return this.run(() => this.rentRepo.updateReminderPreferences(actor, input));
  }

  async processReminders(actor: Actor) {
    try {
      const prefs = await this.rentRepo.getReminderPreferences(actor);
      const { items: contracts } = await this.leaseRepo.list(actor, {
        limit: 100,
        includeArchived: false,
      });
      let created = 0;
      for (const contract of contracts) {
        if (contract.lifecycleStatus !== 'active') continue;
        await this.syncRentPeriods(actor, contract.id);
        const { items: periods } = await this.rentRepo.listRentPeriods(actor, {
          contractId: contract.id,
          limit: 200,
          includeCancelled: false,
        });
        const rule = await this.rentRepo.getIncreaseRule(actor, contract.id);
        const planned = planRemindersForContract({
          contract,
          periods,
          increaseRule: rule,
          preferences: prefs,
        });
        const result = await this.rentRepo.dispatchPlannedReminders(actor, planned);
        created += result.created;
      }
      return { created };
    } catch (err) {
      this.mapError(err);
    }
  }

  listNotifications(actor: Actor, query: ListInAppNotificationsQuery) {
    return this.run(() => this.rentRepo.listNotifications(actor, query));
  }

  markNotificationRead(actor: Actor, notificationId: string) {
    return this.run(() => this.rentRepo.markNotificationRead(actor, notificationId));
  }

  snoozeNotification(actor: Actor, notificationId: string, snoozeUntil: string) {
    return this.run(() => this.rentRepo.snoozeNotification(actor, notificationId, snoozeUntil));
  }

  completeNotification(actor: Actor, notificationId: string) {
    return this.run(() => this.rentRepo.completeNotification(actor, notificationId));
  }

  private async run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      this.mapError(err);
    }
  }
}