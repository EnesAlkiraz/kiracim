export function formatDateTr(value: string | null | undefined): string {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function formatMonthYearTr(isoDate: string, monthNames: readonly string[]): string {
  const year = isoDate.slice(0, 4);
  const month = Number.parseInt(isoDate.slice(5, 7), 10);
  const name = monthNames[month - 1];
  return name ? `${name} ${year}` : year;
}

export function formatYearMonthTr(yearMonth: string, monthNames: readonly string[]): string {
  const year = yearMonth.slice(0, 4);
  const month = Number.parseInt(yearMonth.slice(5, 7), 10);
  const name = monthNames[month - 1];
  return name ? `${name} ${year}` : yearMonth;
}

export function isPaymentDayOutOfRange(value: string): boolean {
  if (!value.trim()) return false;
  const day = Number.parseInt(value, 10);
  if (!Number.isFinite(day)) return true;
  return day < 1 || day > 28;
}
