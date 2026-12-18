import { randomUUID } from 'node:crypto';
import type {
  ApproveIncreaseForecastInput,
  ListInAppNotificationsQuery,
  ListRentPeriodsQuery,
  ReminderPreferencesInput,
  UpdateRentPeriodPaymentInput,
  UpsertIncreaseRuleInput,
} from '@kiracim/shared';
import { compareCalendarDates, todayInTimeZone, type GeneratedRentPeriod } from '@kiracim/shared';
import {
  RENT_SCHEDULE_MESSAGES,
  RentScheduleRuleError,
  type RentScheduleRepository,
} from './rent-schedule.repository.js';
import type { PlannedReminder } from './reminder-planner.js';
import {
  toInAppNotificationDto,
  toIncreaseRuleDto,
  toReminderPreferencesDto,
  toRentIncreaseHistoryDto,
  toRentPeriodDto,
  type Actor,
  type InAppNotificationRecord,
  type IncreaseRuleRecord,
  type ReminderPreferencesRecord,
  type RentIncreaseHistoryRecord,
  type RentPeriodRecord,
} from './rent-schedule.types.js';

function nowIso(): string {
  return new Date().toISOString();
}

const defaultPrefs = (accountId: string): ReminderPreferencesRecord => ({
  accountId,
  leadDays: [30, 7, 1],
  quietHoursStart: 22,
  quietHoursEnd: 8,
  notifyHourLocal: 9,
  digestMode: 'none',
  timeZone: 'Europe/Istanbul',
  updatedAt: nowIso(),
});

export class InMemoryRentScheduleRepository implements RentScheduleRepository {
  private readonly periods = new Map<string, RentPeriodRecord>();
  private readonly rules = new Map<string, IncreaseRuleRecord>();
  private readonly history = new Map<string, RentIncreaseHistoryRecord>();
  private readonly notifications = new Map<string, InAppNotificationRecord>();
  private readonly preferences = new Map<string, ReminderPreferencesRecord>();

  private key(accountId: string, suffix: string): string {
    return `${accountId}:${suffix}`;
  }

  async syncRentPeriods(
    actor: Actor,
    contractId: string,
    generated: GeneratedRentPeriod[],
  ) {
    const asOf = todayInTimeZone();
    const existingNatural = new Map<string, RentPeriodRecord>();
    for (const row of this.periods.values()) {
      if (row.accountId === actor.accountId && row.contractId === contractId && !row.archivedAt) {
        existingNatural.set(row.naturalKey, row);
      }
    }

    for (const gen of generated) {
      const naturalKey = gen.naturalKey;
      const found = existingNatural.get(naturalKey);
      if (found) continue;

      const id = randomUUID();
      const row: RentPeriodRecord = {
        id,
        accountId: actor.accountId,
        contractId,
        naturalKey,
        periodIndex: gen.periodIndex,
        dueDate: gen.dueDate,
        amountMinor: gen.amountMinor,
        currency: gen.currency,
        paymentStatus: 'pending',
        paidAmountMinor: null,
        paidOn: null,
        note: null,
        version: 1,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        archivedAt: null,
      };
      this.periods.set(this.key(actor.accountId, id), row);
    }

    const items = [...this.periods.values()]
      .filter((p) => p.accountId === actor.accountId && p.contractId === contractId && !p.archivedAt)
      .sort((a, b) => compareCalendarDates(a.dueDate, b.dueDate))
      .map((p) => toRentPeriodDto(p, asOf));

    return items;
  }

  async listRentPeriods(actor: Actor, query: ListRentPeriodsQuery) {
    const asOf = todayInTimeZone();
    let items = [...this.periods.values()].filter(
      (p) => p.accountId === actor.accountId && !p.archivedAt,
    );
    if (query.contractId) items = items.filter((p) => p.contractId === query.contractId);
    if (!query.includeCancelled) {
      items = items.filter((p) => p.paymentStatus !== 'cancelled');
    }
    if (query.fromDueDate) {
      items = items.filter((p) => compareCalendarDates(p.dueDate, query.fromDueDate!) >= 0);
    }
    if (query.toDueDate) {
      items = items.filter((p) => compareCalendarDates(p.dueDate, query.toDueDate!) <= 0);
    }
    items.sort((a, b) => compareCalendarDates(a.dueDate, b.dueDate));
    return {
      items: items.slice(0, query.limit).map((p) => toRentPeriodDto(p, asOf)),
    };
  }

