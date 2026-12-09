import 'dotenv/config';
import { createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import { withAccountContext } from './pool.js';

const SYNTHETIC_ACCOUNTS = [
  {
    email: 'ayse.yilmaz@ornek.invalid',
    fullName: 'Ayşe Yılmaz',
    phone: '+905550000001',
    password: 'OrnekSifre2026!Ayse',
  },
  {
    email: 'mehmet.kaya@ornek.invalid',
    fullName: 'Mehmet Kaya',
    phone: '+905550000002',
    password: 'OrnekSifre2026!Mehmet',
  },
];

async function seed(): Promise<void> {
  const appEnv = process.env.APP_ENV ?? 'local';
  if (appEnv === 'production' || appEnv === 'staging') {
    throw new Error('Seed betiği yalnızca local veya test ortamında çalıştırılabilir!');
  }

  const connStr = process.env.DATABASE_URL;
  if (!connStr) {
    throw new Error('DATABASE_URL tanımlı değil.');
  }

  const pool = new Pool({ connectionString: connStr });

  try {
    for (const synthetic of SYNTHETIC_ACCOUNTS) {
      const existing = await pool.query<{ user_id: string }>(
        'SELECT user_id FROM fn_auth_lookup_by_email($1)',
        [synthetic.email],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      const passwordHash = await argon2.hash(synthetic.password, {
        type: argon2.argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
      });

      const recoveryHash = createHash('sha256').update('KURTARMA-ORNEK-01').digest('hex');

      const created = await pool.query<{ account_id: string; user_id: string }>(
        'SELECT account_id, user_id FROM fn_auth_register_account($1, $2, $3, $4, $5)',
        [
          synthetic.email,
          synthetic.fullName,
          synthetic.phone,
          passwordHash,
          JSON.stringify([recoveryHash]),
        ],
      );

      const row = created.rows[0];
      if (!row) continue;

      await withAccountContext(pool, row.account_id, async (client) => {
        await client.query(
          'UPDATE users SET email_verified_at = now() WHERE id = $1 AND account_id = $2',
          [row.user_id, row.account_id],
        );
        await client.query(
          `INSERT INTO audit_events (account_id, actor_user_id, event_type, metadata)
           VALUES ($1, $2, 'seed_created', '{"synthetic": true}'::jsonb)`,
          [row.account_id, row.user_id],
        );
      });
    }

    console.warn('Sentetik Türkçe test verisi hazırlandı (yalnızca .invalid adresler).');
  } finally {
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('Seed hatası:', err);
  process.exit(1);
});
