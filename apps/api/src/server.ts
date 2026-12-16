import 'dotenv/config';
import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createDbPool } from './db/pool.js';
import { ConsoleMailer } from './lib/mailer.js';
import { PgAuthRepository } from './modules/auth/pg-auth.repository.js';
import { PgContractFileRepository } from './modules/contract-files/pg-contract-file.repository.js';
import {
  listenPrivateObjectStorage,
  LocalPrivateObjectStorage,
  MemoryObjectStorage,
} from './modules/contract-files/object-storage.js';
import { PgLeaseContractRepository } from './modules/lease-contracts/pg-lease-contract.repository.js';
import { PgPortfolioRepository } from './modules/portfolio/pg-portfolio.repository.js';

async function start(): Promise<void> {
  const config = loadConfig();
  const pool = createDbPool(config.DATABASE_URL);
  const authRepo = new PgAuthRepository(pool);
  const mailer = new ConsoleMailer(config.APP_ENV);

  const objectStorage =
    config.OBJECT_STORAGE_DRIVER === 'local'
      ? new LocalPrivateObjectStorage(config)
      : new MemoryObjectStorage(config);
  const storageServer = await listenPrivateObjectStorage(objectStorage, config);

  const app = await buildApp({
    config,
    authRepo,
    portfolioRepo: new PgPortfolioRepository(pool),
    contractFileRepo: new PgContractFileRepository(pool),
    leaseContractRepo: new PgLeaseContractRepository(pool),
    objectStorage,
    mailer,
    checkReadiness: async () => {
      try {
        await pool.query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },
  });

  const shutdown = async () => {
    await app.close();
    await new Promise<void>((resolve, reject) => {
      storageServer.close((err) => (err ? reject(err) : resolve()));
    });
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ host: config.API_HOST, port: config.API_PORT });
}

start().catch((err) => {
  console.error('Sunucu başlatılamadı:', err);
  process.exit(1);
});
