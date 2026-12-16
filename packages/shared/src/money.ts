export const CURRENCIES = ['TRY', 'USD', 'EUR'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

const CURRENCY_FORMATTERS: Record<CurrencyCode, Intl.NumberFormat> = {
  TRY: new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
  USD: new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
  EUR: new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
};

/**
 * Kuruş/cent tamsayı değerini tr-TR yerel ayarında biçimlendirir.
 */
export function formatMoneyTr(minorUnits: number, currency: CurrencyCode): string {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new RangeError('Parasal tutar güvenli tamsayı (minor unit) olmalıdır.');
  }
  const major = minorUnits / 100;
  return CURRENCY_FORMATTERS[currency].format(major);
}

/**
 * Kullanıcı veya CSV girdisindeki parasal değeri kayan nokta hatası olmadan
 * tamsayı kuruş/cent (minor unit) değerine dönüştürür.
 * Örnekler: "15000", "15.000,50", "15000.5", "0"
 */
export function parseMajorAmountToMinor(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // tr-TR binlik nokta + ondalık virgül: 15.000,50
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // Yalnızca binlik ayırıcı nokta: 15.000
    normalized = cleaned.replace(/\./g, '');
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return null;

  const wholePart = Number.parseInt(match[1] ?? '0', 10);
  const fracRaw = (match[2] ?? '').padEnd(2, '0');
  const fracPart = Number.parseInt(fracRaw || '0', 10);
  const minor = wholePart * 100 + fracPart;

  if (!Number.isSafeInteger(minor) || minor < 0) return null;
  return minor;
}

/**
 * YYYY-MM-DD biçimindeki takvim tarihini gerçek takvim gününe göre doğrular.
 */
export function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Yapım yılından bina yaşını türetir (gelecek yıllar veya null için null döner).
 */
export function computePropertyAge(
  builtYear: number | null,
  referenceYear = new Date().getUTCFullYear(),
): number | null {
  if (builtYear === null) return null;
  const age = referenceYear - builtYear;
  return age >= 0 ? age : 0;
}
