import { PgBoss } from 'pg-boss';
import { createDbPool, withTransaction } from '../../db/pool.js';
import { PgLeaseContractRepository } from '../lease-contracts/pg-lease-contract.repository.js';
import { PgRentScheduleRepository } from './pg-rent-schedule.repository.js';
import { RentScheduleService } from './rent-schedule.service.js';

export const REMINDER_JOB_NAME = 'rent-schedule.process-reminders';

/** pg-boss ile günlük hatırlatma işini kaydeder ve işleyiciyi başlatır. */
export async function startReminderJobWorker(databaseUrl: string): Promise<() => Promise<void>> {
  const pool = createDbPool(databaseUrl);
  const boss = new PgBoss({ connectionString: databaseUrl });
  await boss.start();

  const rentRepo = new PgRentScheduleRepository(pool);
  const leaseRepo = new PgLeaseContractRepository(pool);
  const service = new RentScheduleService(rentRepo, leaseRepo);
  await boss.createQueue(REMINDER_JOB_NAME);
  await boss.schedule(REMINDER_JOB_NAME, '0 6 * * *', undefined, { tz: 'Europe/Istanbul' });

  await boss.work(REMINDER_JOB_NAME, async () => {
    const accountIds = await withTransaction(pool, async (client) => {
      const res = await client.query<{ id: string }>(
        `SELECT id FROM accounts WHERE status = 'active'`,
      );
      return res.rows.map((row) => row.id);
    });
    for (const accountId of accountIds) {
      const actor = {
        accountId,
        userId: '00000000-0000-0000-0000-000000000000',
        correlationId: `job-${Date.now()}`,
      };
      await service.processReminders(actor);
    }
  });

  return async () => {
    await boss.stop();
    await pool.end();
  };
}