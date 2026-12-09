import { describe, expect, it } from 'vitest';
import { validatePasswordPolicy } from './password-policy.js';

describe('validatePasswordPolicy', () => {
  it('güçlü bir parolayı kabul eder', () => {
    const result = validatePasswordPolicy('KiraTakip2026!Guvenli', 'ayse@ornek.invalid');
    expect(result.valid).toBe(true);
    expect(result.reasons).toHaveLength(0);
  });

  it('yaygın/sızmış parolaları reddeder', () => {
    const result = validatePasswordPolicy('Istanbul123', 'ayse@ornek.invalid');
    expect(result.valid).toBe(false);
    expect(result.reasons).toContain('COMMON_OR_BREACHED');
  });

  it('kısa veya eksik karakter sınıfına sahip parolaları reddeder', () => {
    const result = validatePasswordPolicy('kisa1A', 'ayse@ornek.invalid');
    expect(result.valid).toBe(false);
    expect(result.reasons).toContain('TOO_SHORT');
  });

  it('e-posta kullanıcı adını içeren parolayı reddeder', () => {
    const result = validatePasswordPolicy('AyseYilmaz2026!', 'ayseyilmaz@ornek.invalid');
    expect(result.valid).toBe(false);
    expect(result.reasons).toContain('CONTAINS_EMAIL');
  });
});
