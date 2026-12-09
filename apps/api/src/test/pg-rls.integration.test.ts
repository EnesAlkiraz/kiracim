import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { withAccountContext } from '../db/pool.js';
import { hashPassword } from '../lib/crypto.js';
import { PgAuthRepository } from '../modules/auth/pg-auth.repository.js';

const testDbUrl = process.env.TEST_DATABASE_URL;
const describePg = testDbUrl ? describe : describe.skip;

describePg('PostgreSQL RLS ve Append-Only Audit Entegrasyonu', () => {
  let pool: Pool;
  let repo: PgAuthRepository;

  beforeAll(() => {
    pool = new Pool({ connectionString: testDbUrl });
    repo = new PgAuthRepository(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it('kiracim_app rolü app.current_account_id olmadan ve başka hesabın verisini okuyamaz', async () => {
    const hash = await hashPassword('GucluParola2026!Rls');
    const a = await repo.registerAccount({
      email: `rls-a-${Date.now()}@ornek.invalid`,
      fullName: 'RLS Hesap A',
      phone: null,
      passwordHash: hash,
      recoveryCodesHash: [],
    });
    const b = await repo.registerAccount({
      email: `rls-b-${Date.now()}@ornek.invalid`,
      fullName: 'RLS Hesap B',
      phone: null,
      passwordHash: hash,
      recoveryCodesHash: [],
    });

    // Bağlam ayarlanmadan sorgu -> 0 satır
    const withoutContext = await pool.query('SELECT id FROM accounts WHERE id = $1', [b.accountId]);
    expect(withoutContext.rowCount).toBe(0);

    // Hesap A bağlamında Hesap B satırı görünmez
    const crossRead = await withAccountContext(pool, a.accountId, async (client) => {
      const res = await client.query('SELECT id FROM accounts WHERE id = $1', [b.accountId]);
      return res.rowCount ?? 0;
    });
    expect(crossRead).toBe(0);

    // audit_events eklemelidir; UPDATE tetikleyicisi reddetmelidir
    await repo.appendAuditEvent({
      accountId: a.accountId,
      actorUserId: a.userId,
      eventType: 'account_registered',
    });

    await expect(
      withAccountContext(pool, a.accountId, async (client) => {
        await client.query(
          `UPDATE audit_events SET event_type = 'tampered' WHERE account_id = $1`,
          [a.accountId],
        );
      }),
    ).rejects.toThrow();
  });
});
