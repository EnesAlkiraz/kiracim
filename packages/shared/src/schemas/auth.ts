import { z } from 'zod';
import { TR_VALIDATION_MESSAGES } from '../locales/tr.js';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../password-policy.js';

const emailSchema = z.string().trim().email().max(254).toLowerCase();
const deviceNameSchema = z.string().trim().min(1).max(120);
const passwordInputSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordInputSchema,
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s()-]{10,20}$/)
    .optional(),
  deviceName: deviceNameSchema.optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  totpCode: totpCodeSchema.optional(),
  deviceName: deviceNameSchema.optional(),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16).max(256),
});

export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export const requestPasswordResetSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(256),
  newPassword: passwordInputSchema,
});

export const accountRecoverySchema = z.object({
  email: emailSchema,
  recoveryCode: z.string().trim().min(8).max(64),
  newPassword: passwordInputSchema,
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(20).max(512),
  deviceName: deviceNameSchema.optional(),
});

export const logoutSchema = z.object({
  refreshToken: z.string().trim().min(20).max(512),
});

export const revokeSessionParamsSchema = z.object({
  sessionId: z.string().uuid(),
});

export const totpVerifySchema = z.object({
  code: totpCodeSchema,
});

export const totpDisableSchema = z.object({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  code: totpCodeSchema,
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  confirmationText: z
    .string()
    .trim()
    .refine(
      (val) =>
        val.toLocaleUpperCase('tr-TR') === 'HESABIMI SİL' || val.toUpperCase() === 'HESABIMI SIL',
      { message: TR_VALIDATION_MESSAGES.DELETE_CONFIRMATION_REQUIRED },
    ),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type AccountRecoveryInput = z.infer<typeof accountRecoverySchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type TotpVerifyInput = z.infer<typeof totpVerifySchema>;
export type TotpDisableInput = z.infer<typeof totpDisableSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
