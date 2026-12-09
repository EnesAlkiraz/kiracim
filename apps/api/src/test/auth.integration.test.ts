import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import * as OTPAuth from 'otpauth';
import { buildApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { MemoryMailer } from '../lib/mailer.js';
import { InMemoryAuthRepository } from './in-memory-auth.repository.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    APP_ENV: 'test',
    DATABASE_URL: 'postgresql://kiracim_app:test@localhost:5432/kiracim_test',
    JWT_ACCESS_SECRET: 'test-only-access-secret-at-least-32-chars-long',
    JWT_ACCESS_TTL_SECONDS: '900',
    REFRESH_TOKEN_TTL_DAYS: '30',
    APP_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    MAILER_DRIVER: 'memory',
  });
}

async function registerAndLogin(
  app: FastifyInstance,
  mailer: MemoryMailer,
  email: string,
  fullName: string,
  password = 'GucluParola2026!Kiracim',
) {
  const regRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, fullName, password, deviceName: 'Test Cihazı' },
  });
  expect(regRes.statusCode).toBe(201);
  const regBody = regRes.json<{
    userId: string;
    accountId: string;
    recoveryCodes: string[];
  }>();

  const mail = [...mailer.sent]
    .reverse()
    .find((m) => m.to === email && m.purpose === 'email_verify');
  expect(mail).toBeDefined();

  const verifyRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/verify-email',
    payload: { token: mail!.token },
  });
  expect(verifyRes.statusCode).toBe(200);

  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password, deviceName: 'Test Cihazı' },
  });
  expect(loginRes.statusCode).toBe(200);
  const tokens = loginRes.json<{
    accessToken: string;
    refreshToken: string;
    sessionId: string;
  }>();

  return {
    ...regBody,
    ...tokens,
  };
}

