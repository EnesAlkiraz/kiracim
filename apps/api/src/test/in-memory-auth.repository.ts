import { randomUUID } from 'node:crypto';
import type { AuditLogInput } from '../modules/audit/audit.types.js';
import type {
  AccountExportData,
  AuthRepository,
  AuthUserRecord,
  CreateSessionInput,
  RefreshLookupRecord,
  SessionRecord,
  VerificationTokenRecord,
} from '../modules/auth/auth.repository.js';

interface StoredAccount {
  id: string;
  name: string;
  status: 'active' | 'pending_deletion' | 'deleted';
  createdAt: Date;
}

interface StoredVerificationToken extends VerificationTokenRecord {
  purpose: 'email_verify' | 'password_reset';
  tokenHash: string;
}

interface StoredSession extends SessionRecord {
  refreshTokenHash: string;
  revokeReason: string | null;
}

export class InMemoryAuthRepository implements AuthRepository {
  public readonly accounts = new Map<string, StoredAccount>();
  public readonly users = new Map<string, AuthUserRecord>();
  public readonly sessions = new Map<string, StoredSession>();
  public readonly verificationTokens = new Map<string, StoredVerificationToken>();
  public readonly auditEvents: Array<AuditLogInput & { id: string; createdAt: Date }> = [];