  async updateRentPeriodPayment(
    actor: Actor,
    contractId: string,
    periodId: string,
    input: UpdateRentPeriodPaymentInput,
  ) {
    const row = this.periods.get(this.key(actor.accountId, periodId));
    if (!row || row.contractId !== contractId) {
      throw new RentScheduleRuleError('not_found', RENT_SCHEDULE_MESSAGES.notFound);
    }
    if (row.version !== input.version) {
      throw new RentScheduleRuleError('conflict', RENT_SCHEDULE_MESSAGES.version);
    }
    row.paymentStatus = input.paymentStatus;
    row.paidAmountMinor = input.paidAmountMinor ?? null;
    row.paidOn = input.paidOn ?? null;
    row.note = input.note === undefined ? row.note : input.note;
    row.version += 1;
    row.updatedAt = nowIso();
    return toRentPeriodDto(row, todayInTimeZone());
  }

  async upsertIncreaseRule(actor: Actor, contractId: string, input: UpsertIncreaseRuleInput) {
    const existing = [...this.rules.values()].find(
      (r) => r.accountId === actor.accountId && r.contractId === contractId && !r.archivedAt,
    );
    const row: IncreaseRuleRecord = existing ?? {
      id: randomUUID(),
      accountId: actor.accountId,
      contractId,
      ruleType: input.type,
      intervalMonths: input.intervalMonths,
      firstEffectiveDate: input.firstEffectiveDate,
      sourceType: input.sourceType,
      clauseRef: input.clauseRef ?? null,
      fixedAmountMinor: input.fixedAmountMinor ?? null,
      percentTimes100: input.percentTimes100 ?? null,
      tieredSteps: input.tieredSteps ?? null,
      version: 1,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      archivedAt: null,
    };

    if (existing) {
      if (existing.version !== (input as { version?: number }).version) {
        // upsert schema has no version — always replace active rule
      }
      existing.ruleType = input.type;
      existing.intervalMonths = input.intervalMonths;
      existing.firstEffectiveDate = input.firstEffectiveDate;
      existing.sourceType = input.sourceType;
      existing.clauseRef = input.clauseRef ?? null;
      existing.fixedAmountMinor = input.fixedAmountMinor ?? null;
      existing.percentTimes100 = input.percentTimes100 ?? null;
      existing.tieredSteps = input.tieredSteps ?? null;
      existing.version += 1;
      existing.updatedAt = nowIso();
      return toIncreaseRuleDto(existing);
    }

    this.rules.set(this.key(actor.accountId, row.id), row);
    return toIncreaseRuleDto(row);
  }

  async getIncreaseRule(actor: Actor, contractId: string) {
    const row = [...this.rules.values()].find(
      (r) => r.accountId === actor.accountId && r.contractId === contractId && !r.archivedAt,
    );
    return row ? toIncreaseRuleDto(row) : null;
  }

  async listIncreaseHistory(actor: Actor, contractId: string) {
    const items = [...this.history.values()]
      .filter((h) => h.accountId === actor.accountId && h.contractId === contractId)
      .sort((a, b) => compareCalendarDates(b.effectiveDate, a.effectiveDate))
      .map(toRentIncreaseHistoryDto);
    return { items };
  }

