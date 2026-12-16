import { describe, expect, it } from 'vitest';
import { formatMoneyTr, isValidCalendarDate, parseMajorAmountToMinor } from './money.js';
import { createPropertySchema } from './schemas/property.js';
import { neutralizeFormulaText, normalizeTurkishSearch } from './turkish.js';

describe('para, tarih ve Türkçe arama', () => {
  it('İ/ı ve aksan katlamasını arama anahtarına çevirir', () => {
    expect(normalizeTurkishSearch('İstanbul')).toBe('istanbul');
    expect(normalizeTurkishSearch('ığdır')).toBe('igdir');
    expect(normalizeTurkishSearch('Şişli')).toBe('sisli');
    expect(normalizeTurkishSearch('Iğdır')).toBe(normalizeTurkishSearch('ığdır'));
  });

  it('tutarı kuruş tamsayısına çevirir ve tr-TR gösterir', () => {
    expect(parseMajorAmountToMinor('15.000,50')).toBe(1_500_050);
    expect(parseMajorAmountToMinor('15000.5')).toBe(1_500_050);
    expect(parseMajorAmountToMinor('-1')).toBeNull();
    expect(formatMoneyTr(1_500_050, 'TRY')).toContain('15.000,50');
    expect(isValidCalendarDate('2026-02-31')).toBe(false);
    expect(isValidCalendarDate('2024-02-29')).toBe(true);
  });

  it('fazladan hesap alanını ve formül metnini kabul etmez', () => {
    const parsed = createPropertySchema.safeParse({
      name: 'Ev',
      addressLine: 'Adres satırı 1',
      city: 'Ankara',
      district: 'Çankaya',
      propertyType: 'residential',
      accountId: '11111111-1111-1111-1111-111111111111',
    });
    expect(parsed.success).toBe(false);
    expect(neutralizeFormulaText('=HYPERLINK("x")').startsWith("'")).toBe(true);
  });
});
