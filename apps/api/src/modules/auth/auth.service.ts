import { randomUUID } from 'node:crypto';
import {
  ERROR_CODES,
  TR_PASSWORD_REASON_MESSAGES,
  validatePasswordPolicy,
  type AccountRecoveryInput,
  type DeleteAccountInput,
  type LoginInput,
  type LogoutInput,
  type RefreshTokenInput,
  type RegisterInput,
  type RequestPasswordResetInput,
  type ResetPasswordInput,
  type TotpDisableInput,
  type TotpVerifyInput,
  type VerifyEmailInput,
} from '@kiracim/shared';
import * as OTPAuth from 'otpauth';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../lib/app-error.js';
import {
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  generateRecoveryCodes,
  hashPassword,
  hashToken,
  maskIp,
  verifyPassword,
} from '../../lib/crypto.js';
import { signAccessToken } from '../../lib/jwt.js';
import type { Mailer } from '../../lib/mailer.js';
import type { AccountExportData, AuthRepository } from './auth.repository.js';

export interface RequestContext {
  correlationId: string;
  ip?: string;
  userAgent?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  sessionId: string;
}

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCK_MINUTES = 15;
const EMAIL_VERIFY_TTL_HOURS = 24;
const PASSWORD_RESET_TTL_MINUTES = 30;
const ACCOUNT_DELETION_GRACE_DAYS = 14;

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly mailer: Mailer,
    private readonly config: AppConfig,
  ) {}

  async register(input: RegisterInput, ctx: RequestContext) {
    this.assertPasswordPolicy(input.password, input.email);

    const existing = await this.repo.lookupUserByEmail(input.email);
    if (existing) {
      throw new AppError(ERROR_CODES.CONFLICT, 409);
    }

    const passwordHash = await hashPassword(input.password);
    const recovery = generateRecoveryCodes(6);

    let created: { accountId: string; userId: string };
    try {
      created = await this.repo.registerAccount({
        email: input.email,
        fullName: input.fullName,
        phone: input.phone ?? null,
        passwordHash,
        recoveryCodesHash: recovery.hashes,
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new AppError(ERROR_CODES.CONFLICT, 409);
      }
      throw err;
    }

    const verifyToken = generateOpaqueToken(32);
    await this.repo.createVerificationToken({
      accountId: created.accountId,
      userId: created.userId,
      purpose: 'email_verify',
      tokenHash: hashToken(verifyToken),
      expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_HOURS * 60 * 60 * 1000),
    });

    await this.mailer.send({
      to: input.email,
      subject: 'Kiracım — E-posta Adresinizi Doğrulayın',
      purpose: 'email_verify',
      token: verifyToken,
    });

    await this.repo.appendAuditEvent({
      accountId: created.accountId,
      actorUserId: created.userId,
      eventType: 'account_registered',
      correlationId: ctx.correlationId,
    });

    return {
      userId: created.userId,
      accountId: created.accountId,
      emailVerificationRequired: true,
      recoveryCodes: recovery.plain,
    };
  }

  async verifyEmail(input: VerifyEmailInput, ctx: RequestContext): Promise<void> {
    const tokenRecord = await this.repo.lookupVerificationToken(
      hashToken(input.token),
      'email_verify',
    );
    if (!tokenRecord || tokenRecord.usedAt !== null || tokenRecord.expiresAt <= new Date()) {
      throw new AppError(
        ERROR_CODES.UNAUTHORIZED,
        401,
        'Doğrulama bağlantısı geçersiz veya süresi dolmuş.',
      );
    }

    const verified = await this.repo.markEmailVerified(
      tokenRecord.accountId,
      tokenRecord.userId,
      tokenRecord.tokenId,
    );
    if (!verified) {
      throw new AppError(
        ERROR_CODES.UNAUTHORIZED,
        401,
        'Doğrulama bağlantısı geçersiz veya süresi dolmuş.',
      );
    }
    await this.repo.appendAuditEvent({
      accountId: tokenRecord.accountId,
      actorUserId: tokenRecord.userId,
      eventType: 'email_verified',
      correlationId: ctx.correlationId,
    });
  }

  async resendVerification(email: string, ctx: RequestContext): Promise<void> {
    const user = await this.repo.lookupUserByEmail(email);
    if (!user || user.emailVerifiedAt !== null || user.accountStatus !== 'active') {
      // E-posta numaralandırmasını (enumeration) önlemek için sessizce dön
      return;
    }

    const verifyToken = generateOpaqueToken(32);
    await this.repo.createVerificationToken({
      accountId: user.accountId,
      userId: user.userId,
      purpose: 'email_verify',
      tokenHash: hashToken(verifyToken),
      expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_HOURS * 60 * 60 * 1000),
    });

    await this.mailer.send({
      to: user.email,
      subject: 'Kiracım — E-posta Doğrulama',
      purpose: 'email_verify',
      token: verifyToken,
    });

    await this.repo.appendAuditEvent({
      accountId: user.accountId,
      actorUserId: user.userId,
      eventType: 'account_registered',
      correlationId: ctx.correlationId,
      metadata: { resentVerification: true },
    });
  }

  async login(input: LoginInput, ctx: RequestContext): Promise<TokenPair> {
    const user = await this.repo.lookupUserByEmail(input.email);
    if (!user || user.accountStatus !== 'active') {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401, 'E-posta veya parola hatalı.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError(ERROR_CODES.ACCOUNT_LOCKED, 423);
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      const lockState = await this.repo.recordFailedLogin(
        user.accountId,
        user.userId,
        MAX_FAILED_LOGIN_ATTEMPTS,
        LOGIN_LOCK_MINUTES,
      );
      await this.repo.appendAuditEvent({
        accountId: user.accountId,
        actorUserId: user.userId,
        eventType: lockState.lockedUntil ? 'login_locked' : 'login_failed',
        correlationId: ctx.correlationId,
        metadata: { failedAttempts: lockState.failedAttempts },
      });
      if (lockState.lockedUntil && lockState.lockedUntil > new Date()) {
        throw new AppError(ERROR_CODES.ACCOUNT_LOCKED, 423);
      }
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401, 'E-posta veya parola hatalı.');
    }

    if (!user.emailVerifiedAt) {
      throw new AppError(ERROR_CODES.EMAIL_NOT_VERIFIED, 403);
    }

    if (user.totpEnabled) {
      if (!input.totpCode) {
        throw new AppError(ERROR_CODES.MFA_REQUIRED, 401);
      }
      if (!user.totpSecretEncrypted) {
        throw new AppError(ERROR_CODES.INTERNAL_ERROR, 500);
      }
      const secretBase32 = decryptSecret(user.totpSecretEncrypted, this.config.APP_ENCRYPTION_KEY);
      if (!this.verifyTotpCode(secretBase32, user.email, input.totpCode)) {
        await this.repo.appendAuditEvent({
          accountId: user.accountId,
          actorUserId: user.userId,
          eventType: 'login_failed',
          correlationId: ctx.correlationId,
          metadata: { reason: 'invalid_totp' },
        });
        throw new AppError(ERROR_CODES.INVALID_MFA_CODE, 401);
      }
    }

    await this.repo.resetFailedLogins(user.accountId, user.userId);

    const familyId = randomUUID();
    const refreshToken = generateOpaqueToken(48);
    const refreshExpiresAt = new Date(
      Date.now() + this.config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const { sessionId } = await this.repo.createSession({
      accountId: user.accountId,
      userId: user.userId,
      familyId,
      refreshTokenHash: hashToken(refreshToken),
      deviceName: input.deviceName ?? 'Bilinmeyen Cihaz',
      ipMasked: maskIp(ctx.ip),
      userAgent: ctx.userAgent ? ctx.userAgent.slice(0, 200) : null,
      expiresAt: refreshExpiresAt,
    });

    const accessToken = await signAccessToken(
      {
        userId: user.userId,
        accountId: user.accountId,
        sessionId,
        role: user.role,
      },
      this.config,
    );

    await this.repo.appendAuditEvent({
      accountId: user.accountId,
      actorUserId: user.userId,
      eventType: 'login_succeeded',
      correlationId: ctx.correlationId,
    });

    return {
      accessToken,
      refreshToken,
      expiresInSeconds: this.config.JWT_ACCESS_TTL_SECONDS,
      sessionId,
    };
  }

  async refresh(input: RefreshTokenInput, ctx: RequestContext): Promise<TokenPair> {
    const lookup = await this.repo.lookupSessionByRefreshHash(hashToken(input.refreshToken));
    if (!lookup) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    // Döngülü refresh token yeniden kullanım tespiti (Reuse Detection)
    if (lookup.rotatedAt !== null || lookup.revokedAt !== null) {
      await this.handleRefreshReuse(
        lookup.accountId,
        lookup.userId,
        lookup.familyId,
        ctx.correlationId,
      );
    }

    if (lookup.expiresAt <= new Date() || lookup.accountStatus !== 'active') {
      await this.repo.revokeSessionFamily(lookup.accountId, lookup.familyId, 'session_expired');
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    const newRefreshToken = generateOpaqueToken(48);
    const refreshExpiresAt = new Date(
      Date.now() + this.config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const rotated = await this.repo.rotateSession({
      accountId: lookup.accountId,
      oldSessionId: lookup.sessionId,
      userId: lookup.userId,
      familyId: lookup.familyId,
      newRefreshTokenHash: hashToken(newRefreshToken),
      deviceName: input.deviceName ?? 'Bilinmeyen Cihaz',
      ipMasked: maskIp(ctx.ip),
      userAgent: ctx.userAgent ? ctx.userAgent.slice(0, 200) : null,
      expiresAt: refreshExpiresAt,
    });
    if (!rotated) {
      return this.handleRefreshReuse(
        lookup.accountId,
        lookup.userId,
        lookup.familyId,
        ctx.correlationId,
      );
    }
    const { sessionId } = rotated;

    const accessToken = await signAccessToken(
      {
        userId: lookup.userId,
        accountId: lookup.accountId,
        sessionId,
        role: lookup.role,
      },
      this.config,
    );

    await this.repo.appendAuditEvent({
      accountId: lookup.accountId,
      actorUserId: lookup.userId,
      eventType: 'token_refreshed',
      correlationId: ctx.correlationId,
    });

    return {
      accessToken,
      refreshToken: newRefreshToken,
      expiresInSeconds: this.config.JWT_ACCESS_TTL_SECONDS,
      sessionId,
    };
  }

  async logout(input: LogoutInput, ctx: RequestContext): Promise<void> {
    const lookup = await this.repo.lookupSessionByRefreshHash(hashToken(input.refreshToken));
    if (!lookup) return;

    await this.repo.revokeSessionFamily(lookup.accountId, lookup.familyId, 'user_logout');
    await this.repo.appendAuditEvent({
      accountId: lookup.accountId,
      actorUserId: lookup.userId,
      eventType: 'logout',
      correlationId: ctx.correlationId,
    });
  }

  async listSessions(accountId: string, userId: string, currentSessionId: string) {
    const sessions = await this.repo.listSessions(accountId, userId);
    return sessions.map((s) => ({
      sessionId: s.sessionId,
      deviceName: s.deviceName,
      ipMasked: s.ipMasked,
      lastUsedAt: s.lastUsedAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
      isCurrent: s.sessionId === currentSessionId,
    }));
  }

  async revokeSession(
    accountId: string,
    userId: string,
    sessionId: string,
    ctx: RequestContext,
  ): Promise<void> {
    const revoked = await this.repo.revokeSessionById(
      accountId,
      userId,
      sessionId,
      'revoked_by_user',
    );
    if (!revoked) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404);
    }

    await this.repo.appendAuditEvent({
      accountId,
      actorUserId: userId,
      eventType: 'session_revoked',
      correlationId: ctx.correlationId,
      metadata: { revokedSessionId: sessionId },
    });
  }

  async requestPasswordReset(input: RequestPasswordResetInput, ctx: RequestContext): Promise<void> {
    const user = await this.repo.lookupUserByEmail(input.email);
    if (!user || user.accountStatus !== 'active') {
      return;
    }

    const resetToken = generateOpaqueToken(32);
    await this.repo.createVerificationToken({
      accountId: user.accountId,
      userId: user.userId,
      purpose: 'password_reset',
      tokenHash: hashToken(resetToken),
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
    });

    await this.mailer.send({
      to: user.email,
      subject: 'Kiracım — Parola Sıfırlama Talebi',
      purpose: 'password_reset',
      token: resetToken,
    });

    await this.repo.appendAuditEvent({
      accountId: user.accountId,
      actorUserId: user.userId,
      eventType: 'password_reset_requested',
      correlationId: ctx.correlationId,
    });
  }

  async resetPassword(input: ResetPasswordInput, ctx: RequestContext): Promise<void> {
    const tokenRecord = await this.repo.lookupVerificationToken(
      hashToken(input.token),
      'password_reset',
    );
    if (!tokenRecord || tokenRecord.usedAt !== null || tokenRecord.expiresAt <= new Date()) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401, 'Parola sıfırlama bağlantısı geçersiz.');
    }

    const user = await this.repo.lookupUserById(tokenRecord.accountId, tokenRecord.userId);
    this.assertPasswordPolicy(input.newPassword, user?.email);

    const passwordHash = await hashPassword(input.newPassword);
    const updated = await this.repo.updatePasswordAndConsumeToken(
      tokenRecord.accountId,
      tokenRecord.userId,
      tokenRecord.tokenId,
      passwordHash,
    );
    if (!updated) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401, 'Parola sıfırlama bağlantısı geçersiz.');
    }

    await this.repo.appendAuditEvent({
      accountId: tokenRecord.accountId,
      actorUserId: tokenRecord.userId,
      eventType: 'password_reset_completed',
      correlationId: ctx.correlationId,
    });
  }

  async recoverAccount(input: AccountRecoveryInput, ctx: RequestContext): Promise<void> {
    const user = await this.repo.lookupUserByEmail(input.email);
    if (!user || user.accountStatus !== 'active') {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    const codeHash = hashToken(input.recoveryCode.trim().toUpperCase());
    const idx = user.recoveryCodesHash.indexOf(codeHash);
    if (idx === -1) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401, 'Kurtarma kodu geçersiz.');
    }

    this.assertPasswordPolicy(input.newPassword, user.email);
    const passwordHash = await hashPassword(input.newPassword);

    const recovered = await this.repo.updatePasswordAndConsumeRecoveryCode(
      user.accountId,
      user.userId,
      passwordHash,
      codeHash,
    );
    if (!recovered) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401, 'Kurtarma kodu geçersiz.');
    }

    await this.repo.appendAuditEvent({
      accountId: user.accountId,
      actorUserId: user.userId,
      eventType: 'account_recovered',
      correlationId: ctx.correlationId,
    });
  }

  async setupTotp(accountId: string, userId: string) {
    const user = await this.repo.lookupUserById(accountId, userId);
    if (!user) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404);
    }
    if (user.totpEnabled) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        'İki adımlı doğrulama zaten etkin. Değiştirmek için önce mevcut ayarı devre dışı bırakın.',
      );
    }

    const totp = new OTPAuth.TOTP({
      issuer: 'Kiracim',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: new OTPAuth.Secret({ size: 20 }),
    });

    const base32 = totp.secret.base32;
    const encrypted = encryptSecret(base32, this.config.APP_ENCRYPTION_KEY);
    await this.repo.savePendingTotpSecret(accountId, userId, encrypted);

    return {
      otpauthUri: totp.toString(),
      manualSecret: base32,
    };
  }

  async verifyAndEnableTotp(
    accountId: string,
    userId: string,
    input: TotpVerifyInput,
    ctx: RequestContext,
  ): Promise<void> {
    const user = await this.repo.lookupUserById(accountId, userId);
    if (!user || !user.totpSecretEncrypted) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, 'Önce TOTP kurulumunu başlatın.');
    }

    const secretBase32 = decryptSecret(user.totpSecretEncrypted, this.config.APP_ENCRYPTION_KEY);
    if (!this.verifyTotpCode(secretBase32, user.email, input.code)) {
      throw new AppError(ERROR_CODES.INVALID_MFA_CODE, 401);
    }

    await this.repo.enableTotp(accountId, userId);
    await this.repo.appendAuditEvent({
      accountId,
      actorUserId: userId,
      eventType: 'mfa_enabled',
      correlationId: ctx.correlationId,
    });
  }

  async disableTotp(
    accountId: string,
    userId: string,
    input: TotpDisableInput,
    ctx: RequestContext,
  ): Promise<void> {
    const user = await this.repo.lookupUserById(accountId, userId);
    if (!user || !user.totpEnabled || !user.totpSecretEncrypted) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404);
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    const secretBase32 = decryptSecret(user.totpSecretEncrypted, this.config.APP_ENCRYPTION_KEY);
    if (!this.verifyTotpCode(secretBase32, user.email, input.code)) {
      throw new AppError(ERROR_CODES.INVALID_MFA_CODE, 401);
    }

    await this.repo.disableTotp(accountId, userId);
    await this.repo.appendAuditEvent({
      accountId,
      actorUserId: userId,
      eventType: 'mfa_disabled',
      correlationId: ctx.correlationId,
    });
  }

  async getProfile(accountId: string, userId: string) {
    const user = await this.repo.lookupUserById(accountId, userId);
    if (!user) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404);
    }

    return {
      userId: user.userId,
      accountId: user.accountId,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      emailVerified: user.emailVerifiedAt !== null,
      totpEnabled: user.totpEnabled,
      accountStatus: user.accountStatus,
    };
  }

  async exportAccountData(
    accountId: string,
    userId: string,
    ctx: RequestContext,
  ): Promise<AccountExportData> {
    const exported = await this.repo.exportAccountData(accountId, userId);
    if (!exported) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404);
    }

    await this.repo.appendAuditEvent({
      accountId,
      actorUserId: userId,
      eventType: 'account_export_requested',
      correlationId: ctx.correlationId,
    });

    return exported;
  }

  async requestAccountDeletion(
    accountId: string,
    userId: string,
    input: DeleteAccountInput,
    ctx: RequestContext,
  ): Promise<{ status: 'pending_deletion'; scheduledFor: string }> {
    const user = await this.repo.lookupUserById(accountId, userId);
    if (!user) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404);
    }

    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (!passwordOk) {
      throw new AppError(ERROR_CODES.UNAUTHORIZED, 401);
    }

    const scheduledFor = new Date(Date.now() + ACCOUNT_DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000);

    await this.repo.appendAuditEvent({
      accountId,
      actorUserId: userId,
      eventType: 'account_deletion_requested',
      correlationId: ctx.correlationId,
      metadata: { scheduledFor: scheduledFor.toISOString() },
    });

    await this.repo.requestAccountDeletion(accountId, userId, scheduledFor);

    return {
      status: 'pending_deletion',
      scheduledFor: scheduledFor.toISOString(),
    };
  }

  private async handleRefreshReuse(
    accountId: string,
    userId: string,
    familyId: string,
    correlationId: string,
  ): Promise<never> {
    await this.repo.revokeSessionFamily(accountId, familyId, 'refresh_token_reuse_detected');
    await this.repo.appendAuditEvent({
      accountId,
      actorUserId: userId,
      eventType: 'token_reuse_detected',
      correlationId,
      metadata: { familyId },
    });
    throw new AppError(ERROR_CODES.TOKEN_REUSE_DETECTED, 401);
  }

  private assertPasswordPolicy(password: string, email?: string): void {
    const check = validatePasswordPolicy(password, email);
    if (!check.valid) {
      throw new AppError(
        ERROR_CODES.WEAK_PASSWORD,
        400,
        undefined,
        check.reasons.map((reason) => ({
          field: 'password',
          message: TR_PASSWORD_REASON_MESSAGES[reason],
        })),
      );
    }
  }

  private verifyTotpCode(secretBase32: string, label: string, code: string): boolean {
    const totp = new OTPAuth.TOTP({
      issuer: 'Kiracim',
      label,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });
    const delta = totp.validate({ token: code, window: 1 });
    return delta !== null;
  }
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === '23505';
}
