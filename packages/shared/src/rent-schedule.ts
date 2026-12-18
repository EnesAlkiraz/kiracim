import {
  addCalendarDays,
  addCalendarMonths,
  compareCalendarDates,
  dueDateForPaymentDay,
  maxCalendarDate,
  minCalendarDate,
  todayInTimeZone,
  type CalendarDate,
} from './calendar-dates.js';
import type { CurrencyCode } from './money.js';

/** Kullanıcının veritabanına kaydettiği ödeme durumu (gecikti iş kuralı ile türetilir). */
export const RENT_PERIOD_STORED_PAYMENT_STATUSES = [
  'pending',
  'paid',
  'partial',
  'cancelled',
] as const;
export type RentPeriodStoredPaymentStatus = (typeof RENT_PERIOD_STORED_PAYMENT_STATUSES)[number];

/** API/UI'da gösterilen efektif durum. */
export const RENT_PERIOD_DISPLAY_PAYMENT_STATUSES = [
  ...RENT_PERIOD_STORED_PAYMENT_STATUSES,
  'overdue',
] as const;
export type RentPeriodDisplayPaymentStatus = (typeof RENT_PERIOD_DISPLAY_PAYMENT_STATUSES)[number];

export const INCREASE_RULE_TYPES = [
  'fixed_amount',
  'percentage',
  'user_index',
  'tiered',
] as const;
export type IncreaseRuleType = (typeof INCREASE_RULE_TYPES)[number];

export const INCREASE_RULE_SOURCE_TYPES = [
  'user_entered',
  'contract_clause',
  'extracted_unverified',
] as const;
export type IncreaseRuleSourceType = (typeof INCREASE_RULE_SOURCE_TYPES)[number];

export const REMINDER_KINDS = [
  'rent_due',
  'rent_increase',
  'contract_end',
  'notice_deadline',
  'deposit_refund',
  'missing_document',
] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const RENT_INCREASE_LEGAL_DISCLAIMER_TR =
  'Bu hesaplama bilgi amaçlı bir tahmindir; hukuki danışmanlık değildir. Konut ve ticari kiralarda mevzuat farklı olabilir — yeni tutarı onaylamadan önce sözleşmenize ve hukuki danışmanınıza göre doğrulayın.';

export interface GeneratedRentPeriod {
  /** contractId:dueDate — idempotent üretim anahtarı */
  naturalKey: string;
  periodIndex: number;
  dueDate: CalendarDate;
  amountMinor: number;
  currency: CurrencyCode;
}

export interface RentPeriodGenerationInput {
  contractId: string;
  startDate: CalendarDate;
  endDate: CalendarDate | null;
  paymentDay: number;
  monthlyRentMinor: number;
  currency: CurrencyCode;
  /** Bugünden itibaren en fazla kaç ay ileri üretileceği (açık uçlu sözleşmeler için). */
  horizonMonths?: number;
  referenceToday?: CalendarDate;
}

/**
 * Yüzde artışı kuruş tamsayısında yuvarlar (tek politika: Math.round).
 * percentTimes100: 25.00% → 2500
 */
export function applyPercentageIncreaseMinor(amountMinor: number, percentTimes100: number): number {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError('amountMinor güvenli pozitif tamsayı olmalıdır.');
  }
  if (!Number.isSafeInteger(percentTimes100) || percentTimes100 < 0) {
    throw new RangeError('percentTimes100 güvenli tamsayı olmalıdır.');
  }
  const factor = 1 + percentTimes100 / 10_000;
  return Math.round(amountMinor * factor);
}

export function effectivePaymentStatus(
  stored: RentPeriodStoredPaymentStatus,
  dueDate: CalendarDate,
  asOf: CalendarDate = todayInTimeZone(),
): RentPeriodDisplayPaymentStatus {
  if (stored === 'pending' || stored === 'partial') {
    if (compareCalendarDates(dueDate, asOf) < 0) return 'overdue';
  }
  return stored;
}

function firstDueOnOrAfterStart(startDate: CalendarDate, paymentDay: number): CalendarDate {
  const parts = startDate.split('-');
  const y = Number.parseInt(parts[0] ?? '', 10);
  const m = Number.parseInt(parts[1] ?? '', 10);
  let candidate = dueDateForPaymentDay(y, m, paymentDay);
  if (compareCalendarDates(candidate, startDate) < 0) {
    const next = addCalendarMonths(`${y}-${String(m).padStart(2, '0')}-01`, 1);
    const ny = Number.parseInt(next.slice(0, 4), 10);
    const nm = Number.parseInt(next.slice(5, 7), 10);
    candidate = dueDateForPaymentDay(ny, nm, paymentDay);
  }
  return candidate;
}

