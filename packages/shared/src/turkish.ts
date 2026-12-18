const TURKISH_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
};

const TURKISH_COLLATOR = new Intl.Collator('tr-TR', {
  sensitivity: 'base',
  numeric: true,
});

/**
 * Türkçe arama ve filtreleme için İ/ı/I/i ve aksan katlama normalizasyonu.
 * Önce `tr-TR` yerel ayarında küçültme uygular; ardından aksanları temizler.
 */
export function normalizeTurkishSearch(input: string): string {
  const lowered = input.trim().toLocaleLowerCase('tr-TR');
  let mapped = '';
  for (const ch of lowered) {
    mapped += TURKISH_CHAR_MAP[ch] ?? ch;
  }
  return mapped
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compareTurkish(a: string, b: string): number {
  return TURKISH_COLLATOR.compare(a, b);
}

/**
 * CSV dışa aktarımında formül enjeksiyonunu (=, +, -, @, sekme, satır başı) etkisizleştirir.
 */
/**
 * Hücre formül olarak yorumlanmasın diye = + - @ ile başlayan metnin önüne kesme ekler.
 */
export function neutralizeFormulaText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function propertySearchText(parts: Array<string | null | undefined>): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ');
}

export function sanitizeCsvCell(value: string): string {
  const trimmed = value.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",;\t]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
