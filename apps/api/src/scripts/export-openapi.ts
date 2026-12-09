import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { MemoryMailer } from '../lib/mailer.js';
import type { AuthRepository } from '../modules/auth/auth.repository.js';

async function main(): Promise<void> {
  const config = loadConfig({
    NODE_ENV: 'test',
    APP_ENV: 'test',
    DATABASE_URL: 'postgresql://placeholder:placeholder@localhost:5432/placeholder',
    JWT_ACCESS_SECRET: 'openapi-export-placeholder-secret-32-chars',
    APP_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    MAILER_DRIVER: 'memory',
  });

  const dummyRepo = {} as AuthRepository;
  const app = await buildApp({
    config,
    authRepo: dummyRepo,
    mailer: new MemoryMailer(),
  });
  await app.ready();
  const doc = app.swagger();
  const outPath = resolve(process.cwd(), 'openapi.json');
  writeFileSync(outPath, JSON.stringify(doc, null, 2), 'utf8');
  await app.close();
  console.warn(`OpenAPI şeması üretildi: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