  async registerAccount(input: {
    email: string;
    fullName: string;
    phone: string | null;
    passwordHash: string;
    recoveryCodesHash: string[];
  }): Promise<{ accountId: string; userId: string }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === normalizedEmail) {
        const err = new Error('duplicate key') as Error & { code?: string };
        err.code = '23505';
        throw err;
      }
    }

    const accountId = randomUUID();
    const userId = randomUUID();
    this.accounts.set(accountId, {
      id: accountId,
      name: input.fullName,
      status: 'active',
      createdAt: new Date(),
    });
    this.users.set(userId, {
      userId,
      accountId,
      email: normalizedEmail,
      fullName: input.fullName,
      phone: input.phone,
      passwordHash: input.passwordHash,
      role: 'owner',
      emailVerifiedAt: null,
      totpEnabled: false,
      totpSecretEncrypted: null,
      recoveryCodesHash: [...input.recoveryCodesHash],
      failedLoginAttempts: 0,
      lockedUntil: null,
      accountStatus: 'active',
    });

    return { accountId, userId };
  }

  async lookupUserByEmail(email: string): Promise<AuthUserRecord | null> {
    const normalized = email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === normalized) {
        const account = this.accounts.get(user.accountId);
        return {
          ...user,
          accountStatus: account?.status ?? user.accountStatus,
        };
      }
    }
    return null;
  }

  async lookupUserById(accountId: string, userId: string): Promise<AuthUserRecord | null> {
    const user = this.users.get(userId);
    if (!user || user.accountId !== accountId) return null;
    const account = this.accounts.get(accountId);
    return {
      ...user,
      accountStatus: account?.status ?? user.accountStatus,
    };
  }

  async recordFailedLogin(
    accountId: string,
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<{ failedAttempts: number; lockedUntil: Date | null }> {
    const user = this.users.get(userId);
    if (!user || user.accountId !== accountId) {
      return { failedAttempts: 0, lockedUntil: null };
    }
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= maxAttempts) {
      user.lockedUntil = new Date(Date.now() + lockMinutes * 60 * 1000);
    }
    return { failedAttempts: user.failedLoginAttempts, lockedUntil: user.lockedUntil };
  }

  async resetFailedLogins(accountId: string, userId: string): Promise<void> {
    const user = this.users.get(userId);
    if (!user || user.accountId !== accountId) return;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
  }

  async createVerificationToken(input: {
    accountId: string;
    userId: string;
    purpose: 'email_verify' | 'password_reset';
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    const tokenId = randomUUID();
    this.verificationTokens.set(tokenId, {
      tokenId,
      accountId: input.accountId,
      userId: input.userId,
      purpose: input.purpose,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      usedAt: null,
    });
  }

  async lookupVerificationToken(
    tokenHash: string,
    purpose: 'email_verify' | 'password_reset',
  ): Promise<VerificationTokenRecord | null> {
    for (const token of this.verificationTokens.values()) {
      if (token.tokenHash === tokenHash && token.purpose === purpose) {
        return token;
      }
    }
    return null;
  }

  async markEmailVerified(accountId: string, userId: string, tokenId: string): Promise<boolean> {
    const token = this.verificationTokens.get(tokenId);
    if (
      !token ||
      token.accountId !== accountId ||
      token.usedAt !== null ||
      token.expiresAt <= new Date()
    ) {
      return false;
    }
    token.usedAt = new Date();
    const user = this.users.get(userId);
    if (user && user.accountId === accountId && !user.emailVerifiedAt) {
      user.emailVerifiedAt = new Date();
    }
    return true;
  }

  async updatePasswordAndConsumeToken(
    accountId: string,
    userId: string,
    tokenId: string,
    passwordHash: string,
  ): Promise<boolean> {
    const token = this.verificationTokens.get(tokenId);
    if (
      !token ||
      token.accountId !== accountId ||
      token.usedAt !== null ||
      token.expiresAt <= new Date()
    ) {
      return false;
    }
    token.usedAt = new Date();
    const user = this.users.get(userId);
    if (user && user.accountId === accountId) {
      user.passwordHash = passwordHash;
      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
    }
    await this.revokeAllUserSessions(accountId, userId, 'password_reset');
    return true;
  }

  async updatePasswordAndConsumeRecoveryCode(
    accountId: string,
    userId: string,
    passwordHash: string,
    consumedCodeHash: string,
  ): Promise<boolean> {
    const user = this.users.get(userId);
    if (
      !user ||
      user.accountId !== accountId ||
      !user.recoveryCodesHash.includes(consumedCodeHash)
    ) {
      return false;
    }
    user.passwordHash = passwordHash;
    user.recoveryCodesHash = user.recoveryCodesHash.filter((hash) => hash !== consumedCodeHash);
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await this.revokeAllUserSessions(accountId, userId, 'account_recovery');
    return true;
  }

  async createSession(input: CreateSessionInput): Promise<{ sessionId: string }> {
    const sessionId = randomUUID();
    const now = new Date();
    this.sessions.set(sessionId, {
      sessionId,
      accountId: input.accountId,
      userId: input.userId,
      familyId: input.familyId,
      refreshTokenHash: input.refreshTokenHash,
      deviceName: input.deviceName,
      ipMasked: input.ipMasked,
      userAgent: input.userAgent,
      lastUsedAt: now,
      expiresAt: input.expiresAt,
      rotatedAt: null,
      revokedAt: null,
      revokeReason: null,
      createdAt: now,
    });
    return { sessionId };
  }

  async lookupSessionByRefreshHash(tokenHash: string): Promise<RefreshLookupRecord | null> {
    for (const sess of this.sessions.values()) {
      if (sess.refreshTokenHash === tokenHash) {
        const user = this.users.get(sess.userId);
        const account = this.accounts.get(sess.accountId);
        if (!user || !account) return null;
        return {
          sessionId: sess.sessionId,
          accountId: sess.accountId,
          userId: sess.userId,
          familyId: sess.familyId,
          expiresAt: sess.expiresAt,
          rotatedAt: sess.rotatedAt,
          revokedAt: sess.revokedAt,
          email: user.email,
          role: user.role,
          accountStatus: account.status,
        };
      }
    }
    return null;
  }

  async rotateSession(input: {
    accountId: string;
    oldSessionId: string;
    userId: string;
    familyId: string;
    newRefreshTokenHash: string;
    deviceName: string;
    ipMasked: string | null;
    userAgent: string | null;
    expiresAt: Date;
  }): Promise<{ sessionId: string } | null> {
    const old = this.sessions.get(input.oldSessionId);
    if (
      !old ||
      old.accountId !== input.accountId ||
      old.rotatedAt !== null ||
      old.revokedAt !== null
    ) {
      return null;
    }
    old.rotatedAt = new Date();
    old.lastUsedAt = new Date();
    return this.createSession({
      accountId: input.accountId,
      userId: input.userId,
      familyId: input.familyId,
      refreshTokenHash: input.newRefreshTokenHash,
      deviceName: input.deviceName,
      ipMasked: input.ipMasked,
      userAgent: input.userAgent,
      expiresAt: input.expiresAt,
    });
  }

  async revokeSessionFamily(accountId: string, familyId: string, reason: string): Promise<void> {
    for (const sess of this.sessions.values()) {
      if (sess.accountId === accountId && sess.familyId === familyId && !sess.revokedAt) {
        sess.revokedAt = new Date();
        sess.revokeReason = reason;
      }
    }
  }

  async revokeAllUserSessions(accountId: string, userId: string, reason: string): Promise<void> {
    for (const sess of this.sessions.values()) {
      if (sess.accountId === accountId && sess.userId === userId && !sess.revokedAt) {
        sess.revokedAt = new Date();
        sess.revokeReason = reason;
      }
    }
  }

  async revokeSessionById(
    accountId: string,
    userId: string,
    sessionId: string,
    reason: string,
  ): Promise<boolean> {
    const sess = this.sessions.get(sessionId);
    if (!sess || sess.accountId !== accountId || sess.userId !== userId || sess.revokedAt) {
      return false;
    }
    sess.revokedAt = new Date();
    sess.revokeReason = reason;
    return true;
  }

  async listSessions(accountId: string, userId: string): Promise<SessionRecord[]> {
    const now = new Date();
    const list: SessionRecord[] = [];
    for (const sess of this.sessions.values()) {
      if (
        sess.accountId === accountId &&
        sess.userId === userId &&
        !sess.revokedAt &&
        !sess.rotatedAt &&
        sess.expiresAt > now
      ) {
        list.push(sess);
      }
    }
    return list.sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
  }

  async isSessionActive(accountId: string, sessionId: string): Promise<boolean> {
    const sess = this.sessions.get(sessionId);
    const account = this.accounts.get(accountId);
    if (!sess || !account) return false;
    return (
      sess.accountId === accountId &&
      account.status === 'active' &&
      sess.revokedAt === null &&
      sess.rotatedAt === null &&
      sess.expiresAt > new Date()
    );
  }

  async savePendingTotpSecret(
    accountId: string,
    userId: string,
    encryptedSecret: string,
  ): Promise<void> {
    const user = this.users.get(userId);
    if (user && user.accountId === accountId) {
      user.totpSecretEncrypted = encryptedSecret;
    }
  }

  async enableTotp(accountId: string, userId: string): Promise<void> {
    const user = this.users.get(userId);
    if (user && user.accountId === accountId) {
      user.totpEnabled = true;
    }
  }

  async disableTotp(accountId: string, userId: string): Promise<void> {
    const user = this.users.get(userId);
    if (user && user.accountId === accountId) {
      user.totpEnabled = false;
      user.totpSecretEncrypted = null;
    }
  }

  async requestAccountDeletion(accountId: string, userId: string): Promise<void> {
    const account = this.accounts.get(accountId);
    if (account) {
      account.status = 'pending_deletion';
    }
    await this.revokeAllUserSessions(accountId, userId, 'account_deletion');
  }

  async exportAccountData(accountId: string, userId: string): Promise<AccountExportData | null> {
    const account = this.accounts.get(accountId);
    const user = this.users.get(userId);
    if (!account || !user || user.accountId !== accountId) return null;
    const activeSessions = await this.listSessions(accountId, userId);

    return {
      exportedAt: new Date().toISOString(),
      account: {
        id: account.id,
        name: account.name,
        status: account.status,
        createdAt: account.createdAt.toISOString(),
      },
      user: {
        id: user.userId,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
        totpEnabled: user.totpEnabled,
        createdAt: account.createdAt.toISOString(),
      },
      activeSessionsCount: activeSessions.length,
      recentAuditEvents: this.auditEvents
        .filter((ev) => ev.accountId === accountId)
        .slice(-50)
        .map((ev) => ({
          eventType: ev.eventType,
          createdAt: ev.createdAt.toISOString(),
        })),
    };
  }

  async appendAuditEvent(input: AuditLogInput): Promise<void> {
    this.auditEvents.push({
      ...input,
      id: randomUUID(),
      createdAt: new Date(),
    });
  }
}
