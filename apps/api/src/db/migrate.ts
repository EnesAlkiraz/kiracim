import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, 'migrations');

export async function runMigrations(connectionString: string): Promise<string[]> {
  const pool = new Pool({ connectionString });
  const applied: string[] = [];

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const existing = await pool.query<{ version: string }>(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [file],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      const sql = readFileSync(join(migrationsDir, file), 'utf8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
  } finally {
    await pool.end();
  }

  return applied;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const connStr = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!connStr) {
    console.error('DATABASE_MIGRATION_URL veya DATABASE_URL tanımlı değil.');
    process.exit(1);
  }
  runMigrations(connStr)
    .then((applied) => {
      console.warn(
        applied.length > 0
          ? `Uygulanan migration sayısı: ${applied.length} (${applied.join(', ')})`
          : 'Yeni migration yok.',
      );
    })
    .catch((err) => {
      console.error('Migration hatası:', err);
      process.exit(1);
    });
}
