import type {
  CurrencyCode,
  IncreaseRuleSourceType,
  IncreaseRuleType,
  ReminderKind,
  RentPeriodDisplayPaymentStatus,
  RentPeriodStoredPaymentStatus,
} from '@kiracim/shared';
import { effectivePaymentStatus, type CalendarDate } from '@kiracim/shared';

export interface Actor {
  accountId: string;
  userId: string;
  correlationId: string;
}

export interface RentPeriodRecord {
  id: string;
  accountId: string;
  contractId: string;
  naturalKey: string;
  periodIndex: number;
  dueDate: string;
  amountMinor: number;
  currency: CurrencyCode;
  paymentStatus: RentPeriodStoredPaymentStatus;
  paidAmountMinor: number | null;
  paidOn: string | null;
  note: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export type RentPeriodDto = Omit<RentPeriodRecord, 'accountId'> & {
  displayPaymentStatus: RentPeriodDisplayPaymentStatus;
};

export interface IncreaseRuleRecord {
  id: string;
  accountId: string;
  contractId: string;
  ruleType: IncreaseRuleType;
  intervalMonths: number;
  firstEffectiveDate: string;
  sourceType: IncreaseRuleSourceType;
  clauseRef: string | null;
  fixedAmountMinor: number | null;
  percentTimes100: number | null;
  tieredSteps: { effectiveDate: string; amountMinor: number }[] | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export type IncreaseRuleDto = Omit<IncreaseRuleRecord, 'accountId'>;

export interface RentIncreaseHistoryRecord {
  id: string;
  accountId: string;
  contractId: string;
  increaseRuleId: string | null;
  effectiveDate: string;
  previousAmountMinor: number;
  newAmountMinor: number;
  currency: CurrencyCode;
  sourceType: IncreaseRuleSourceType;
  clauseRef: string | null;
  approvedByUserId: string | null;
  approvedAt: string;
  note: string | null;
}

export type RentIncreaseHistoryDto = Omit<RentIncreaseHistoryRecord, 'accountId'>;

export interface ReminderPreferencesRecord {
  accountId: string;
  leadDays: number[];
  quietHoursStart: number;
  quietHoursEnd: number;
  notifyHourLocal: number;
  digestMode: 'none' | 'daily' | 'weekly';
  timeZone: string;
  updatedAt: string;
}

export type ReminderPreferencesDto = Omit<ReminderPreferencesRecord, 'accountId'>;

export interface InAppNotificationRecord {
  id: string;
  accountId: string;
  kind: ReminderKind;
  title: string;
  body: string;
  contractId: string | null;
  rentPeriodId: string | null;
  eventDate: string | null;
  idempotencyKey: string;
  readAt: string | null;
  completedAt: string | null;
  snoozedUntil: string | null;
  createdAt: string;
}

export type InAppNotificationDto = Omit<InAppNotificationRecord, 'accountId'>;

export function toRentPeriodDto(
  row: RentPeriodRecord,
  asOf: CalendarDate,
): RentPeriodDto {
  const { accountId: _a, ...rest } = row;
  return {
    ...rest,
    displayPaymentStatus: effectivePaymentStatus(row.paymentStatus, row.dueDate, asOf),
  };
}

export function toIncreaseRuleDto(row: IncreaseRuleRecord): IncreaseRuleDto {
  const { accountId: _a, ...rest } = row;
  return rest;
}

export function toRentIncreaseHistoryDto(row: RentIncreaseHistoryRecord): RentIncreaseHistoryDto {
  const { accountId: _a, ...rest } = row;
  return rest;
}

export function toReminderPreferencesDto(row: ReminderPreferencesRecord): ReminderPreferencesDto {
  const { accountId: _a, ...rest } = row;
  return rest;
}

export function toInAppNotificationDto(row: InAppNotificationRecord): InAppNotificationDto {
  const { accountId: _a, ...rest } = row;
  return rest;
}