/** Sözleşmeden aylık kira dönemlerini idempotent anahtarlarla üretir. */
export function generateRentPeriods(input: RentPeriodGenerationInput): GeneratedRentPeriod[] {
  const horizonMonths = input.horizonMonths ?? 24;
  const today = input.referenceToday ?? todayInTimeZone();
  const horizonEnd = addCalendarMonths(
    `${today.slice(0, 7)}-01`,
    horizonMonths + 1,
  );
  const contractEnd = input.endDate ?? horizonEnd;
  const generationEnd = minCalendarDate(contractEnd, horizonEnd);

  let due = firstDueOnOrAfterStart(input.startDate, input.paymentDay);
  const periods: GeneratedRentPeriod[] = [];
  let index = 0;
  const maxPeriods = 600;

  while (
    compareCalendarDates(due, generationEnd) <= 0 &&
    index < maxPeriods &&
    (!input.endDate || compareCalendarDates(due, input.endDate) <= 0)
  ) {
    periods.push({
      naturalKey: `${input.contractId}:${due}`,
      periodIndex: index,
      dueDate: due,
      amountMinor: input.monthlyRentMinor,
      currency: input.currency,
    });
    index += 1;
    const dueParts = due.split('-');
    const y = Number.parseInt(dueParts[0] ?? '', 10);
    const m = Number.parseInt(dueParts[1] ?? '', 10);
    const nextMonthAnchor = addCalendarMonths(`${y}-${String(m).padStart(2, '0')}-01`, 1);
    const ny = Number.parseInt(nextMonthAnchor.slice(0, 4), 10);
    const nm = Number.parseInt(nextMonthAnchor.slice(5, 7), 10);
    due = dueDateForPaymentDay(ny, nm, input.paymentDay);
  }

  return periods;
}

export interface IncreaseRuleParams {
  type: IncreaseRuleType;
  intervalMonths: number;
  firstEffectiveDate: CalendarDate;
  /** fixed_amount → kuruş; percentage/user_index → yüzde×100 (25% → 2500) */
  valueMinorOrBps: number;
  tieredSteps?: { effectiveDate: CalendarDate; amountMinor: number }[];
}

export interface IncreaseForecastItem {
  effectiveDate: CalendarDate;
  previousAmountMinor: number;
  forecastAmountMinor: number;
  currency: CurrencyCode;
  isEstimate: true;
  legalDisclaimer: typeof RENT_INCREASE_LEGAL_DISCLAIMER_TR;
}

export function buildIncreaseForecast(params: {
  rule: IncreaseRuleParams;
  baseAmountMinor: number;
  currency: CurrencyCode;
  horizonMonths?: number;
  referenceToday?: CalendarDate;
}): IncreaseForecastItem[] {
  const horizonMonths = params.horizonMonths ?? 24;
  const today = params.referenceToday ?? todayInTimeZone();
  const horizonEnd = addCalendarMonths(today, horizonMonths);
  const items: IncreaseForecastItem[] = [];
  let current = params.baseAmountMinor;
  let nextDate = params.rule.firstEffectiveDate;

  if (params.rule.type === 'tiered' && params.rule.tieredSteps?.length) {
    for (const step of [...params.rule.tieredSteps].sort((a, b) =>
      compareCalendarDates(a.effectiveDate, b.effectiveDate),
    )) {
      if (compareCalendarDates(step.effectiveDate, horizonEnd) > 0) break;
      if (compareCalendarDates(step.effectiveDate, today) < 0) {
        current = step.amountMinor;
        continue;
      }
      items.push({
        effectiveDate: step.effectiveDate,
        previousAmountMinor: current,
        forecastAmountMinor: step.amountMinor,
        currency: params.currency,
        isEstimate: true,
        legalDisclaimer: RENT_INCREASE_LEGAL_DISCLAIMER_TR,
      });
      current = step.amountMinor;
    }
    return items;
  }

  while (compareCalendarDates(nextDate, horizonEnd) <= 0 && items.length < 48) {
    let forecast = current;
    if (params.rule.type === 'fixed_amount') {
      forecast = current + params.rule.valueMinorOrBps;
    } else if (params.rule.type === 'percentage' || params.rule.type === 'user_index') {
      forecast = applyPercentageIncreaseMinor(current, params.rule.valueMinorOrBps);
    }

    if (compareCalendarDates(nextDate, today) >= 0) {
      items.push({
        effectiveDate: nextDate,
        previousAmountMinor: current,
        forecastAmountMinor: forecast,
        currency: params.currency,
        isEstimate: true,
        legalDisclaimer: RENT_INCREASE_LEGAL_DISCLAIMER_TR,
      });
    }
    current = forecast;
    nextDate = addCalendarMonths(nextDate, params.rule.intervalMonths);
  }

  return items;
}

/** Fesih/yenileme bildirim son günü = bitiş − notice günü. */
export function noticeDeadlineDate(
  contractEndDate: CalendarDate,
  noticePeriodDays: number,
): CalendarDate {
  return addCalendarDays(contractEndDate, -noticePeriodDays);
}

export function defaultReminderLeadDays(): number[] {
  return [30, 7, 1];
}