  async approveIncreaseForecast(
    actor: Actor,
    contractId: string,
    input: ApproveIncreaseForecastInput,
    approvedAmountMinor: number,
    previousAmountMinor: number,
    currency: string,
    sourceType: string,
    clauseRef: string | null,
    increaseRuleId: string | null,
  ) {
    const rule = increaseRuleId
      ? this.rules.get(this.key(actor.accountId, increaseRuleId))
      : null;
    if (rule && rule.version !== input.version) {
      throw new RentScheduleRuleError('conflict', RENT_SCHEDULE_MESSAGES.version);
    }

    const historyRow: RentIncreaseHistoryRecord = {
      id: randomUUID(),
      accountId: actor.accountId,
      contractId,
      increaseRuleId,
      effectiveDate: input.effectiveDate,
      previousAmountMinor,
      newAmountMinor: approvedAmountMinor,
      currency: currency as 'TRY' | 'USD' | 'EUR',
      sourceType: sourceType as 'user_entered' | 'contract_clause' | 'extracted_unverified',
      clauseRef,
      approvedByUserId: actor.userId,
      approvedAt: nowIso(),
      note: input.note ?? null,
    };
    this.history.set(this.key(actor.accountId, historyRow.id), historyRow);

    let updatedPeriods = 0;
    for (const period of this.periods.values()) {
      if (
        period.accountId !== actor.accountId ||
        period.contractId !== contractId ||
        period.archivedAt ||
        compareCalendarDates(period.dueDate, input.effectiveDate) < 0
      ) {
        continue;
      }
      if (period.paymentStatus === 'paid' || period.paymentStatus === 'cancelled') continue;
      period.amountMinor = approvedAmountMinor;
      period.version += 1;
      period.updatedAt = nowIso();
      updatedPeriods += 1;
    }

    return {
      history: toRentIncreaseHistoryDto(historyRow),
      updatedPeriods,
    };
  }

  async getReminderPreferences(actor: Actor) {
    const row = this.preferences.get(actor.accountId) ?? defaultPrefs(actor.accountId);
    if (!this.preferences.has(actor.accountId)) {
      this.preferences.set(actor.accountId, row);
    }
    return toReminderPreferencesDto(row);
  }

  async updateReminderPreferences(actor: Actor, input: ReminderPreferencesInput) {
    const row: ReminderPreferencesRecord = {
      accountId: actor.accountId,
      leadDays: input.leadDays,
      quietHoursStart: input.quietHoursStart,
      quietHoursEnd: input.quietHoursEnd,
      notifyHourLocal: input.notifyHourLocal,
      digestMode: input.digestMode,
      timeZone: input.timeZone,
      updatedAt: nowIso(),
    };
    this.preferences.set(actor.accountId, row);
    return toReminderPreferencesDto(row);
  }

  async dispatchPlannedReminders(actor: Actor, planned: PlannedReminder[]) {
    let created = 0;
    for (const item of planned) {
      const dup = [...this.notifications.values()].find(
        (n) => n.accountId === actor.accountId && n.idempotencyKey === item.idempotencyKey,
      );
      if (dup) continue;
      const row: InAppNotificationRecord = {
        id: randomUUID(),
        accountId: actor.accountId,
        kind: item.kind,
        title: item.title,
        body: item.body,
        contractId: item.contractId,
        rentPeriodId: item.rentPeriodId,
        eventDate: item.eventDate,
        idempotencyKey: item.idempotencyKey,
        readAt: null,
        completedAt: null,
        snoozedUntil: null,
        createdAt: nowIso(),
      };
      this.notifications.set(this.key(actor.accountId, row.id), row);
      created += 1;
    }
    return { created };
  }

  async listNotifications(actor: Actor, query: ListInAppNotificationsQuery) {
    let items = [...this.notifications.values()].filter((n) => n.accountId === actor.accountId);
    if (query.unreadOnly) {
      items = items.filter((n) => !n.readAt && !n.completedAt);
    }
    items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return { items: items.slice(0, query.limit).map(toInAppNotificationDto) };
  }

  async markNotificationRead(actor: Actor, notificationId: string) {
    const row = this.notifications.get(this.key(actor.accountId, notificationId));
    if (!row) throw new RentScheduleRuleError('not_found', RENT_SCHEDULE_MESSAGES.notFound);
    row.readAt = nowIso();
    return toInAppNotificationDto(row);
  }

  async snoozeNotification(actor: Actor, notificationId: string, snoozeUntil: string) {
    const row = this.notifications.get(this.key(actor.accountId, notificationId));
    if (!row) throw new RentScheduleRuleError('not_found', RENT_SCHEDULE_MESSAGES.notFound);
    row.snoozedUntil = snoozeUntil;
    row.readAt = row.readAt ?? nowIso();
    return toInAppNotificationDto(row);
  }

  async completeNotification(actor: Actor, notificationId: string) {
    const row = this.notifications.get(this.key(actor.accountId, notificationId));
    if (!row) throw new RentScheduleRuleError('not_found', RENT_SCHEDULE_MESSAGES.notFound);
    row.completedAt = nowIso();
    row.readAt = row.readAt ?? nowIso();
    return toInAppNotificationDto(row);
  }
}