import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['local', 'test', 'staging', 'production']).default('local'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:19006'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  JWT_ISSUER: z.string().default('kiracim-api'),
  JWT_AUDIENCE: z.string().default('kiracim-mobile'),
  APP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/),
  MAILER_DRIVER: z.enum(['console', 'memory']).default('console'),
  MAILER_FROM: z.string().email().default('bildirim@example.invalid'),
  OBJECT_STORAGE_DRIVER: z.enum(['memory', 'local']).default('memory'),
  OBJECT_STORAGE_DIR: z.string().default(''),
  OBJECT_STORAGE_BASE_URL: z.string().min(1).default('http://127.0.0.1:3001'),
  OBJECT_STORAGE_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  OBJECT_STORAGE_UPLOAD_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
  OBJECT_STORAGE_DOWNLOAD_TTL_SECONDS: z.coerce.number().int().min(15).max(300).default(120),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(rawEnv: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Geçersiz ortam yapılandırması: ${issues}`);
  }

  const cfg = parsed.data;
  if (cfg.APP_ENV === 'staging' || cfg.APP_ENV === 'production') {
    if (
      cfg.JWT_ACCESS_SECRET.includes('CHANGE_ME') ||
      /^0+$/.test(cfg.APP_ENCRYPTION_KEY) ||
      cfg.DATABASE_URL.includes('CHANGE_ME')
    ) {
      throw new Error('Staging/Production ortamında placeholder gizli anahtar kullanılamaz.');
    }
  }

  return cfg;
}
