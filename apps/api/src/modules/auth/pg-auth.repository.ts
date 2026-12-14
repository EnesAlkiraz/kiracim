import type { Pool } from 'pg';
import { withAccountContext } from '../../db/pool.js';
import type { AuditLogInput } from '../audit/audit.types.js';
import type {
  AccountExportData,
  AuthRepository,
  AuthUserRecord,
  CreateSessionInput,
  RefreshLookupRecord,
  SessionRecord,
  VerificationTokenRecord,
} from './auth.repository.js';

export class PgAuthRepository implements AuthRepository {
  constructor(private readonly pool: Pool) {}

  async registerAccount(input: {
    email: string;
    fullName: string;
    phone: string | null;
    passwordHash: string;
    recoveryCodesHash: string[];
  }): Promise<{ accountId: string; userId: string }> {
    const res = await this.pool.query<{ account_id: string; user_id: string }>(
      'SELECT account_id, user_id FROM fn_auth_register_account($1, $2, $3, $4, $5)',
      [
        input.email,
        input.fullName,
        input.phone,
        input.passwordHash,
        JSON.stringify(input.recoveryCodesHash),
      ],
    );
    const row = res.rows[0];
    if (!row) {
      throw new Error('Hesap oluşturulamadı');
    }
    return { accountId: row.account_id, userId: row.user_id };
  }

  async lookupUserByEmail(email: string): Promise<AuthUserRecord | null> {
    const res = await this.pool.query<{
      user_id: string;
      account_id: string;
      email: string;
      full_name: string;
      password_hash: string;
      role: 'owner';
      email_verified_at: Date | null;
      totp_enabled: boolean;
      totp_secret_encrypted: string | null;
      recovery_codes_hash: string[];
      failed_login_attempts: number;
      locked_until: Date | null;
      account_status: 'active' | 'pending_deletion' | 'deleted';
    }>('SELECT * FROM fn_auth_lookup_by_email($1)', [email]);

    const row = res.rows[0];
    if (!row) return null;
    return {
      userId: row.user_id,
      accountId: row.account_id,
      email: row.email,
      fullName: row.full_name,
      phone: null,
      passwordHash: row.password_hash,
      role: row.role,
      emailVerifiedAt: row.email_verified_at,
      totpEnabled: row.totp_enabled,
      totpSecretEncrypted: row.totp_secret_encrypted,
      recoveryCodesHash: row.recovery_codes_hash,
      failedLoginAttempts: row.failed_login_attempts,
      lockedUntil: row.locked_until,
      accountStatus: row.account_status,
    };
  }

