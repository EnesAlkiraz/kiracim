import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CONTRACT_FILE_MAX_BYTES } from '@kiracim/shared';
import { buildApp } from '../app.js';
import { loadConfig, type AppConfig } from '../config/env.js';
import { MemoryMailer } from '../lib/mailer.js';
import {
  listenPrivateObjectStorage,
  MemoryObjectStorage,
  signObjectRequest,
} from '../modules/contract-files/object-storage.js';
import { InMemoryAuthRepository } from './in-memory-auth.repository.js';

const STORAGE_PORT = '34721';
const STORAGE_BASE = `http://127.0.0.1:${STORAGE_PORT}`;

function createTestConfig(): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    APP_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgresql://kiracim_app:test@localhost:5432/kiracim_test',
    JWT_ACCESS_SECRET: 'test-only-access-secret-at-least-32-chars-long',
    JWT_ACCESS_TTL_SECONDS: '900',
    REFRESH_TOKEN_TTL_DAYS: '30',
    APP_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    MAILER_DRIVER: 'memory',
    OBJECT_STORAGE_BASE_URL: STORAGE_BASE,
    OBJECT_STORAGE_PORT: STORAGE_PORT,
  });
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function pdfBytes(extra = ''): Buffer {
  return Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n${extra}%%EOF`, 'latin1');
}

function assertPrivateUrl(url: string): URL {
  const parsed = new URL(url);
  expect(parsed.origin).toBe(STORAGE_BASE);
  expect(parsed.pathname.startsWith('/private/')).toBe(true);
  expect(parsed.pathname.includes('public')).toBe(false);
  expect(parsed.searchParams.get('sig')).toBeTruthy();
  expect(parsed.searchParams.get('exp')).toBeTruthy();
  return parsed;
}

function objectKeyFrom(url: string): string {
  const key = assertPrivateUrl(url).pathname.slice('/private/'.length);
  expect(key.length).toBeGreaterThan(20);
  return key;
}

async function registerAndLogin(
  app: FastifyInstance,
  mailer: MemoryMailer,
  email: string,
  fullName: string,
) {
  const regRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, fullName, password: 'GucluParola2026!Kiracim', deviceName: 'Test Cihazı' },
  });
  expect(regRes.statusCode).toBe(201);
  const regBody = regRes.json<{ accountId: string; userId: string }>();
  const mail = [...mailer.sent]
    .reverse()
    .find((item) => item.to === email && item.purpose === 'email_verify');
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
    payload: { email, password: 'GucluParola2026!Kiracim', deviceName: 'Test Cihazı' },
  });
  expect(loginRes.statusCode).toBe(200);
  const tokens = loginRes.json<{ accessToken: string }>();
  return { ...regBody, token: tokens.accessToken };
}

async function putPrivate(url: string, bytes: Buffer): Promise<number> {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'content-type': 'application/pdf' },
    body: bytes,
  });
  return res.status;
}

describe('Faz 05 sözleşme PDF ve kira koşulları', () => {
  let app: FastifyInstance;
  let mailer: MemoryMailer;
  let storage: MemoryObjectStorage;
  let objectServer: Server;
  let config: AppConfig;

  beforeEach(async () => {
    config = createTestConfig();
    storage = new MemoryObjectStorage(config);
    mailer = new MemoryMailer();
    objectServer = await listenPrivateObjectStorage(storage, config);
    app = await buildApp({
      config,
      authRepo: new InMemoryAuthRepository(),
      mailer,
      objectStorage: storage,
      checkReadiness: async () => true,
    });
  });

  afterEach(async () => {
    await app.close();
    await new Promise<void>((resolve, reject) => {
      objectServer.close((err) => (err ? reject(err) : resolve()));
    });
  });

  async function uploadReady(token: string, bytes: Buffer, extra: Record<string, unknown> = {}) {
    const auth = { authorization: `Bearer ${token}` };
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/contract-files/uploads',
      headers: auth,
      payload: {
        declaredSizeBytes: bytes.length,
        contentType: 'application/pdf',
        documentKind: 'contract',
        ...extra,
      },
    });
    expect(created.statusCode).toBe(201);
    const intent = created.json<{ fileId: string; upload: { url: string; method: string } }>();
    expect(intent.upload.method).toBe('PUT');
    assertPrivateUrl(intent.upload.url);
    expect(await putPrivate(intent.upload.url, bytes)).toBe(204);
    const completed = await app.inject({
      method: 'POST',
      url: `/api/v1/contract-files/${intent.fileId}/complete`,
      headers: auth,
    });
    return { auth, intent, completed };
  }

  it('geçersiz, aşırı büyük ve gömülü script içeren PDF yüklemelerini reddeder veya etkisizleştirir', async () => {
    const owner = await registerAndLogin(app, mailer, 'pdf@ornek.invalid', 'Ayşe Yılmaz');
    const auth = { authorization: `Bearer ${owner.token}` };

    const fakeType = await app.inject({
      method: 'POST',
      url: '/api/v1/contract-files/uploads',
      headers: auth,
      payload: {
        declaredSizeBytes: 32,
        contentType: 'application/x-msdownload',
        fileName: 'sozlesme.pdf.exe',
      },
    });
    expect(fakeType.statusCode).toBe(400);
    expect(fakeType.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

    const tooBig = await app.inject({
      method: 'POST',
      url: '/api/v1/contract-files/uploads',
      headers: auth,
      payload: {
        declaredSizeBytes: CONTRACT_FILE_MAX_BYTES + 1,
        contentType: 'application/pdf',
      },
    });
    expect(tooBig.statusCode).toBe(400);

    const spoofed = Buffer.from('sozlesme.pdf.exe\nMZ sahte icerik', 'latin1');
    const spoofUpload = await app.inject({
      method: 'POST',
      url: '/api/v1/contract-files/uploads',
      headers: auth,
      payload: { declaredSizeBytes: spoofed.length, contentType: 'application/pdf' },
    });
    expect(spoofUpload.statusCode).toBe(201);
    const spoofIntent = spoofUpload.json<{ fileId: string; upload: { url: string } }>();
    expect(await putPrivate(spoofIntent.upload.url, spoofed)).toBe(204);
    const spoofDone = await app.inject({
      method: 'POST',
      url: `/api/v1/contract-files/${spoofIntent.fileId}/complete`,
      headers: auth,
    });
    expect(spoofDone.statusCode).toBe(400);
    expect(spoofDone.json<{ error: { message: string } }>().error.message).toContain('PDF imzası');

    const honest = pdfBytes();
    const mismatch = await app.inject({
      method: 'POST',
      url: '/api/v1/contract-files/uploads',
      headers: auth,
      payload: { declaredSizeBytes: honest.length, contentType: 'application/pdf' },
    });
    const mismatchIntent = mismatch.json<{ fileId: string; upload: { url: string } }>();
    const oversized = Buffer.concat([honest, Buffer.from('XXXX', 'latin1')]);
    expect(await putPrivate(mismatchIntent.upload.url, oversized)).toBe(204);
    const mismatchDone = await app.inject({
      method: 'POST',
      url: `/api/v1/contract-files/${mismatchIntent.fileId}/complete`,
      headers: auth,
    });
    expect(mismatchDone.statusCode).toBe(400);
    expect(mismatchDone.json<{ error: { message: string } }>().error.message).toContain('20 MB');

    const clean = await uploadReady(owner.token, honest);
    expect(clean.completed.statusCode).toBe(200);
    const ready = clean.completed.json<{
      status: string;
      activeContentNeutralized: boolean;
      originalSha256: string;
    }>();
    expect(ready.status).toBe('ready');
    expect(ready.activeContentNeutralized).toBe(false);
    expect(ready.originalSha256).toBe(sha256Hex(honest));

    const preview = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${clean.intent.fileId}/access?action=preview`,
      headers: auth,
    });
    expect(preview.statusCode).toBe(200);
    const previewBody = preview.json<{ url: string; actions: string[] }>();
    assertPrivateUrl(previewBody.url);
    expect(previewBody.actions).toEqual(['download', 'share', 'preview']);
    const previewFetch = await fetch(previewBody.url);
    expect(previewFetch.status).toBe(200);
    expect(Buffer.from(await previewFetch.arrayBuffer()).equals(honest)).toBe(true);
    expect(previewFetch.headers.get('cache-control')).toContain('private');

    const download = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${clean.intent.fileId}/access?action=download`,
      headers: auth,
    });
    expect(download.statusCode).toBe(200);
    const downloadUrl = download.json<{ url: string }>().url;
    assertPrivateUrl(downloadUrl);
    const bare = new URL(downloadUrl);
    bare.search = '';
    expect((await fetch(bare)).status).toBe(403);

    const revisionBytes = pdfBytes('rev\n');
    const revision = await uploadReady(owner.token, revisionBytes, {
      supersedesFileId: clean.intent.fileId,
    });
    expect(revision.completed.statusCode).toBe(200);
    expect(revision.completed.json<{ versionNumber: number }>().versionNumber).toBe(2);

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contract-files/${revision.intent.fileId}`,
      headers: auth,
    });
    expect(removed.statusCode).toBe(200);

    const firstAudit = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${clean.intent.fileId}/audit`,
      headers: auth,
    });
    const secondAudit = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${revision.intent.fileId}/audit`,
      headers: auth,
    });
    expect(firstAudit.statusCode).toBe(200);
    expect(secondAudit.statusCode).toBe(200);
    const actions = new Set(
      [...firstAudit.json<{ action: string }[]>(), ...secondAudit.json<{ action: string }[]>()].map(
        (event) => event.action,
      ),
    );
    expect(actions.has('view')).toBe(true);
    expect(actions.has('download')).toBe(true);
    expect(actions.has('update')).toBe(true);
    expect(actions.has('delete')).toBe(true);

    const scripted = pdfBytes('<< /JavaScript (app.alert(1)) >>\n');
    const neutralized = await uploadReady(owner.token, scripted);
    expect(neutralized.completed.statusCode).toBe(200);
    const neutralizedBody = neutralized.completed.json<{
      status: string;
      activeContentNeutralized: boolean;
      originalSha256: string;
    }>();
    expect(neutralizedBody.status).toBe('ready');
    expect(neutralizedBody.activeContentNeutralized).toBe(true);
    expect(neutralizedBody.originalSha256).toBe(sha256Hex(scripted));
    const originalKey = objectKeyFrom(neutralized.intent.upload.url);
    const storedOriginal = await storage.read(originalKey);
    expect(storedOriginal?.equals(scripted)).toBe(true);
    expect(storedOriginal?.toString('latin1')).toContain('/JavaScript');

    const safeAccess = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${neutralized.intent.fileId}/access?action=preview`,
      headers: auth,
    });
    const safeUrl = safeAccess.json<{ url: string }>().url;
    const safeBytes = Buffer.from(await (await fetch(safeUrl)).arrayBuffer());
    expect(safeBytes.toString('latin1').includes('/JavaScript')).toBe(false);
    expect(sha256Hex(safeBytes)).not.toBe(neutralizedBody.originalSha256);
  });

  it('yetkisiz kullanıcıyı ve süresi dolmuş imzalı URL ile indirmeyi reddeder', async () => {
    const owner = await registerAndLogin(app, mailer, 'indir@ornek.invalid', 'Ayşe Yılmaz');
    const other = await registerAndLogin(app, mailer, 'baska-indir@ornek.invalid', 'Mehmet Demir');
    const ready = await uploadReady(owner.token, pdfBytes());
    expect(ready.completed.statusCode).toBe(200);

    const hidden = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${ready.intent.fileId}/access?action=download`,
      headers: { authorization: `Bearer ${other.token}` },
    });
    expect(hidden.statusCode).toBe(404);

    const anonymous = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${ready.intent.fileId}/access?action=download`,
    });
    expect(anonymous.statusCode).toBe(401);

    const access = await app.inject({
      method: 'GET',
      url: `/api/v1/contract-files/${ready.intent.fileId}/access?action=download`,
      headers: { authorization: `Bearer ${owner.token}` },
    });
    const live = new URL(access.json<{ url: string }>().url);
    const objectKey = live.pathname.slice('/private/'.length);
    const expiredAt = Math.floor(Date.now() / 1000) - 30;
    const sig = signObjectRequest(config.APP_ENCRYPTION_KEY, 'GET', objectKey, expiredAt);
    const expired = new URL(live.toString());
    expired.searchParams.set('exp', String(expiredAt));
    expired.searchParams.set('sig', sig);
    expect((await fetch(expired)).status).toBe(403);

    const tampered = new URL(live.toString());
    tampered.searchParams.set('sig', 'bozuk-imza');
    expect((await fetch(tampered)).status).toBe(403);
    expect((await fetch(live)).status).toBe(200);
  });

  it('başka hesabın sözleşme kimliğiyle her işlemi reddeder ve doğrulanmamış alanı onaysız kesinleştirmez', async () => {
    const owner = await registerAndLogin(app, mailer, 'sozlesme@ornek.invalid', 'Ayşe Yılmaz');
    const other = await registerAndLogin(app, mailer, 'baska-sozlesme@ornek.invalid', 'Mehmet Demir');
    const auth = { authorization: `Bearer ${owner.token}` };
    const otherAuth = { authorization: `Bearer ${other.token}` };
    const unitId = randomUUID();
    const tenancyId = randomUUID();

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/lease-contracts',
      headers: auth,
      payload: {
        unitId,
        tenancyId,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRentMinor: 1_500_000,
        currency: 'TRY',
        paymentDay: 5,
        depositMinor: 3_000_000,
        noticePeriodDays: 30,
        fieldSources: { monthlyRentMinor: 'extracted_unverified' },
      },
    });
    expect(created.statusCode).toBe(201);
    const contract = created.json<{ id: string; version: number; fieldSources: { monthlyRentMinor: string } }>();
    expect(contract.fieldSources.monthlyRentMinor).toBe('extracted_unverified');

    const hiddenList = await app.inject({
      method: 'GET',
      url: '/api/v1/lease-contracts',
      headers: otherAuth,
    });
    expect(hiddenList.json<{ items: { id: string }[] }>().items.some((item) => item.id === contract.id)).toBe(
      false,
    );

    const denied: Array<{ method: 'GET' | 'PATCH' | 'POST'; url: string; payload?: unknown }> = [
      { method: 'GET', url: `/api/v1/lease-contracts/${contract.id}` },
      {
        method: 'PATCH',
        url: `/api/v1/lease-contracts/${contract.id}`,
        payload: { version: contract.version, monthlyRentMinor: 1 },
      },
      {
        method: 'POST',
        url: `/api/v1/lease-contracts/${contract.id}/archive`,
        payload: { version: contract.version },
      },
      {
        method: 'POST',
        url: `/api/v1/lease-contracts/${contract.id}/complete`,
        payload: { version: contract.version, completedOn: '2026-12-31' },
      },
      {
        method: 'POST',
        url: `/api/v1/lease-contracts/${contract.id}/renew`,
        payload: { version: contract.version, startDate: '2027-01-01', endDate: '2027-12-31' },
      },
      {
        method: 'POST',
        url: `/api/v1/lease-contracts/${contract.id}/early-termination`,
        payload: { version: contract.version, terminatedOn: '2026-06-01' },
      },
      { method: 'GET', url: `/api/v1/lease-contracts/${contract.id}/attachments` },
      {
        method: 'POST',
        url: `/api/v1/lease-contracts/${contract.id}/attachments`,
        payload: {
          kind: 'handover_protocol',
          title: 'Teslim tutanağı',
          fileName: 'teslim.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 1200,
        },
      },
    ];
    for (const call of denied) {
      const res = await app.inject({
        method: call.method,
        url: call.url,
        headers: otherAuth,
        ...(call.payload ? { payload: call.payload } : {}),
      });
      expect(res.statusCode).toBe(404);
    }

    const completeBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/complete`,
      headers: auth,
      payload: { version: contract.version, completedOn: '2026-12-31' },
    });
    expect(completeBlocked.statusCode).toBe(400);
    expect(completeBlocked.json<{ error: { message: string } }>().error.message).toContain('Doğrulanmamış');

    const renewBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/renew`,
      headers: auth,
      payload: { version: contract.version, startDate: '2027-01-01', endDate: '2027-12-31' },
    });
    expect(renewBlocked.statusCode).toBe(400);

    const terminateBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/early-termination`,
      headers: auth,
      payload: { version: contract.version, terminatedOn: '2026-06-01' },
    });
    expect(terminateBlocked.statusCode).toBe(400);

    const stillOpen = await app.inject({
      method: 'GET',
      url: `/api/v1/lease-contracts/${contract.id}`,
      headers: auth,
    });
    expect(stillOpen.json<{ lifecycleStatus: string; version: number }>().lifecycleStatus).toBe('active');
    expect(stillOpen.json<{ version: number }>().version).toBe(contract.version);

    const approved = await app.inject({
      method: 'PATCH',
      url: `/api/v1/lease-contracts/${contract.id}`,
      headers: auth,
      payload: {
        version: contract.version,
        fieldSources: { monthlyRentMinor: 'user_entered' },
      },
    });
    expect(approved.statusCode).toBe(200);
    expect(approved.json<{ fieldSources: { monthlyRentMinor: string } }>().fieldSources.monthlyRentMinor).toBe(
      'user_entered',
    );

    const completed = await app.inject({
      method: 'POST',
      url: `/api/v1/lease-contracts/${contract.id}/complete`,
      headers: auth,
      payload: { version: contract.version + 1, completedOn: '2026-12-31' },
    });
    expect(completed.statusCode).toBe(200);
    expect(completed.json<{ lifecycleStatus: string }>().lifecycleStatus).toBe('completed');
  });
});
