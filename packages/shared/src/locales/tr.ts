import { ERROR_CODES, type ErrorCode } from '../errors.js';
import type { PasswordFailureReason } from '../password-policy.js';

export const TR_ERROR_MESSAGES: Record<ErrorCode, string> = {
  [ERROR_CODES.VALIDATION_ERROR]: 'Girilen bilgiler doğrulanamadı. Lütfen alanları kontrol edin.',
  [ERROR_CODES.UNAUTHORIZED]: 'Oturum doğrulanamadı. Lütfen tekrar giriş yapın.',
  [ERROR_CODES.FORBIDDEN]: 'Bu işlem veya kaynak için yetkiniz bulunmuyor.',
  [ERROR_CODES.NOT_FOUND]: 'Aradığınız kayıt bulunamadı.',
  [ERROR_CODES.CONFLICT]: 'Bu bilgiyle kayıtlı bir hesap zaten mevcut.',
  [ERROR_CODES.RATE_LIMITED]: 'Çok fazla deneme yaptınız. Lütfen biraz bekleyip tekrar deneyin.',
  [ERROR_CODES.WEAK_PASSWORD]: 'Seçtiğiniz parola güvenlik kurallarını karşılamıyor.',
  [ERROR_CODES.EMAIL_NOT_VERIFIED]: 'Devam etmek için e-posta adresinizi doğrulamanız gerekiyor.',
  [ERROR_CODES.MFA_REQUIRED]: 'İki adımlı doğrulama kodu gerekiyor.',
  [ERROR_CODES.INVALID_MFA_CODE]: 'Doğrulama kodu geçersiz veya süresi dolmuş.',
  [ERROR_CODES.TOKEN_REUSE_DETECTED]:
    'Güvenlik nedeniyle bu oturum sonlandırıldı. Lütfen yeniden giriş yapın.',
  [ERROR_CODES.ACCOUNT_LOCKED]:
    'Çok fazla hatalı giriş denemesi nedeniyle hesabınız geçici olarak kilitlendi.',
  [ERROR_CODES.INTERNAL_ERROR]: 'Beklenmeyen bir sunucu hatası oluştu. Lütfen tekrar deneyin.',
};

export const TR_PASSWORD_REASON_MESSAGES: Record<PasswordFailureReason, string> = {
  TOO_SHORT: 'Parola en az 10 karakter olmalıdır.',
  TOO_LONG: 'Parola en fazla 128 karakter olabilir.',
  MISSING_LOWERCASE: 'Parola en az bir küçük harf içermelidir.',
  MISSING_UPPERCASE: 'Parola en az bir büyük harf içermelidir.',
  MISSING_DIGIT: 'Parola en az bir rakam içermelidir.',
  COMMON_OR_BREACHED: 'Bu parola çok yaygın veya daha önce sızmış parolalar arasında.',
  CONTAINS_EMAIL: 'Parola e-posta adresinizin kullanıcı adını içeremez.',
};

export const TR_VALIDATION_MESSAGES = {
  DELETE_CONFIRMATION_REQUIRED: 'Onay metni "HESABIMI SİL" olmalıdır.',
  INVALID_CALENDAR_DATE: 'Tarih geçerli bir takvim günü olmalı (YYYY-AA-GG).',
  NET_EXCEEDS_GROSS: 'Net alan brüt alandan büyük olamaz.',
  INVALID_FILE_NAME: 'Dosya adı yol veya üst dizin içeremez.',
  END_DATE_BEFORE_START: 'Bitiş tarihi başlangıç tarihinden önce olamaz.',
} as const;
