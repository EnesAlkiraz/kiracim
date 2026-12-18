import 'dotenv/config';
import { Pool } from 'pg';
import { escapeLike, propertyListQuery, tenantListQuery, unitListQuery } from '../modules/portfolio/portfolio.list-sql.js';

const SAMPLE_ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';

async function explain(pool: Pool, label: string, text: string, values: unknown[]): Promise<void> {
  const explainSql = `EXPLAIN (COSTS OFF) ${text}`;
  const res = await pool.query<{ 'QUERY PLAN': string }>(explainSql, values);
  console.log(`\n=== ${label} ===\n`);
  for (const row of res.rows) {
    console.log(row['QUERY PLAN']);
  }
}

async function main(): Promise<void> {
  const connStr = process.env.DATABASE_URL ?? process.env.DATABASE_MIGRATION_URL;
  if (!connStr) {
    console.error('DATABASE_URL veya DATABASE_MIGRATION_URL tanımlı değil.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: connStr });
  try {
    const acc = await pool.query<{ id: string }>('SELECT id::text FROM accounts LIMIT 1');
    const accountId = acc.rows[0]?.id ?? SAMPLE_ACCOUNT_ID;

    const propertyList = propertyListQuery({
      accountId,
      includeArchived: false,
      city: null,
      propertyType: null,
      like: null,
      cursorValue: null,
      cursorId: null,
      limit: 20,
      sortDir: 'desc',
      sortBy: 'createdAt',
    });
    await explain(pool, 'Mülk listesi (created_at desc)', propertyList.text, propertyList.values);

    const propertySearch = propertyListQuery({
      accountId,
      includeArchived: false,
      city: null,
      propertyType: null,
      like: `%${escapeLike('sisli')}%`,
      cursorValue: null,
      cursorId: null,
      limit: 20,
      sortDir: 'desc',
      sortBy: 'createdAt',
    });
    await explain(pool, 'Mülk araması (LIKE + trgm)', propertySearch.text, propertySearch.values);

    const unitSearch = unitListQuery({
      accountId,
      includeArchived: false,
      propertyId: null,
      occupancyStatus: null,
      like: `%${escapeLike('1')}%`,
      cursorValue: null,
      cursorId: null,
      limit: 20,
      sortDir: 'desc',
      sortBy: 'createdAt',
    });
    await explain(pool, 'Bölüm araması', unitSearch.text, unitSearch.values);

    const tenantList = tenantListQuery({
      accountId,
      includeArchived: false,
      like: null,
      cursorValue: null,
      cursorId: null,
      limit: 20,
      sortDir: 'desc',
      sortBy: 'createdAt',
    });
    await explain(pool, 'Kiracı listesi', tenantList.text, tenantList.values);
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});