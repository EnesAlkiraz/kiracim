import type {
  ApproveIncreaseForecastInput,
  ListInAppNotificationsQuery,
  ListRentPeriodsQuery,
  ReminderPreferencesInput,
  UpdateRentPeriodPaymentInput,
  UpsertIncreaseRuleInput,
} from '@kiracim/shared';
import type { GeneratedRentPeriod } from '@kiracim/shared';
import type {
  Actor,
  InAppNotificationDto,
  IncreaseRuleDto,
  ReminderPreferencesDto,
  RentIncreaseHistoryDto,
  RentPeriodDto,
} from './rent-schedule.types.js';
import type { PlannedReminder } from './reminder-planner.js';

export type RentScheduleErrorKind = 'not_found' | 'conflict' | 'validation';

export class RentScheduleRuleError extends Error {
  constructor(
    public readonly kind: RentScheduleErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'RentScheduleRuleError';
  }
}

export const RENT_SCHEDULE_MESSAGES = {
  notFound: 'Kayıt bulunamadı.',
  version: 'Kayıt başka bir işlemle güncellendi. Yenileyip tekrar deneyin.',
  contractInactive: 'Yalnızca yürürlükteki sözleşme için işlem yapılabilir.',
  noRule: 'Artış kuralı tanımlı değil.',
  amountMismatch: 'Onaylanan tutar, seçilen tahminle uyuşmuyor.',
} as const;

export interface RentScheduleRepository {
  syncRentPeriods(
    actor: Actor,
    contractId: string,
    generated: GeneratedRentPeriod[],
  ): Promise<RentPeriodDto[]>;
  listRentPeriods(actor: Actor, query: ListRentPeriodsQuery): Promise<{ items: RentPeriodDto[] }>;
  updateRentPeriodPayment(
    actor: Actor,
    contractId: string,
    periodId: string,
    input: UpdateRentPeriodPaymentInput,
  ): Promise<RentPeriodDto>;

  upsertIncreaseRule(
    actor: Actor,
    contractId: string,
    input: UpsertIncreaseRuleInput,
  ): Promise<IncreaseRuleDto>;
  getIncreaseRule(actor: Actor, contractId: string): Promise<IncreaseRuleDto | null>;
  listIncreaseHistory(actor: Actor, contractId: string): Promise<{ items: RentIncreaseHistoryDto[] }>;
  approveIncreaseForecast(
    actor: Actor,
    contractId: string,
    input: ApproveIncreaseForecastInput,
    approvedAmountMinor: number,
    previousAmountMinor: number,
    currency: string,
    sourceType: string,
    clauseRef: string | null,
    increaseRuleId: string | null,
  ): Promise<{ history: RentIncreaseHistoryDto; updatedPeriods: number }>;

  getReminderPreferences(actor: Actor): Promise<ReminderPreferencesDto>;
  updateReminderPreferences(
    actor: Actor,
    input: ReminderPreferencesInput,
  ): Promise<ReminderPreferencesDto>;

  dispatchPlannedReminders(actor: Actor, planned: PlannedReminder[]): Promise<{ created: number }>;
  listNotifications(
    actor: Actor,
    query: ListInAppNotificationsQuery,
  ): Promise<{ items: InAppNotificationDto[] }>;
  markNotificationRead(actor: Actor, notificationId: string): Promise<InAppNotificationDto>;
  snoozeNotification(
    actor: Actor,
    notificationId: string,
    snoozeUntil: string,
  ): Promise<InAppNotificationDto>;
  completeNotification(actor: Actor, notificationId: string): Promise<InAppNotificationDto>;
}