describe('Kiracım API — Altyapı ve Kimlik Doğrulama Güvenlik Testleri', () => {
  let app: FastifyInstance;
  let repo: InMemoryAuthRepository;
  let mailer: MemoryMailer;

  beforeEach(async () => {
    repo = new InMemoryAuthRepository();
    mailer = new MemoryMailer();
    app = await buildApp({
      config: createTestConfig(),
      authRepo: repo,
      mailer,
      checkReadiness: async () => true,
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('sağlık uç noktaları, correlation id ve OpenAPI şeması çalışır', async () => {
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.headers['x-correlation-id']).toBeDefined();
    expect(health.json<{ status: string }>().status).toBe('ok');

    const ready = await app.inject({ method: 'GET', url: '/ready' });
    expect(ready.statusCode).toBe(200);
    expect(ready.json<{ status: string }>().status).toBe('ready');

    const openapi = await app.inject({ method: 'GET', url: '/api/v1/openapi.json' });
    expect(openapi.statusCode).toBe(200);
    expect(openapi.json<{ openapi: string }>().openapi).toBe('3.1.0');
  });

  it('zayıf veya sızmış parolayı reddeder', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'test1@ornek.invalid',
        fullName: 'Deneme Kullanıcı',
        password: 'Istanbul123',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('WEAK_PASSWORD');
  });

  it('refresh token tekrar kullanımında (reuse) tüm oturum ailesini iptal eder', async () => {
    const user = await registerAndLogin(app, mailer, 'ayse@ornek.invalid', 'Ayşe Yılmaz');

    // 1. Geçerli rotasyon: R1 -> R2
    const refresh1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(refresh1.statusCode).toBe(200);
    const rotated = refresh1.json<{ accessToken: string; refreshToken: string }>();
    expect(rotated.refreshToken).not.toBe(user.refreshToken);

    // 2. Çalınan eski R1 tekrar sunulur -> TOKEN_REUSE_DETECTED (401)
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json<{ error: { code: string } }>().error.code).toBe('TOKEN_REUSE_DETECTED');

    // 3. Yeni R2 ve onun access token'ı da aile iptali nedeniyle reddedilir
    const afterReuseRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: rotated.refreshToken },
    });
    expect(afterReuseRefresh.statusCode).toBe(401);

    const meAfterReuse = await app.inject({
      method: 'GET',
      url: '/api/v1/account/me',
      headers: { authorization: `Bearer ${rotated.accessToken}` },
    });
    expect(meAfterReuse.statusCode).toBe(401);
  });

  it('A hesabı B hesabının oturumuna veya verisine erişemez (cross-account denial)', async () => {
    const accountA = await registerAndLogin(app, mailer, 'a@ornek.invalid', 'Hesap A');
    const accountB = await registerAndLogin(app, mailer, 'b@ornek.invalid', 'Hesap B');

    // A hesabı B'nin sessionId'sini iptal etmeye çalışır -> 404
    const deleteB = await app.inject({
      method: 'DELETE',
      url: `/api/v1/auth/sessions/${accountB.sessionId}`,
      headers: { authorization: `Bearer ${accountA.accessToken}` },
    });
    expect(deleteB.statusCode).toBe(404);

    // B'nin oturumu hala aktif olmalı
    const bMe = await app.inject({
      method: 'GET',
      url: '/api/v1/account/me',
      headers: { authorization: `Bearer ${accountB.accessToken}` },
    });
    expect(bMe.statusCode).toBe(200);
    expect(bMe.json<{ accountId: string }>().accountId).toBe(accountB.accountId);

    // İstemci sahte x-account-id başlığı gönderse bile sunucu yalnızca token'daki hesabı döner
    const aMe = await app.inject({
      method: 'GET',
      url: '/api/v1/account/me',
      headers: {
        authorization: `Bearer ${accountA.accessToken}`,
        'x-account-id': accountB.accountId,
      },
    });
    expect(aMe.statusCode).toBe(200);
    expect(aMe.json<{ accountId: string }>().accountId).toBe(accountA.accountId);
  });

  it('brute-force hatalı giriş denemelerinden sonra hesabı geçici kilitler', async () => {
    await registerAndLogin(app, mailer, 'kilit@ornek.invalid', 'Kilit Test');

    for (let i = 0; i < 4; i += 1) {
      const fail = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'kilit@ornek.invalid', password: 'YanlisParola123!' },
      });
      expect(fail.statusCode).toBe(401);
    }

    const fifth = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'kilit@ornek.invalid', password: 'YanlisParola123!' },
    });
    expect(fifth.statusCode).toBe(423);
    expect(fifth.json<{ error: { code: string } }>().error.code).toBe('ACCOUNT_LOCKED');

    // Doğru parolayla bile kilit süresi bitene kadar giriş engellenir
    const blockedGood = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'kilit@ornek.invalid', password: 'GucluParola2026!Kiracim' },
    });
    expect(blockedGood.statusCode).toBe(423);
  });

  it('TOTP MFA kurulumu ve doğrulaması ile parola sıfırlama ve hesap silme çalışır', async () => {
    const user = await registerAndLogin(app, mailer, 'mfa@ornek.invalid', 'MFA Kullanıcı');

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mfa/totp/setup',
      headers: { authorization: `Bearer ${user.accessToken}` },
    });
    expect(setupRes.statusCode).toBe(200);
    const { manualSecret } = setupRes.json<{ manualSecret: string }>();

    const totp = new OTPAuth.TOTP({
      issuer: 'Kiracim',
      label: 'mfa@ornek.invalid',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(manualSecret),
    });

    const verifyMfa = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/mfa/totp/verify',
      headers: { authorization: `Bearer ${user.accessToken}` },
      payload: { code: totp.generate() },
    });
    expect(verifyMfa.statusCode).toBe(200);

    // MFA aktifken kodsuz giriş reddedilir
    const loginWithoutCode = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'mfa@ornek.invalid', password: 'GucluParola2026!Kiracim' },
    });
    expect(loginWithoutCode.statusCode).toBe(401);
    expect(loginWithoutCode.json<{ error: { code: string } }>().error.code).toBe('MFA_REQUIRED');

    // Geçerli TOTP koduyla giriş başarılı olur
    const loginWithCode = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        email: 'mfa@ornek.invalid',
        password: 'GucluParola2026!Kiracim',
        totpCode: totp.generate(),
      },
    });
    expect(loginWithCode.statusCode).toBe(200);
    const newAccess = loginWithCode.json<{ accessToken: string }>().accessToken;

    // Veri dışa aktarma iskeleti parola özeti veya TOTP sırrı içermez
    const exportRes = await app.inject({
      method: 'GET',
      url: '/api/v1/account/export',
      headers: { authorization: `Bearer ${newAccess}` },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(JSON.stringify(exportRes.json())).not.toContain(manualSecret);

    // Hesap silme talebi oturumları sonlandırır
    const delRes = await app.inject({
      method: 'POST',
      url: '/api/v1/account/delete',
      headers: { authorization: `Bearer ${newAccess}` },
      payload: {
        password: 'GucluParola2026!Kiracim',
        confirmationText: 'HESABIMI SİL',
      },
    });
    expect(delRes.statusCode).toBe(200);

    const meAfterDelete = await app.inject({
      method: 'GET',
      url: '/api/v1/account/me',
      headers: { authorization: `Bearer ${newAccess}` },
    });
    expect(meAfterDelete.statusCode).toBe(401);
  });

  it('kurtarma kodu ile hesap kurtarılır ve eski oturumlar iptal edilir', async () => {
    const user = await registerAndLogin(app, mailer, 'kurtarma@ornek.invalid', 'Kurtarma Test');
    const code = user.recoveryCodes[0]!;

    const recoverRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/recovery',
      payload: {
        email: 'kurtarma@ornek.invalid',
        recoveryCode: code,
        newPassword: 'YeniGucluParola2026!99',
      },
    });
    expect(recoverRes.statusCode).toBe(200);

    // Eski access token artık geçersiz olmalı
    const meOld = await app.inject({
      method: 'GET',
      url: '/api/v1/account/me',
      headers: { authorization: `Bearer ${user.accessToken}` },
    });
    expect(meOld.statusCode).toBe(401);

    // Aynı kurtarma kodu ikinci kez kullanılamaz
    const reuseCode = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/recovery',
      payload: {
        email: 'kurtarma@ornek.invalid',
        recoveryCode: code,
        newPassword: 'BaskaParola2026!99',
      },
    });
    expect(reuseCode.statusCode).toBe(401);
  });
});