  async lookupUserById(accountId: string, userId: string): Promise<AuthUserRecord | null> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const res = await client.query<{
        id: string;
        account_id: string;
        email: string;
        full_name: string;
        phone: string | null;
        password_hash: string;
        role: 'owner';
        email_verified_at: Date | null;
        totp_enabled: boolean;
        totp_secret_encrypted: string | null;
        recovery_codes_hash: string[];
        failed_login_attempts: number;
        locked_until: Date | null;
        status: 'active' | 'pending_deletion' | 'deleted';
      }>(
        `SELECT u.id, u.account_id, u.email, u.full_name, u.phone, u.password_hash, u.role,
                u.email_verified_at, u.totp_enabled, u.totp_secret_encrypted, u.recovery_codes_hash,
                u.failed_login_attempts, u.locked_until, a.status
         FROM users u
         JOIN accounts a ON a.id = u.account_id
         WHERE u.id = $1 AND u.account_id = $2
         LIMIT 1`,
        [userId, accountId],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        userId: row.id,
        accountId: row.account_id,
        email: row.email,
        fullName: row.full_name,
        phone: row.phone,
        passwordHash: row.password_hash,
        role: row.role,
        emailVerifiedAt: row.email_verified_at,
        totpEnabled: row.totp_enabled,
        totpSecretEncrypted: row.totp_secret_encrypted,
        recoveryCodesHash: row.recovery_codes_hash,
        failedLoginAttempts: row.failed_login_attempts,
        lockedUntil: row.locked_until,
        accountStatus: row.status,
      };
    });
  }

  async recordFailedLogin(
    accountId: string,
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<{ failedAttempts: number; lockedUntil: Date | null }> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const res = await client.query<{
        failed_login_attempts: number;
        locked_until: Date | null;
      }>(
        `UPDATE users
         SET failed_login_attempts = failed_login_attempts + 1,
             locked_until = CASE
               WHEN failed_login_attempts + 1 >= $3 THEN now() + make_interval(mins => $4)
               ELSE locked_until
             END,
             updated_at = now()
         WHERE id = $1 AND account_id = $2
         RETURNING failed_login_attempts, locked_until`,
        [userId, accountId, maxAttempts, lockMinutes],
      );
      const row = res.rows[0];
      return {
        failedAttempts: row?.failed_login_attempts ?? 0,
        lockedUntil: row?.locked_until ?? null,
      };
    });
  }

  async resetFailedLogins(accountId: string, userId: string): Promise<void> {
    await withAccountContext(this.pool, accountId, async (client) => {
      await client.query(
        `UPDATE users
         SET failed_login_attempts = 0, locked_until = NULL, updated_at = now()
         WHERE id = $1 AND account_id = $2`,
        [userId, accountId],
      );
    });
  }

  async createVerificationToken(input: {
    accountId: string;
    userId: string;
    purpose: 'email_verify' | 'password_reset';
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await withAccountContext(this.pool, input.accountId, async (client) => {
      await client.query(
        `INSERT INTO verification_tokens (account_id, user_id, purpose, token_hash, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [input.accountId, input.userId, input.purpose, input.tokenHash, input.expiresAt],
      );
    });
  }

  async lookupVerificationToken(
    tokenHash: string,
    purpose: 'email_verify' | 'password_reset',
  ): Promise<VerificationTokenRecord | null> {
    const res = await this.pool.query<{
      token_id: string;
      account_id: string;
      user_id: string;
      expires_at: Date;
      used_at: Date | null;
    }>('SELECT * FROM fn_auth_lookup_verification_token($1, $2)', [tokenHash, purpose]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      tokenId: row.token_id,
      accountId: row.account_id,
      userId: row.user_id,
      expiresAt: row.expires_at,
      usedAt: row.used_at,
    };
  }

  async markEmailVerified(accountId: string, userId: string, tokenId: string): Promise<boolean> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const consumed = await client.query<{ id: string }>(
        `UPDATE verification_tokens
         SET used_at = now()
         WHERE id = $1 AND account_id = $2 AND used_at IS NULL AND expires_at > now()
         RETURNING id`,
        [tokenId, accountId],
      );
      if ((consumed.rowCount ?? 0) === 0) {
        return false;
      }
      await client.query(
        `UPDATE users
         SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
         WHERE id = $1 AND account_id = $2`,
        [userId, accountId],
      );
      return true;
    });
  }

  async updatePasswordAndConsumeToken(
    accountId: string,
    userId: string,
    tokenId: string,
    passwordHash: string,
  ): Promise<boolean> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const consumed = await client.query<{ id: string }>(
        `UPDATE verification_tokens
         SET used_at = now()
         WHERE id = $1 AND account_id = $2 AND used_at IS NULL AND expires_at > now()
         RETURNING id`,
        [tokenId, accountId],
      );
      if ((consumed.rowCount ?? 0) === 0) {
        return false;
      }
      await client.query(
        `UPDATE users
         SET password_hash = $3, failed_login_attempts = 0, locked_until = NULL, updated_at = now()
         WHERE id = $1 AND account_id = $2`,
        [userId, accountId, passwordHash],
      );
      await client.query(
        `UPDATE sessions
         SET revoked_at = now(), revoke_reason = 'password_reset'
         WHERE account_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [accountId, userId],
      );
      return true;
    });
  }

  async updatePasswordAndConsumeRecoveryCode(
    accountId: string,
    userId: string,
    passwordHash: string,
    consumedCodeHash: string,
  ): Promise<boolean> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const userRes = await client.query<{ recovery_codes_hash: string[] }>(
        `SELECT recovery_codes_hash
         FROM users
         WHERE id = $1 AND account_id = $2
         FOR UPDATE`,
        [userId, accountId],
      );
      const currentHashes = userRes.rows[0]?.recovery_codes_hash;
      if (!currentHashes || !currentHashes.includes(consumedCodeHash)) {
        return false;
      }
      const remainingHashes = currentHashes.filter((hash) => hash !== consumedCodeHash);
      await client.query(
        `UPDATE users
         SET password_hash = $3, recovery_codes_hash = $4, failed_login_attempts = 0, locked_until = NULL, updated_at = now()
         WHERE id = $1 AND account_id = $2`,
        [userId, accountId, passwordHash, JSON.stringify(remainingHashes)],
      );
      await client.query(
        `UPDATE sessions
         SET revoked_at = now(), revoke_reason = 'account_recovery'
         WHERE account_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [accountId, userId],
      );
      return true;
    });
  }

  async createSession(input: CreateSessionInput): Promise<{ sessionId: string }> {
    return withAccountContext(this.pool, input.accountId, async (client) => {
      const res = await client.query<{ id: string }>(
        `INSERT INTO sessions (account_id, user_id, family_id, refresh_token_hash, device_name, ip_masked, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          input.accountId,
          input.userId,
          input.familyId,
          input.refreshTokenHash,
          input.deviceName,
          input.ipMasked,
          input.userAgent,
          input.expiresAt,
        ],
      );
      const row = res.rows[0];
      if (!row) throw new Error('Oturum oluşturulamadı');
      return { sessionId: row.id };
    });
  }

  async lookupSessionByRefreshHash(tokenHash: string): Promise<RefreshLookupRecord | null> {
    const res = await this.pool.query<{
      session_id: string;
      account_id: string;
      user_id: string;
      family_id: string;
      expires_at: Date;
      rotated_at: Date | null;
      revoked_at: Date | null;
      email: string;
      role: 'owner';
      account_status: 'active' | 'pending_deletion' | 'deleted';
    }>('SELECT * FROM fn_auth_lookup_session_by_hash($1)', [tokenHash]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      sessionId: row.session_id,
      accountId: row.account_id,
      userId: row.user_id,
      familyId: row.family_id,
      expiresAt: row.expires_at,
      rotatedAt: row.rotated_at,
      revokedAt: row.revoked_at,
      email: row.email,
      role: row.role,
      accountStatus: row.account_status,
    };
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
    return withAccountContext(this.pool, input.accountId, async (client) => {
      const rotated = await client.query<{ id: string }>(
        `UPDATE sessions
         SET rotated_at = now(), last_used_at = now()
         WHERE id = $1 AND account_id = $2 AND rotated_at IS NULL AND revoked_at IS NULL
         RETURNING id`,
        [input.oldSessionId, input.accountId],
      );
      if ((rotated.rowCount ?? 0) === 0) {
        return null;
      }
      const res = await client.query<{ id: string }>(
        `INSERT INTO sessions (account_id, user_id, family_id, refresh_token_hash, device_name, ip_masked, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          input.accountId,
          input.userId,
          input.familyId,
          input.newRefreshTokenHash,
          input.deviceName,
          input.ipMasked,
          input.userAgent,
          input.expiresAt,
        ],
      );
      const row = res.rows[0];
      if (!row) throw new Error('Oturum yenilenemedi');
      return { sessionId: row.id };
    });
  }

  async revokeSessionFamily(accountId: string, familyId: string, reason: string): Promise<void> {
    await withAccountContext(this.pool, accountId, async (client) => {
      await client.query(
        `UPDATE sessions
         SET revoked_at = COALESCE(revoked_at, now()), revoke_reason = COALESCE(revoke_reason, $3)
         WHERE account_id = $1 AND family_id = $2`,
        [accountId, familyId, reason],
      );
    });
  }

  async revokeAllUserSessions(accountId: string, userId: string, reason: string): Promise<void> {
    await withAccountContext(this.pool, accountId, async (client) => {
      await client.query(
        `UPDATE sessions
         SET revoked_at = COALESCE(revoked_at, now()), revoke_reason = COALESCE(revoke_reason, $3)
         WHERE account_id = $1 AND user_id = $2`,
        [accountId, userId, reason],
      );
    });
  }

  async revokeSessionById(
    accountId: string,
    userId: string,
    sessionId: string,
    reason: string,
  ): Promise<boolean> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const res = await client.query(
        `UPDATE sessions
         SET revoked_at = now(), revoke_reason = $4
         WHERE id = $1 AND account_id = $2 AND user_id = $3 AND revoked_at IS NULL`,
        [sessionId, accountId, userId, reason],
      );
      return (res.rowCount ?? 0) > 0;
    });
  }

  async listSessions(accountId: string, userId: string): Promise<SessionRecord[]> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const res = await client.query<{
        id: string;
        account_id: string;
        user_id: string;
        family_id: string;
        device_name: string;
        ip_masked: string | null;
        user_agent: string | null;
        last_used_at: Date;
        expires_at: Date;
        rotated_at: Date | null;
        revoked_at: Date | null;
        created_at: Date;
      }>(
        `SELECT id, account_id, user_id, family_id, device_name, ip_masked, user_agent,
                last_used_at, expires_at, rotated_at, revoked_at, created_at
         FROM sessions
         WHERE account_id = $1 AND user_id = $2 AND revoked_at IS NULL AND rotated_at IS NULL AND expires_at > now()
         ORDER BY last_used_at DESC
         LIMIT 50`,
        [accountId, userId],
      );
      return res.rows.map((row) => ({
        sessionId: row.id,
        accountId: row.account_id,
        userId: row.user_id,
        familyId: row.family_id,
        deviceName: row.device_name,
        ipMasked: row.ip_masked,
        userAgent: row.user_agent,
        lastUsedAt: row.last_used_at,
        expiresAt: row.expires_at,
        rotatedAt: row.rotated_at,
        revokedAt: row.revoked_at,
        createdAt: row.created_at,
      }));
    });
  }

  async isSessionActive(accountId: string, sessionId: string): Promise<boolean> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const res = await client.query<{ active: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM sessions s
           JOIN accounts a ON a.id = s.account_id
           WHERE s.id = $1
             AND s.account_id = $2
             AND s.revoked_at IS NULL
             AND s.rotated_at IS NULL
             AND s.expires_at > now()
             AND a.status = 'active'
         ) AS active`,
        [sessionId, accountId],
      );
      return res.rows[0]?.active === true;
    });
  }

  async savePendingTotpSecret(
    accountId: string,
    userId: string,
    encryptedSecret: string,
  ): Promise<void> {
    await withAccountContext(this.pool, accountId, async (client) => {
      await client.query(
        `UPDATE users SET totp_secret_encrypted = $3, updated_at = now()
         WHERE id = $1 AND account_id = $2`,
        [userId, accountId, encryptedSecret],
      );
    });
  }

  async enableTotp(accountId: string, userId: string): Promise<void> {
    await withAccountContext(this.pool, accountId, async (client) => {
      await client.query(
        `UPDATE users SET totp_enabled = true, updated_at = now()
         WHERE id = $1 AND account_id = $2`,
        [userId, accountId],
      );
    });
  }

  async disableTotp(accountId: string, userId: string): Promise<void> {
    await withAccountContext(this.pool, accountId, async (client) => {
      await client.query(
        `UPDATE users
         SET totp_enabled = false, totp_secret_encrypted = NULL, updated_at = now()
         WHERE id = $1 AND account_id = $2`,
        [userId, accountId],
      );
    });
  }

  async requestAccountDeletion(
    accountId: string,
    userId: string,
    scheduledFor: Date,
  ): Promise<void> {
    await withAccountContext(this.pool, accountId, async (client) => {
      await client.query(
        `UPDATE accounts
         SET status = 'pending_deletion', deletion_requested_at = now(), deletion_scheduled_for = $2, updated_at = now()
         WHERE id = $1`,
        [accountId, scheduledFor],
      );
      await client.query(
        `UPDATE sessions
         SET revoked_at = now(), revoke_reason = 'account_deletion'
         WHERE account_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [accountId, userId],
      );
    });
  }

  async exportAccountData(accountId: string, userId: string): Promise<AccountExportData | null> {
    return withAccountContext(this.pool, accountId, async (client) => {
      const accountRes = await client.query<{
        id: string;
        name: string;
        status: string;
        created_at: Date;
      }>(`SELECT id, name, status, created_at FROM accounts WHERE id = $1 LIMIT 1`, [accountId]);
      const account = accountRes.rows[0];
      if (!account) return null;

      const userRes = await client.query<{
        id: string;
        email: string;
        full_name: string;
        phone: string | null;
        email_verified_at: Date | null;
        totp_enabled: boolean;
        created_at: Date;
      }>(
        `SELECT id, email, full_name, phone, email_verified_at, totp_enabled, created_at
         FROM users WHERE id = $1 AND account_id = $2 LIMIT 1`,
        [userId, accountId],
      );
      const user = userRes.rows[0];
      if (!user) return null;

      const sessCountRes = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM sessions
         WHERE account_id = $1 AND user_id = $2 AND revoked_at IS NULL AND rotated_at IS NULL AND expires_at > now()`,
        [accountId, userId],
      );

      const auditRes = await client.query<{ event_type: string; created_at: Date }>(
        `SELECT event_type, created_at
         FROM audit_events
         WHERE account_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [accountId],
      );

      return {
        exportedAt: new Date().toISOString(),
        account: {
          id: account.id,
          name: account.name,
          status: account.status,
          createdAt: account.created_at.toISOString(),
        },
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          phone: user.phone,
          emailVerifiedAt: user.email_verified_at ? user.email_verified_at.toISOString() : null,
          totpEnabled: user.totp_enabled,
          createdAt: user.created_at.toISOString(),
        },
        activeSessionsCount: Number(sessCountRes.rows[0]?.count ?? '0'),
        recentAuditEvents: auditRes.rows.map((ev) => ({
          eventType: ev.event_type,
          createdAt: ev.created_at.toISOString(),
        })),
      };
    });
  }

  async appendAuditEvent(input: AuditLogInput): Promise<void> {
    await withAccountContext(this.pool, input.accountId, async (client) => {
      await client.query(
        `INSERT INTO audit_events (account_id, actor_user_id, event_type, correlation_id, metadata)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          input.accountId,
          input.actorUserId ?? null,
          input.eventType,
          input.correlationId ?? null,
          JSON.stringify(input.metadata ?? {}),
        ],
      );
    });
  }
}
