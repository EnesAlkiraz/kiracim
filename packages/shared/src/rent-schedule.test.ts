import { describe, expect, it } from 'vitest';
import { addCalendarMonths } from './calendar-dates.js';
import {
  applyPercentageIncreaseMinor,
  buildIncreaseForecast,
  effectivePaymentStatus,
  generateRentPeriods,
  noticeDeadlineDate,
} from './rent-schedule.js';

describe('kira takvimi domain', () => {
  it('31 Ocak + 1 ay ay sonuna sıkışır', () => {
    expect(addCalendarMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addCalendarMonths('2024-01-31', 1)).toBe('2024-02-29');
  });

  it('ödeme günü 31 ile Şubat vadeleri ay sonuna düşer', () => {
    const periods = generateRentPeriods({
      contractId: '11111111-1111-1111-1111-111111111111',
      startDate: '2026-01-15',
      endDate: '2026-04-30',
      paymentDay: 31,
      monthlyRentMinor: 250_000,
      currency: 'TRY',
      referenceToday: '2026-01-01',
    });
    const dueDates = periods.map((p) => p.dueDate);
    expect(dueDates).toContain('2026-01-31');
    expect(dueDates).toContain('2026-02-28');
    expect(dueDates).toContain('2026-03-31');
  });

  it('idempotent doğal anahtar üretir', () => {
    const input = {
      contractId: '22222222-2222-2222-2222-222222222222',
      startDate: '2025-07-01',
      endDate: '2026-06-30',
      paymentDay: 5,
      monthlyRentMinor: 300_000,
      currency: 'TRY' as const,
      referenceToday: '2025-06-01',
    };
    const a = generateRentPeriods(input);
    const b = generateRentPeriods(input);
    expect(a.map((p) => p.naturalKey)).toEqual(b.map((p) => p.naturalKey));
    expect(a[0]?.dueDate).toBe('2025-07-05');
  });

  it('gecikmiş ödeme durumunu kullanıcı kaydını ezmeden hesaplar', () => {
    expect(effectivePaymentStatus('paid', '2025-01-01', '2026-01-01')).toBe('paid');
    expect(effectivePaymentStatus('pending', '2025-01-01', '2026-01-01')).toBe('overdue');
    expect(effectivePaymentStatus('cancelled', '2025-01-01', '2026-01-01')).toBe('cancelled');
  });

  it('6 ayda bir +5000 ₺ sabit artış tahmini üretir', () => {
    const items = buildIncreaseForecast({
      rule: {
        type: 'fixed_amount',
        intervalMonths: 6,
        firstEffectiveDate: '2026-01-01',
        valueMinorOrBps: 500_000,
      },
      baseAmountMinor: 2_000_000,
      currency: 'TRY',
      referenceToday: '2025-06-01',
      horizonMonths: 24,
    });
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(items[0]?.forecastAmountMinor).toBe(2_500_000);
    expect(items[0]?.isEstimate).toBe(true);
    expect(items[0]?.legalDisclaimer.length).toBeGreaterThan(20);
  });

  it('yüzde artışında yuvarlama politikasını uygular', () => {
    expect(applyPercentageIncreaseMinor(10_001, 2500)).toBe(12_501);
    expect(applyPercentageIncreaseMinor(33_333, 1000)).toBe(36_666);
  });

  it('bildirim son gününü hesaplar', () => {
    expect(noticeDeadlineDate('2027-06-30', 90)).toBe('2027-04-01');
  });
});