import {
  addCalendarDays,
  buildIncreaseForecast,
  compareCalendarDates,
  noticeDeadlineDate,
  todayInTimeZone,
  type ReminderKind,
} from '@kiracim/shared';
import type { LeaseContractDto } from '../lease-contracts/lease-contract.types.js';
import type { IncreaseRuleDto, RentPeriodDto, ReminderPreferencesDto } from './rent-schedule.types.js';

export interface PlannedReminder {
  kind: ReminderKind;
  title: string;
  body: string;
  contractId: string;
  rentPeriodId: string | null;
  eventDate: string;
  idempotencyKey: string;
}

function genericBody(kind: ReminderKind): string {
  switch (kind) {
    case 'rent_due':
      return 'Yaklaşan kira vadesi için ödeme durumunu güncelleyebilirsiniz.';
    case 'rent_increase':
      return 'Tahmini kira artışını inceleyip onaylayabilirsiniz. Tutar bilgi amaçlıdır.';
    case 'contract_end':
      return 'Sözleşme bitiş tarihi yaklaşıyor.';
    case 'notice_deadline':
      return 'Fesih veya yenileme bildirimi için son gün yaklaşıyor.';
    case 'deposit_refund':
      return 'Depozito iadesi veya sözleşme kapanışı için işlem yapmanız gerekebilir.';
    case 'missing_document':
      return 'Eksik sözleşme belgesi kaydı bulunuyor.';
    default:
      return 'Hatırlatma';
  }
}

export function planRemindersForContract(params: {
  contract: LeaseContractDto;
  periods: RentPeriodDto[];
  increaseRule: IncreaseRuleDto | null;
  preferences: ReminderPreferencesDto;
  referenceToday?: string;
}): PlannedReminder[] {
  const today = params.referenceToday ?? todayInTimeZone(params.preferences.timeZone);
  const leadDays = [...params.preferences.leadDays].sort((a, b) => b - a);
  const planned: PlannedReminder[] = [];

  for (const period of params.periods) {
    if (period.paymentStatus === 'cancelled' || period.paymentStatus === 'paid') continue;
    for (const lead of leadDays) {
      const triggerOn = addCalendarDays(period.dueDate, -lead);
      if (compareCalendarDates(triggerOn, today) !== 0) continue;
      const kind: ReminderKind = 'rent_due';
      planned.push({
        kind,
        title: 'Kira vadesi hatırlatması',
        body: genericBody(kind),
        contractId: params.contract.id,
        rentPeriodId: period.id,
        eventDate: period.dueDate,
        idempotencyKey: `rent_due:${params.contract.id}:${period.dueDate}:lead${lead}`,
      });
    }
  }

  if (params.increaseRule) {
    const valueMinorOrBps =
      params.increaseRule.ruleType === 'fixed_amount'
        ? (params.increaseRule.fixedAmountMinor ?? 0)
        : (params.increaseRule.percentTimes100 ?? 0);
    const base =
      params.periods
        .filter((p) => compareCalendarDates(p.dueDate, today) <= 0)
        .sort((a, b) => compareCalendarDates(b.dueDate, a.dueDate))[0]?.amountMinor ??
      params.contract.monthlyRentMinor;

    const ruleParams = {
      type: params.increaseRule.ruleType,
      intervalMonths: params.increaseRule.intervalMonths,
      firstEffectiveDate: params.increaseRule.firstEffectiveDate,
      valueMinorOrBps,
      ...(params.increaseRule.tieredSteps ? { tieredSteps: params.increaseRule.tieredSteps } : {}),
    };
    const forecasts = buildIncreaseForecast({
      rule: ruleParams,
      baseAmountMinor: base,
      currency: params.contract.currency,
      referenceToday: today,
    });

    for (const item of forecasts) {
      for (const lead of leadDays) {
        const triggerOn = addCalendarDays(item.effectiveDate, -lead);
        if (compareCalendarDates(triggerOn, today) !== 0) continue;
        const kind: ReminderKind = 'rent_increase';
        planned.push({
          kind,
          title: 'Kira artış tahmini hatırlatması',
          body: genericBody(kind),
          contractId: params.contract.id,
          rentPeriodId: null,
          eventDate: item.effectiveDate,
          idempotencyKey: `rent_increase:${params.contract.id}:${item.effectiveDate}:lead${lead}`,
        });
      }
    }
  }

  if (params.contract.endDate) {
    for (const lead of leadDays) {
      const triggerOn = addCalendarDays(params.contract.endDate, -lead);
      if (compareCalendarDates(triggerOn, today) === 0) {
        planned.push({
          kind: 'contract_end',
          title: 'Sözleşme bitiş hatırlatması',
          body: genericBody('contract_end'),
          contractId: params.contract.id,
          rentPeriodId: null,
          eventDate: params.contract.endDate,
          idempotencyKey: `contract_end:${params.contract.id}:${params.contract.endDate}:lead${lead}`,
        });
      }
    }

    const noticeDate = noticeDeadlineDate(params.contract.endDate, params.contract.noticePeriodDays);
    for (const lead of leadDays) {
      const triggerOn = addCalendarDays(noticeDate, -lead);
      if (compareCalendarDates(triggerOn, today) === 0) {
        planned.push({
          kind: 'notice_deadline',
          title: 'Bildirim son günü hatırlatması',
          body: genericBody('notice_deadline'),
          contractId: params.contract.id,
          rentPeriodId: null,
          eventDate: noticeDate,
          idempotencyKey: `notice_deadline:${params.contract.id}:${noticeDate}:lead${lead}`,
        });
      }
    }

    if (
      params.contract.depositMinor > 0 &&
      params.contract.depositRefundStatus === 'held' &&
      compareCalendarDates(params.contract.endDate, today) <= 0
    ) {
      planned.push({
        kind: 'deposit_refund',
        title: 'Depozito iadesi hatırlatması',
        body: genericBody('deposit_refund'),
        contractId: params.contract.id,
        rentPeriodId: null,
        eventDate: params.contract.endDate,
        idempotencyKey: `deposit_refund:${params.contract.id}:${params.contract.endDate}`,
      });
    }
  }

  return planned;
}