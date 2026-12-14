import type { AuditLogInput } from '../audit/audit.types.js';

export interface AuthUserRecord {
  userId: string;
  accountId: string;
  email: string;
  fullName: string;
  phone: string | null;
  passwordHash: string;
  role: 'owner';
  emailVerifiedAt: Date | null;
  totpEnabled: boolean;
  totpSecretEncrypted: string | null;
  recoveryCodesHash: string[];
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  accountStatus: 'active' | 'pending_deletion' | 'deleted';
}

export interface SessionRecord {
  sessionId: string;
  accountId: string;
  userId: string;
  familyId: string;
  deviceName: string;
  ipMasked: string | null;
  userAgent: string | null;
  lastUsedAt: Date;
  expiresAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface RefreshLookupRecord {
  sessionId: string;
  accountId: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
  email: string;
  role: 'owner';
  accountStatus: 'active' | 'pending_deletion' | 'deleted';
}

export interface VerificationTokenRecord {
  tokenId: string;
  accountId: string;
  userId: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface CreateSessionInput {
  accountId: string;
  userId: string;
  familyId: string;
  refreshTokenHash: string;
  deviceName: string;
  ipMasked: string | null;
  userAgent: string | null;
  expiresAt: Date;
}

export interface AccountExportData {
  exportedAt: string;
  account: {
    id: string;
    name: string;
    status: string;
    createdAt: string;
  };
  user: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    emailVerifiedAt: string | null;
    totpEnabled: boolean;
    createdAt: string;
  };
  activeSessionsCount: number;
  recentAuditEvents: Array<{
    eventType: string;
    createdAt: string;
  }>;
}

export interface AuthRepository {
  registerAccount(input: {
    email: string;
    fullName: string;
    phone: string | null;
    passwordHash: string;
    recoveryCodesHash: string[];
  }): Promise<{ accountId: string; userId: string }>;
  lookupUserByEmail(email: string): Promise<AuthUserRecord | null>;
  lookupUserById(accountId: string, userId: string): Promise<AuthUserRecord | null>;
  recordFailedLogin(
    accountId: string,
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<{ failedAttempts: number; lockedUntil: Date | null }>;
  resetFailedLogins(accountId: string, userId: string): Promise<void>;
  createVerificationToken(input: {
    accountId: string;
    userId: string;
    purpose: 'email_verify' | 'password_reset';
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  lookupVerificationToken(
    tokenHash: string,
    purpose: 'email_verify' | 'password_reset',
  ): Promise<VerificationTokenRecord | null>;
  markEmailVerified(accountId: string, userId: string, tokenId: string): Promise<boolean>;
  updatePasswordAndConsumeToken(
    accountId: string,
    userId: string,
    tokenId: string,
    passwordHash: string,
  ): Promise<boolean>;
  updatePasswordAndConsumeRecoveryCode(
    accountId: string,
    userId: string,
    passwordHash: string,
    consumedCodeHash: string,
  ): Promise<boolean>;
  createSession(input: CreateSessionInput): Promise<{ sessionId: string }>;
  lookupSessionByRefreshHash(tokenHash: string): Promise<RefreshLookupRecord | null>;
  rotateSession(input: {
    accountId: string;
    oldSessionId: string;
    userId: string;
    familyId: string;
    newRefreshTokenHash: string;
    deviceName: string;
    ipMasked: string | null;
    userAgent: string | null;
    expiresAt: Date;
  }): Promise<{ sessionId: string } | null>;
  revokeSessionFamily(accountId: string, familyId: string, reason: string): Promise<void>;
  revokeAllUserSessions(accountId: string, userId: string, reason: string): Promise<void>;
  revokeSessionById(
    accountId: string,
    userId: string,
    sessionId: string,
    reason: string,
  ): Promise<boolean>;
  listSessions(accountId: string, userId: string): Promise<SessionRecord[]>;
  isSessionActive(accountId: string, sessionId: string): Promise<boolean>;
  savePendingTotpSecret(accountId: string, userId: string, encryptedSecret: string): Promise<void>;
  enableTotp(accountId: string, userId: string): Promise<void>;
  disableTotp(accountId: string, userId: string): Promise<void>;
  requestAccountDeletion(accountId: string, userId: string, scheduledFor: Date): Promise<void>;
  exportAccountData(accountId: string, userId: string): Promise<AccountExportData | null>;
  appendAuditEvent(input: AuditLogInput): Promise<void>;
}
