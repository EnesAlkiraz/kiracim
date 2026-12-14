// Yaygın sızmış ve Türkçe zayıf parolaların yerel kontrol listesi
const COMMON_BREACHED_PASSWORDS = new Set([
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  '123456789a',
  'password',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'abc123456',
  '11111111',
  '00000000',
  'admin1234',
  'letmein123',
  'welcome123',
  'istanbul123',
  'istanbul34',
  'ankara1234',
  'turkiye123',
  'kiracim123',
  'sifre12345',
  'parola1234',
  'galatasaray',
  'fenerbahce',
  'besiktas1903',
  'trabzonspor',
  'mustafa123',
  'mehmet1234',
  'ahmet12345',
  '1234qwer',
  'qwer1234',
  'aa123456',
  'passw0rd!',
]);

export interface PasswordValidationResult {
  valid: boolean;
  reasons: PasswordFailureReason[];
}

export type PasswordFailureReason =
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'MISSING_LOWERCASE'
  | 'MISSING_UPPERCASE'
  | 'MISSING_DIGIT'
  | 'COMMON_OR_BREACHED'
  | 'CONTAINS_EMAIL';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export function validatePasswordPolicy(password: string, email?: string): PasswordValidationResult {
  const reasons: PasswordFailureReason[] = [];
  const lowerAscii = password.toLowerCase();
  const lowerTr = password.toLocaleLowerCase('tr-TR');

  if (password.length < PASSWORD_MIN_LENGTH) {
    reasons.push('TOO_SHORT');
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    reasons.push('TOO_LONG');
  }
  if (!/[a-zçğıöşü]/.test(password)) {
    reasons.push('MISSING_LOWERCASE');
  }
  if (!/[A-ZÇĞİÖŞÜ]/.test(password)) {
    reasons.push('MISSING_UPPERCASE');
  }
  if (!/[0-9]/.test(password)) {
    reasons.push('MISSING_DIGIT');
  }
  if (
    COMMON_BREACHED_PASSWORDS.has(lowerAscii) ||
    COMMON_BREACHED_PASSWORDS.has(lowerTr) ||
    /^(.)\1+$/.test(password)
  ) {
    reasons.push('COMMON_OR_BREACHED');
  }
  if (email) {
    const localPart = email.split('@')[0]?.toLocaleLowerCase('tr-TR') ?? '';
    if (localPart.length >= 3 && (lowerTr.includes(localPart) || lowerAscii.includes(localPart))) {
      reasons.push('CONTAINS_EMAIL');
    }
  }

  return {
    valid: reasons.length === 0,
    reasons,
  };
}
