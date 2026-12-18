import { isValidCalendarDate } from './money.js';

export type CalendarDate = string;

interface Ymd {
  year: number;
  month: number;
  day: number;
}

function parseYmd(value: CalendarDate): Ymd | null {
  if (!isValidCalendarDate(value)) return null;
  const parts = value.split('-');
  const year = Number.parseInt(parts[0] ?? '', 10);
  const month = Number.parseInt(parts[1] ?? '', 10);
  const day = Number.parseInt(parts[2] ?? '', 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return { year, month, day };
}

export function formatYmd({ year, month, day }: Ymd): CalendarDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Takvim tarihlerini YYYY-MM-DD sözlük sırasıyla karşılaştırır. */
export function compareCalendarDates(a: CalendarDate, b: CalendarDate): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Ödeme günü (1–31) ile ay/yıl için vade takvim tarihi.
 * Ayda gün yoksa (ör. 31 Şubat) ayın son günü kullanılır.
 */
export function dueDateForPaymentDay(year: number, month: number, paymentDay: number): CalendarDate {
  const dim = daysInMonth(year, month);
  const day = Math.min(Math.max(1, paymentDay), dim);
  return formatYmd({ year, month, day });
}

/**
 * Takvim tarihine ay ekler; hedef ayda gün yoksa ayın son gününe sıkıştırır.
 */
export function addCalendarMonths(date: CalendarDate, months: number): CalendarDate {
  const ymd = parseYmd(date);
  if (!ymd) throw new RangeError('Geçersiz takvim tarihi');
  const totalMonths = ymd.year * 12 + (ymd.month - 1) + months;
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  const dim = daysInMonth(year, month);
  const day = Math.min(ymd.day, dim);
  return formatYmd({ year, month, day });
}

export function addCalendarDays(date: CalendarDate, days: number): CalendarDate {
  const ymd = parseYmd(date);
  if (!ymd) throw new RangeError('Geçersiz takvim tarihi');
  const utc = Date.UTC(ymd.year, ymd.month - 1, ymd.day + days);
  const probe = new Date(utc);
  return formatYmd({
    year: probe.getUTCFullYear(),
    month: probe.getUTCMonth() + 1,
    day: probe.getUTCDate(),
  });
}

/** İş kuralları için Europe/Istanbul takvim “bugün” değeri. */
export function todayInTimeZone(timeZone = 'Europe/Istanbul'): CalendarDate {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return formatted;
}

export function minCalendarDate(a: CalendarDate, b: CalendarDate): CalendarDate {
  return compareCalendarDates(a, b) <= 0 ? a : b;
}

export function maxCalendarDate(a: CalendarDate, b: CalendarDate): CalendarDate {
  return compareCalendarDates(a, b) >= 0 ? a : b;
}