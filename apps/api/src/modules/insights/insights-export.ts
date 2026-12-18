import { formatMoneyTr, sanitizeCsvCell, type CurrencyCode } from '@kiracim/shared';
import type { RentYieldRow, YearlyRentSummary } from '@kiracim/shared';

export function rentYieldToCsv(rows: RentYieldRow[]): string {
  const header = [
    'mulk',
    'tur',
    'bolum',
    'doluluk',
    'kiraci',
    'guncel_kira',
    'para_birimi',
    'yil_toplam_tahsil',
  ];
  const lines = [header.join(';')];
  for (const row of rows) {
    const rent =
      row.currentMonthlyRentMinor !== null && row.currency
        ? formatMoneyTr(row.currentMonthlyRentMinor, row.currency)
        : '';
    const collected =
      row.collectedCurrency && row.collectedYtdMinor > 0
        ? formatMoneyTr(row.collectedYtdMinor, row.collectedCurrency)
        : '0';
    lines.push(
      [
        sanitizeCsvCell(row.propertyName),
        sanitizeCsvCell(row.propertyType),
        sanitizeCsvCell(row.unitLabel),
        sanitizeCsvCell(row.occupancyStatus),
        sanitizeCsvCell(row.tenantName ?? ''),
        sanitizeCsvCell(rent),
        sanitizeCsvCell(row.currency ?? ''),
        sanitizeCsvCell(collected),
      ].join(';'),
    );
  }
  return lines.join('\n');
}

export function yearlySummaryToCsv(summary: YearlyRentSummary): string {
  const header = ['ay', 'beklenen', 'kaydedilen', 'para_birimi'];
  const lines = [header.join(';')];
  for (const month of summary.months) {
    lines.push(
      [
        sanitizeCsvCell(String(month.month)),
        sanitizeCsvCell(formatMoneyTr(month.expectedMinor, summary.currency as CurrencyCode)),
        sanitizeCsvCell(formatMoneyTr(month.recordedMinor, summary.currency as CurrencyCode)),
        sanitizeCsvCell(summary.currency),
      ].join(';'),
    );
  }
  return lines.join('\n');
}